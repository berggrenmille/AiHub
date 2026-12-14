import { existsSync } from "node:fs";
import type { AddressInfo } from "node:net";
import fastifyStatic from "@fastify/static";
import type {
  AccessResponse,
  Agent,
  AppsResponse,
  ChatResponse,
  HealthResponse,
  Meeting,
  AccountSignInResponse,
  ModelsResponse,
  Note,
  NoteSummary,
  OpenChatResponse,
  PolicyVersion,
  Service,
  TeamProposal,
  ServiceSignInResponse,
  SourcePreview,
  OfficeChange,
  StaffChange,
  StateSnapshot,
} from "@aihub/shared";
import Fastify, { type FastifyInstance, type FastifyReply, type FastifyServerOptions } from "fastify";
import { z } from "zod";
import type { SequencedEvent } from "@aihub/core/events";
import { MandateInputSchema, MandatePatchSchema, SpaceInputSchema, SpacePatchSchema } from "@aihub/core/mandates/schema";
import { NoteRefusal } from "@aihub/core/notes/notebook";
import { checkNotePath } from "@aihub/core/notes/vault";
import { ConflictError, InvalidRequestError, NotFoundError } from "@aihub/shared/errors";
import type { Office } from "@aihub/core/office";
import { approveProposal, declineProposal, previewProposal } from "@aihub/core/staff/proposals";
import { approveTeam, declineTeam } from "@aihub/core/staff/teams";
import { approvePolicy, declinePolicy, writePolicy } from "@aihub/core/staff/policy";
import { approveOfficeChange, declineOfficeChange, undoOfficeChange } from "@aihub/core/staff/office-changes";
import { approveStaffChange, declineStaffChange, withdrawStaffChanges } from "@aihub/core/staff/staff-changes";
import { registerLoopbackGuards } from "@aihub/core/security";
import { registerProviderRoutes, type ProviderRoutesOptions } from "@aihub/runtimes/api/routes";
import { answerData } from "@aihub/core/views/data";

export interface ServerOptions {
  office: Office;
  version: string;
  /** The per-install token every API request must carry. */
  token: string;
  /** Extra UI origins allowed to make state-changing requests, such as the Vite dev server. */
  devOrigins?: string[];
  /** The port the daemon listens on. Defaults to the port it actually bound, which tests use. */
  port?: number;
  /** The built web UI, served at `/` when it exists. */
  webRoot?: string;
  /** Fastify's logger: on, off, or options such as a stream for the daemon's log file under the desktop shell. */
  logger?: FastifyServerOptions["logger"];
  heartbeatMs?: number;
  /**
   * Stops the daemon. Given only to the daemon the desktop shell runs, so the shell's Quit can stop
   * it cleanly instead of ending its process.
   */
  onQuit?: () => void;
  /** The API runtime's providers, set up under /api/providers. Left out where the daemon runs fakes. */
  sampleOffice?: boolean;
  openSample?: () => Promise<string>;
  apiProviders?: ProviderRoutesOptions;
}

const ChatBody = z.object({
  upload: z.object({ model: z.string().min(1).max(300), files: z.array(z.object({
    name: z.string().min(1).max(160).regex(/^[^\x00-\x1f/\\]+$/),
    mime: z.enum(["text/plain", "image/png", "image/jpeg", "image/webp", "application/pdf"]),
    data: z.string().min(1),
  }).strict()).min(1).max(4) }).strict().optional(),
  conversationId: z.string().min(1),
  text: z.string().trim().min(1).max(20_000),
});

const ProfileBody = z
  .object({
    name: z.string().trim().min(1).max(40),
    title: z.string().trim().max(60),
    description: z.string().trim().max(400),
    workingStyle: z.string().trim().max(200),
  })
  .partial()
  .strict()
  .refine((profile) => Object.keys(profile).length > 0, "Change at least one field");

const NoteBody = z.object({ body: z.string().max(20_000) }).strict();
const TopicBody = z.object({ title: z.string().max(200).optional() }).strict();
const RenameBody = z.object({ title: z.string().trim().min(1).max(200) }).strict();
const MeetingBody = z.object({ agenda: z.string().trim().min(1).max(4_000), participantIds: z.array(z.string().min(1).max(80)).max(32).optional() }).strict();
const SayBody = z.object({ text: z.string().trim().min(1).max(20_000) }).strict();
const OutcomeBody = z.object({ outcomeId: z.number().int().positive() }).strict();
const WebBody = z.object({ sites: z.array(z.string().max(200)).max(50), live: z.boolean().optional() }).strict();
const TrustedDeveloperBody = z.object({ enabled: z.boolean() }).strict();
const RoutineBody = z
  .object({ weekends: z.boolean().optional(), paused: z.boolean().optional() })
  .strict()
  .refine((body) => body.weekends !== undefined || body.paused !== undefined, "Say what to change: weekends or paused.");
const PolicyBody = z.object({ body: z.string().max(20_000) }).strict();
const AnswerAskBody = z.object({ optionId: z.string().trim().min(1).max(40), text: z.string().trim().max(2_000).optional() }).strict();
const ReceiptsQuery = z
  .object({
    mandateId: z.string().min(1).max(80).optional(),
    before: z.string().min(1).max(80).optional(),
    limit: z.coerce.number().int().min(1).max(500).optional(),
  })
  .strict();
const OfficeDefaultBody = z.object({ officeDefault: z.object({ provider: z.string().trim().min(1).max(40), model: z.string().trim().min(1).max(80).nullable() }).strict() }).strict();
/** A code a provider's sign-in page showed: one line, as the page shows it. */
const AccountCodeBody = z.object({ code: z.string().trim().min(1).max(500).regex(/^[^\r\n]+$/, "The code is one line.") }).strict();
const AddProjectBody = z.object({ name: z.string().trim().min(1).max(60), path: z.string().trim().min(1).max(500) }).strict();
/** "run" lets staff run commands in the project, which is unsafe, so the operator ticks it in so many words. */
const GrantProjectBody = z.object({ access: z.enum(["read", "edit", "run"]).nullable(), unsafe: z.boolean().optional() }).strict();
const ModelBody = z.object({ model: z.string().trim().min(1).max(80).nullable(), effort: z.string().trim().min(1).max(20).nullable() }).strict();
const ApproveTeamBody = z
  .object({
    members: z.record(z.string(), z.object({ sourcePath: z.string().max(1_000).optional(), unsafe: z.array(z.string().max(300)).max(50).optional() }).strict()).default({}),
    leaveOut: z.array(z.string().max(80)).max(20).optional(),
    folders: z.record(z.string(), z.string().max(1_000)).optional(),
    unsafe: z.array(z.string().max(300)).max(50).optional(),
  })
  .strict();
const ChiefLookBody = z.object({ allowed: z.boolean() }).strict();
const ChiefPermissionsBody = z.object({ lookIntoAccounts: z.boolean(), setUpTeams: z.boolean(), unsafeGrants: z.boolean(), manageStaff: z.boolean().default(true) }).strict();
const WorkerModelBody = z.object({ workerModel: ModelBody.nullable() }).strict();
const UnsafeTicks = z.array(z.string().max(300)).max(40).optional();
const ApproveBody = z.object({ sourcePath: z.string().max(1_000).optional(), unsafe: UnsafeTicks }).strict();
const PreviewBody = z.object({ sourcePath: z.string().max(1_000).default("") }).strict();
/** For a service or a staff change: the unsafe grants the operator ticked. */
const ApproveServiceBody = z.object({ unsafe: UnsafeTicks }).strict();
const ReasonBody = z.object({ reason: z.string().max(500).optional() }).strict();
/** For an office change: the tick for an unsafe grant, and whether the Chief of Staff makes such changes herself from now on. */
const serviceName = z.string().trim().min(1).max(60);
const secret = z.string().min(1).max(8192).regex(/^[^\r\n\0]+$/);
const headers = z.record(z.string().regex(/^[A-Za-z][A-Za-z0-9_-]{0,80}$/).refine(k =>
  !/^(?:host|content-.*|transfer-encoding|connection|cookie|origin|referer|accept|upgrade|proxy-.*|mcp-.*|sec-.*)$/i.test(k)), secret);
const environment = z.record(z.string().regex(/^[A-Za-z_][A-Za-z0-9_]{0,80}$/).refine(k =>
  !/^(?:path|pathext|comspec|node_.*|ld_.*|dyld_.*|pythonpath|bash_env|env|shell)$/i.test(k)), secret);
const ConnectBody = z.object({
  confirmLocal: z.boolean().default(false),
  connection: z.discriminatedUnion("kind", [
    z.object({ kind: z.literal("remote_mcp"), name: serviceName, url: z.string().trim().min(1).max(1024),
      auth: z.enum(["auto","none","headers"]), headers: headers.optional() }).strict(),
    z.object({ kind: z.literal("local_mcp"), name: serviceName, command: z.string().trim().min(1).max(500).regex(/^[^\r\n\0]+$/),
      args: z.array(z.string().max(1024).regex(/^[^\0]+$/)).max(50), env: environment.optional() }).strict(),
    z.object({ kind: z.literal("native"), name: serviceName, native: z.enum(["outlook","microsoftMail","googleCalendar","gmail"]),
      clientId: secret.optional(), clientSecret: secret.optional() }).strict(),
    z.object({ kind: z.literal("app"), app: serviceName, account: z.string().max(240).optional() }).strict(),
  ]),
}).strict();

const ApproveChangeBody = z.object({ unsafe: z.boolean().optional(), always: z.boolean().optional() }).strict();
const CloseItemBody = z.object({ note: z.string().max(500).optional() }).strict();
const ViewDataBody = z.object({ tool: z.string().trim().min(1).max(60), args: z.record(z.string(), z.unknown()).optional(), viewId: z.uuid().optional() }).strict();

/** Parses an optional JSON body: a POST without one counts as `{}`. */
function bodyOf<T>(schema: z.ZodType<T>, body: unknown): { ok: true; data: T } | { ok: false; error: string } {
  const parsed = schema.safeParse(body ?? {});
  return parsed.success ? { ok: true, data: parsed.data } : { ok: false, error: z.prettifyError(parsed.error) };
}

/** Answers with the status a domain error means, or rethrows anything else. */
function sendError(reply: FastifyReply, error: unknown) {
  if (error instanceof NotFoundError) return reply.code(404).send({ error: error.message });
  if (error instanceof ConflictError || error instanceof NoteRefusal) return reply.code(409).send({ error: error.message });
  if (error instanceof InvalidRequestError) return reply.code(400).send({ error: error.message });
  throw error;
}

/** The path a service's sign-in page sends the browser back to. */
export const SIGN_IN_CALLBACK = "/oauth/callback";

/** The page the browser lands on after a service's sign-in: plain, with no script. */
function signInPage(title: string, text: string): string {
  const escape = (value: string) => value.replace(/[&<>"']/g, (char) => `&#${char.charCodeAt(0)};`);
  return [
    "<!doctype html>",
    '<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">',
    `<title>${escape(title)} · AiHub</title>`,
    "<style>body{font:16px/1.5 system-ui,sans-serif;max-width:32rem;margin:15vh auto;padding:0 1rem;color:#1d1d1f;background:#fafaf7}",
    "@media (prefers-color-scheme:dark){body{color:#ececec;background:#1c1c1e}}h1{font-size:1.25rem}</style></head>",
    `<body><h1>${escape(title)}</h1><p>${escape(text)}</p></body></html>`,
  ].join("");
}

/** A numeric record id from the URL, such as a policy version's. Anything else names no record. */
function numericId(raw: string, what: string): number {
  const id = Number(raw);
  if (!Number.isSafeInteger(id) || id <= 0) throw new NotFoundError(`No ${what} ${raw}`);
  return id;
}

function policyId(raw: string): number {
  return numericId(raw, "policy proposal");
}

function notePath(raw: string): string | null {
  try {
    return checkNotePath(decodeURIComponent(raw));
  } catch {
    return null;
  }
}

export async function buildServer(options: ServerOptions): Promise<FastifyInstance> {
  const { office } = options;
  const startedAt = new Date().toISOString();
  // On shutdown, drop connections instead of waiting for browsers to close their idle sockets.
  const app = Fastify({ logger: options.logger ?? true, forceCloseConnections: true });

  registerLoopbackGuards(app, {
    port: () => options.port ?? (app.server.address() as AddressInfo | null)?.port,
    devOrigins: options.devOrigins ?? [],
    token: options.token,
  });

  app.get("/api/health", async (): Promise<HealthResponse> => ({ status: "ok", version: options.version, startedAt }));

  const { onQuit } = options;
  if (onQuit) {
    app.post("/api/quit", async (_request, reply) => {
      // Stopping closes this server, so the answer goes out first.
      setTimeout(onQuit, 100);
      return reply.code(202).send({ status: "stopping" });
    });
  }

  if (options.openSample) app.post("/api/sample", async () => ({ url: await options.openSample!() }));
  app.get("/api/state", async (): Promise<StateSnapshot> => ({ ...await office.snapshot(), sampleOffice: !!options.sampleOffice }));

  app.post("/api/chat", { bodyLimit: 6 * 1024 * 1024 }, async (request, reply) => {
    const body = ChatBody.safeParse(request.body);
    if (!body.success) return reply.code(400).send({ error: z.prettifyError(body.error) });
    try {
      if (body.data.upload) {
        if (options.sampleOffice) return reply.code(403).send({ error: "Use a live office for attachments." });
        await office.models();
      }
      const response: ChatResponse = office.chat(body.data.conversationId, body.data.text, body.data.upload);
      return reply.code(202).send(response);
    } catch (error) {
      return sendError(reply, error);
    }
  });

  app.post<{ Params: { id: string } }>("/api/agents/:id/chat", async (request, reply) => {
    try {
      const response: OpenChatResponse = { conversation: office.openChat(request.params.id) };
      return response;
    } catch (error) {
      return sendError(reply, error);
    }
  });

  app.post<{ Params: { id: string } }>("/api/agents/:id/topics", async (request, reply) => {
    const body = TopicBody.safeParse(request.body ?? {});
    if (!body.success) return reply.code(400).send({ error: z.prettifyError(body.error) });
    try {
      const response: OpenChatResponse = { conversation: office.startTopic(request.params.id, body.data.title) };
      return reply.code(201).send(response);
    } catch (error) {
      return sendError(reply, error);
    }
  });

  app.patch<{ Params: { id: string } }>("/api/conversations/:id", async (request, reply) => {
    const body = RenameBody.safeParse(request.body);
    if (!body.success) return reply.code(400).send({ error: z.prettifyError(body.error) });
    try {
      const response: OpenChatResponse = { conversation: office.renameTopic(request.params.id, body.data.title) };
      return response;
    } catch (error) {
      return sendError(reply, error);
    }
  });

  // Meetings (DESIGN.md › Meetings): the operator calls one, speaks in it, approves its conclusion, or ends it.
  app.post("/api/meetings", async (request, reply) => {
    const body = bodyOf(MeetingBody, request.body);
    if (!body.ok) return reply.code(400).send({ error: body.error });
    try {
      const meeting: Meeting = office.meetings.call({ ...body.data, calledBy: "operator" });
      return reply.code(201).send(meeting);
    } catch (error) {
      return sendError(reply, error);
    }
  });

  app.post<{ Params: { id: string } }>("/api/meetings/:id/messages", async (request, reply) => {
    const body = bodyOf(SayBody, request.body);
    if (!body.ok) return reply.code(400).send({ error: body.error });
    try {
      return reply.code(201).send({ message: office.meetings.say(request.params.id, body.data.text) });
    } catch (error) {
      return sendError(reply, error);
    }
  });

  app.post<{ Params: { id: string } }>("/api/meetings/:id/approve", async (request, reply) => {
    const body = bodyOf(OutcomeBody, request.body);
    if (!body.ok) return reply.code(400).send({ error: body.error });
    try {
      const meeting: Meeting = office.meetings.approve(request.params.id, body.data.outcomeId);
      return meeting;
    } catch (error) {
      return sendError(reply, error);
    }
  });

  app.post<{ Params: { id: string } }>("/api/meetings/:id/end", async (request, reply) => {
    try {
      const meeting: Meeting = office.meetings.end(request.params.id);
      return meeting;
    } catch (error) {
      return sendError(reply, error);
    }
  });

  app.patch<{ Params: { id: string } }>("/api/agents/:id", async (request, reply) => {
    const body = ProfileBody.safeParse(request.body);
    if (!body.success) return reply.code(400).send({ error: z.prettifyError(body.error) });
    try {
      const agent: Agent = office.updateProfile(request.params.id, body.data);
      return agent;
    } catch (error) {
      return sendError(reply, error);
    }
  });

  app.put<{ Params: { id: string } }>("/api/agents/:id/trusted-developer", async (request, reply) => {
    const body = bodyOf(TrustedDeveloperBody, request.body);
    if (!body.ok) return reply.code(400).send({ error: body.error });
    try {
      return office.setTrustedDeveloper(request.params.id, body.data.enabled);
    } catch (error) {
      return sendError(reply, error);
    }
  });

  // Web search is a grant the operator gives (DESIGN.md › Authority and data boundaries).
  app.put<{ Params: { id: string } }>("/api/agents/:id/web", async (request, reply) => {
    const body = bodyOf(WebBody, request.body);
    if (!body.ok) return reply.code(400).send({ error: body.error });
    try {
      const agent: Agent = office.setWebGrant(request.params.id, body.data);
      return agent;
    } catch (error) {
      return sendError(reply, error);
    }
  });

  // What staff run on (DESIGN.md › Staff and work model).
  app.get("/api/models", async (_request, reply) => {
    try {
      const response: ModelsResponse = { models: await office.models(), officeDefault: office.officeDefault(), workerModel: office.workerModel() };
      return response;
    } catch (error) {
      return sendError(reply, new ConflictError(`The list of models isn't available right now: ${error instanceof Error ? error.message : String(error)}`));
    }
  });

  // Project folders staff work in (DESIGN.md › Projects).
  app.get("/api/projects", async () => office.projects.list());

  app.post("/api/projects", async (request, reply) => {
    const body = bodyOf(AddProjectBody, request.body);
    if (!body.ok) return reply.code(400).send({ error: body.error });
    try {
      return await office.projects.add(body.data);
    } catch (error) {
      return sendError(reply, error);
    }
  });

  app.delete<{ Params: { id: string } }>("/api/projects/:id", async (request, reply) => {
    try {
      office.projects.remove(request.params.id);
      return reply.code(204).send();
    } catch (error) {
      return sendError(reply, error);
    }
  });

  app.put<{ Params: { id: string; agentId: string } }>("/api/projects/:id/grants/:agentId", async (request, reply) => {
    const body = bodyOf(GrantProjectBody, request.body);
    if (!body.ok) return reply.code(400).send({ error: body.error });
    if (body.data.access === "run" && body.data.unsafe !== true) {
      return reply.code(400).send({ error: "Running commands is unsafe: tick it to give it." });
    }
    try {
      office.projects.grant(request.params.id, request.params.agentId, body.data.access);
      return office.projects.list().find((project) => project.id === request.params.id);
    } catch (error) {
      return sendError(reply, error);
    }
  });

  app.get<{ Params: { id: string } }>("/api/assignments/:id/diff", async (request, reply) => {
    try {
      return await office.projects.diff(request.params.id);
    } catch (error) {
      return sendError(reply, error);
    }
  });

  app.post<{ Params: { id: string } }>("/api/assignments/:id/merge", async (request, reply) => {
    try {
      return await office.projects.merge(request.params.id);
    } catch (error) {
      return sendError(reply, error);
    }
  });

  app.post<{ Params: { id: string } }>("/api/assignments/:id/discard", async (request, reply) => {
    try {
      return await office.projects.discard(request.params.id);
    } catch (error) {
      return sendError(reply, error);
    }
  });

  app.put("/api/settings/office-default", async (request, reply) => {
    const body = bodyOf(OfficeDefaultBody, request.body);
    if (!body.ok) return reply.code(400).send({ error: body.error });
    try {
      const response: ModelsResponse = { models: await office.setOfficeDefault(body.data.officeDefault), officeDefault: office.officeDefault(), workerModel: office.workerModel() };
      return response;
    } catch (error) {
      return sendError(reply, error);
    }
  });

  // What workers run on (DESIGN.md › Staff and work model): null for each to start on its supervisor's model.
  app.put("/api/settings/worker-model", async (request, reply) => {
    const body = bodyOf(WorkerModelBody, request.body);
    if (!body.ok) return reply.code(400).send({ error: body.error });
    try {
      await office.setWorkerModel(body.data.workerModel);
      const response: ModelsResponse = { models: await office.models(), officeDefault: office.officeDefault(), workerModel: office.workerModel() };
      return response;
    } catch (error) {
      return sendError(reply, error);
    }
  });

  // Model accounts: the operator signs in to and out of each provider from AiHub.
  app.post<{ Params: { provider: string } }>("/api/accounts/:provider/sign-in", async (request, reply) => {
    try {
      const response: AccountSignInResponse = await office.signIn(request.params.provider);
      return response;
    } catch (error) {
      return sendError(reply, error);
    }
  });

  app.post<{ Params: { provider: string } }>("/api/accounts/:provider/code", async (request, reply) => {
    const body = bodyOf(AccountCodeBody, request.body);
    if (!body.ok) return reply.code(400).send({ error: body.error });
    try {
      office.submitSignInCode(request.params.provider, body.data.code);
      return reply.code(204).send();
    } catch (error) {
      return sendError(reply, error);
    }
  });

  app.post<{ Params: { provider: string } }>("/api/accounts/:provider/cancel", async (request, reply) => {
    office.cancelSignIn(request.params.provider);
    return reply.code(204).send();
  });

  app.post<{ Params: { provider: string } }>("/api/accounts/:provider/sign-out", async (request, reply) => {
    try {
      return await office.signOut(request.params.provider);
    } catch (error) {
      return sendError(reply, error);
    }
  });

  app.put<{ Params: { id: string } }>("/api/agents/:id/model", async (request, reply) => {
    const body = bodyOf(ModelBody, request.body);
    if (!body.ok) return reply.code(400).send({ error: body.error });
    try {
      const agent: Agent = await office.setModel(request.params.id, body.data);
      return agent;
    } catch (error) {
      return sendError(reply, error);
    }
  });

  app.delete<{ Params: { id: string } }>("/api/agents/:id/web", async (request, reply) => {
    try {
      const agent: Agent = office.setWebGrant(request.params.id, null);
      return agent;
    } catch (error) {
      return sendError(reply, error);
    }
  });

  app.post<{ Params: { id: string } }>("/api/proposals/:id/approve", async (request, reply) => {
    const body = bodyOf(ApproveBody, request.body);
    if (!body.ok) return reply.code(400).send({ error: body.error });
    try {
      return await approveProposal(office, request.params.id, body.data);
    } catch (error) {
      return sendError(reply, error);
    }
  });

  app.post<{ Params: { id: string } }>("/api/proposals/:id/preview", async (request, reply) => {
    const body = bodyOf(PreviewBody, request.body);
    if (!body.ok) return reply.code(400).send({ error: body.error });
    try {
      const preview: SourcePreview = await previewProposal(office, request.params.id, body.data.sourcePath);
      return preview;
    } catch (error) {
      return sendError(reply, error);
    }
  });

  app.post<{ Params: { id: string } }>("/api/proposals/:id/decline", async (request, reply) => {
    const body = bodyOf(ReasonBody, request.body);
    if (!body.ok) return reply.code(400).send({ error: body.error });
    try {
      return declineProposal(office, request.params.id, body.data.reason);
    } catch (error) {
      return sendError(reply, error);
    }
  });

  // Services (DESIGN.md › Connectors and capabilities): the operator approves, signs in, checks, and removes them.
  const registrations = {
    microsoft: process.env.KONTOR_MICROSOFT_CLIENT_ID,
    google: process.env.KONTOR_GOOGLE_CLIENT_ID,
    googleSecret: process.env.KONTOR_GOOGLE_CLIENT_SECRET,
  };
  app.get("/api/services/setup", async () => ({
    callback: `http://127.0.0.1:${options.port ?? (app.server.address() as AddressInfo).port}${SIGN_IN_CALLBACK}`,
    microsoft: !!registrations.microsoft,
    google: !!(registrations.google && registrations.googleSecret),
  }));

  app.post("/api/services", async (request, reply) => {
    if (options.sampleOffice) return reply.code(403).send({ error: "Connect services in the live office." });
    const parsed = ConnectBody.safeParse(request.body);
    if (!parsed.success) return reply.code(400).send({ error: "Check the connection fields, header names and environment variables." });
    const { connection, confirmLocal } = parsed.data;
    try {
      if (connection.kind === "app") {
        return await office.services.propose(null, { ...connection, reason: "Added from Integrations." });
      }
      if (connection.kind === "native") {
        const google = connection.native === "googleCalendar" || connection.native === "gmail";
        // Never attach an installation's secret to an operator-supplied client ID.
        const clientId = connection.clientId ?? (google ? registrations.google : registrations.microsoft);
        const clientSecret = connection.clientId ? connection.clientSecret : google ? registrations.googleSecret : undefined;
        if (!clientId || (google && !clientSecret)) throw new InvalidRequestError("Supply the desktop OAuth application registration first.");
        return await office.services.connect({ ...connection, clientId, clientSecret }, false);
      }
      return await office.services.connect(connection, confirmLocal);
    } catch (error) {
      if (error instanceof InvalidRequestError || error instanceof ConflictError) return sendError(reply, error);
      return reply.code(400).send({ error: "Could not add that connection. Check your account, vault and settings." });
    }
  });

  app.get<{ Querystring: { refresh?: string } }>("/api/services/apps", async (request, reply) => {
    try {
      const response: AppsResponse = { apps: await office.services.apps(request.query.refresh === "1") };
      return response;
    } catch (error) {
      return sendError(reply, error);
    }
  });

  app.post<{ Params: { id: string } }>("/api/services/:id/approve", async (request, reply) => {
    const body = bodyOf(ApproveServiceBody, request.body);
    if (!body.ok) return reply.code(400).send({ error: body.error });
    try {
      const service: Service = await office.services.approve(request.params.id, body.data.unsafe ?? []);
      return service;
    } catch (error) {
      return sendError(reply, error);
    }
  });

  app.post<{ Params: { id: string } }>("/api/services/:id/decline", async (request, reply) => {
    const body = bodyOf(ReasonBody, request.body);
    if (!body.ok) return reply.code(400).send({ error: body.error });
    try {
      const service: Service = office.services.decline(request.params.id, body.data.reason);
      return service;
    } catch (error) {
      return sendError(reply, error);
    }
  });

  app.post<{ Params: { id: string } }>("/api/services/:id/sign-in", async (request, reply) => {
    try {
      const response: ServiceSignInResponse = await office.services.signIn(request.params.id);
      return response;
    } catch (error) {
      return sendError(reply, error);
    }
  });

  // Where a service's sign-in page sends the browser back. It is outside /api, since the browser comes
  // from the service's site without AiHub's token: the sign-in's own single-use state vouches for it.
  // Its address carries the sign-in's code, so the request isn't logged.
  app.get<{ Querystring: Record<string, string | undefined> }>(SIGN_IN_CALLBACK, { logLevel: "warn" }, async (request, reply) => {
    const { ok, error, service } = await office.services.finishSignIn(request.query);
    const target = service ? ` to ${service}` : "";
    const [title, text] = ok
      ? [`Signed in${target}`, "AiHub keeps the sign-in. You can close this tab and go back to AiHub."]
      : [`The sign-in${target} didn't finish`, `${error ?? "No reason given."} Try again from the service's card in AiHub.`];
    return reply.code(ok ? 200 : 400).type("text/html; charset=utf-8").send(signInPage(title, text));
  });

  // A whole team on one card (DESIGN.md › Recruitment and delegation).
  app.post<{ Params: { id: string } }>("/api/teams/:id/approve", async (request, reply) => {
    const body = bodyOf(ApproveTeamBody, request.body);
    if (!body.ok) return reply.code(400).send({ error: body.error });
    try {
      const team: TeamProposal = await approveTeam(office, request.params.id, body.data);
      return team;
    } catch (error) {
      return sendError(reply, error);
    }
  });

  app.post<{ Params: { id: string } }>("/api/teams/:id/decline", async (request, reply) => {
    const body = bodyOf(ReasonBody, request.body);
    if (!body.ok) return reply.code(400).send({ error: body.error });
    try {
      const team: TeamProposal = declineTeam(office, request.params.id, body.data.reason);
      return team;
    } catch (error) {
      return sendError(reply, error);
    }
  });

  // What the Chief of Staff may do without asking (DESIGN.md › Authority and data boundaries).
  app.put("/api/settings/chief-permissions", async (request, reply) => {
    const body = bodyOf(ChiefPermissionsBody, request.body);
    if (!body.ok) return reply.code(400).send({ error: body.error });
    return office.setChiefPermissions(body.data);
  });

  // Whether the Chief of Staff may look into the account to set staff up: the operator's answer to her card, or a change on the service's.
  app.put<{ Params: { id: string } }>("/api/services/:id/chief-look", async (request, reply) => {
    const body = bodyOf(ChiefLookBody, request.body);
    if (!body.ok) return reply.code(400).send({ error: body.error });
    try {
      const service: Service = office.services.answerLook(request.params.id, body.data.allowed);
      return service;
    } catch (error) {
      return sendError(reply, error);
    }
  });

  app.post<{ Params: { id: string } }>("/api/services/:id/refresh", async (request, reply) => {
    try {
      const service: Service = await office.services.refresh(request.params.id);
      return service;
    } catch (error) {
      return sendError(reply, error);
    }
  });

  app.post<{ Params: { id: string } }>("/api/services/:id/remove", async (request, reply) => {
    try {
      const service: Service = office.services.remove(request.params.id);
      return service;
    } catch (error) {
      return sendError(reply, error);
    }
  });

  // The Access panel: what staff can reach, beyond what the snapshot holds.
  app.get("/api/access", async () => {
    const response: AccessResponse = {
      staff: office.store.listAgents().map((agent) => ({ agentId: agent.id, kinds: office.gateway.toolsByKind(agent.id) })),
    };
    return response;
  });

  app.post<{ Params: { id: string } }>("/api/services/:id/grants", async (request, reply) => {
    if (options.sampleOffice) return reply.code(403).send({ error: "Use a live office to grant access." });
    const parsed = bodyOf(z.object({
      agentId: z.string().min(1), operation: z.string().min(1).max(120), checkedAt: z.string(), acknowledge: z.boolean(),
    }).strict(), request.body);
    if (!parsed.ok) return reply.code(400).send({ error: parsed.error });
    const { agentId, operation, checkedAt, acknowledge } = parsed.data;
    try {
      office.services.grant(request.params.id, agentId, operation, checkedAt, acknowledge);
      return reply.code(204).send();
    } catch (error) {
      return sendError(reply, error);
    }
  });

  app.delete<{ Params: { id: string } }>("/api/service-grants/:id", async (request, reply) => {
    try {
      office.services.revokeGrant(numericId(request.params.id, "grant"));
      return reply.code(204).send();
    } catch (error) {
      return sendError(reply, error);
    }
  });

  app.delete<{ Params: { id: string; agentId: string } }>("/api/connections/:id/grants/:agentId", async (request, reply) => {
    try {
      office.revokeSource(request.params.id, request.params.agentId);
      return reply.code(204).send();
    } catch (error) {
      return sendError(reply, error);
    }
  });

  app.post<{ Params: { id: string } }>("/api/items/:id/dismiss", async (request, reply) => {
    const body = bodyOf(CloseItemBody, request.body);
    if (!body.ok) return reply.code(400).send({ error: body.error });
    try {
      return office.closeItem(Number(request.params.id), "dismissed", body.data.note?.trim() || null);
    } catch (error) {
      return sendError(reply, error);
    }
  });

  app.post<{ Params: { id: string } }>("/api/items/:id/resolve", async (request, reply) => {
    const body = bodyOf(CloseItemBody, request.body);
    if (!body.ok) return reply.code(400).send({ error: body.error });
    try {
      return office.closeItem(Number(request.params.id), "resolved", body.data.note?.trim() || null);
    } catch (error) {
      return sendError(reply, error);
    }
  });

  // Views (DESIGN.md › Views): a dashboard fetches read-only office data, and the operator removes dashboards.
  app.post<{ Params: { id: string } }>("/api/views/:id/draft", async (request, reply) => {
    const body = bodyOf(z.object({ updatedAt: z.string().max(64), body: z.string().trim().min(1).max(4000), time: z.string().max(5) }).strict(), request.body);
    if (!body.ok) return reply.code(400).send({ error: body.error });
    try {
      return office.views.saveDraft(request.params.id, body.data);
    } catch (error) {
      return sendError(reply, error);
    }
  });

  app.post("/api/views/data", async (request, reply) => {
    const body = bodyOf(ViewDataBody, request.body);
    if (!body.ok) return reply.code(400).send({ error: body.error });
    try {
      return await answerData(office, body.data.tool, body.data.args ?? {}, new Date(), body.data.viewId);
    } catch (error) {
      return sendError(reply, error);
    }
  });

  app.delete<{ Params: { id: string } }>("/api/views/:id", async (request, reply) => {
    try {
      office.views.remove(request.params.id);
      return reply.code(204).send();
    } catch (error) {
      return sendError(reply, error);
    }
  });

  app.post<{ Params: { id: string } }>("/api/responsibilities/:id/end", async (request, reply) => {
    try {
      const responsibility = office.endResponsibility(request.params.id);
      withdrawStaffChanges(office, responsibility.ownerId, "You ended the responsibility yourself.");
      return responsibility;
    } catch (error) {
      return sendError(reply, error);
    }
  });

  // Staff changes from the Chief of Staff's review (DESIGN.md › Staff review): the operator approves or declines each.
  app.post<{ Params: { id: string } }>("/api/staff-changes/:id/approve", async (request, reply) => {
    try {
      const body = bodyOf(ApproveServiceBody, request.body ?? {});
      if (!body.ok) return reply.code(400).send({ error: body.error });
      const change: StaffChange = await approveStaffChange(office, numericId(request.params.id, "staff change"), body.data.unsafe ?? []);
      return change;
    } catch (error) {
      return sendError(reply, error);
    }
  });

  app.post<{ Params: { id: string } }>("/api/staff-changes/:id/decline", async (request, reply) => {
    const body = bodyOf(ReasonBody, request.body);
    if (!body.ok) return reply.code(400).send({ error: body.error });
    try {
      const change: StaffChange = declineStaffChange(office, numericId(request.params.id, "staff change"), body.data.reason?.trim() || null);
      return change;
    } catch (error) {
      return sendError(reply, error);
    }
  });

  // Office changes the Chief of Staff made or asked for (DESIGN.md › Office changes): the operator approves or declines one that waits, and undoes one that was made.
  app.post<{ Params: { id: string } }>("/api/changes/:id/approve", async (request, reply) => {
    const body = bodyOf(ApproveChangeBody, request.body ?? {});
    if (!body.ok) return reply.code(400).send({ error: body.error });
    try {
      const change: OfficeChange = await approveOfficeChange(office, numericId(request.params.id, "change"), { ticked: body.data.unsafe === true, always: body.data.always === true });
      return change;
    } catch (error) {
      return sendError(reply, error);
    }
  });

  app.post<{ Params: { id: string } }>("/api/changes/:id/decline", async (request, reply) => {
    const body = bodyOf(ReasonBody, request.body ?? {});
    if (!body.ok) return reply.code(400).send({ error: body.error });
    try {
      const change: OfficeChange = declineOfficeChange(office, numericId(request.params.id, "change"), body.data.reason?.trim() || null);
      return change;
    } catch (error) {
      return sendError(reply, error);
    }
  });

  app.post<{ Params: { id: string } }>("/api/changes/:id/undo", async (request, reply) => {
    try {
      const change: OfficeChange = await undoOfficeChange(office, numericId(request.params.id, "change"));
      return change;
    } catch (error) {
      return sendError(reply, error);
    }
  });

  // The operator asks for a staff review now. It runs in the background; its message and cards arrive in the Chief of Staff's chat.
  app.post("/api/staff-review", async (_request, reply) => {
    try {
      const review = office.staffReview.run();
      review.catch((error: unknown) => app.log.error({ err: error }, "The staff review failed"));
      return reply.code(202).send({ started: true });
    } catch (error) {
      return sendError(reply, error);
    }
  });

  // The office policy: the operator writes it, or approves or declines the Chief of Staff's proposal.
  app.put("/api/policy", async (request, reply) => {
    const body = bodyOf(PolicyBody, request.body);
    if (!body.ok) return reply.code(400).send({ error: body.error });
    try {
      const policy: PolicyVersion = writePolicy(office, body.data.body);
      return policy;
    } catch (error) {
      return sendError(reply, error);
    }
  });

  app.post<{ Params: { id: string } }>("/api/policy/:id/approve", async (request, reply) => {
    try {
      const policy: PolicyVersion = approvePolicy(office, policyId(request.params.id));
      return policy;
    } catch (error) {
      return sendError(reply, error);
    }
  });

  app.post<{ Params: { id: string } }>("/api/policy/:id/decline", async (request, reply) => {
    const body = bodyOf(ReasonBody, request.body);
    if (!body.ok) return reply.code(400).send({ error: body.error });
    try {
      const policy: PolicyVersion = declinePolicy(office, policyId(request.params.id), body.data.reason?.trim() || null);
      return policy;
    } catch (error) {
      return sendError(reply, error);
    }
  });

  // Kontor: mandates, the ledger, asks and spaces (docs/v2/03-technical-plan.md › Authority and undo).
  // Vera has a gateway tool for each change here (@aihub/core: gateway/mandate-tools.ts).
  app.get("/api/mandates", async () => office.store.kontor.listMandates());

  app.post("/api/mandates", async (request, reply) => {
    const body = bodyOf(MandateInputSchema, request.body);
    if (!body.ok) return reply.code(400).send({ error: body.error });
    try {
      return reply.code(201).send(office.mandates.create(body.data, "operator"));
    } catch (error) {
      return sendError(reply, error);
    }
  });

  app.patch<{ Params: { id: string } }>("/api/mandates/:id", async (request, reply) => {
    const body = bodyOf(MandatePatchSchema, request.body);
    if (!body.ok) return reply.code(400).send({ error: body.error });
    try {
      return office.mandates.update(request.params.id, body.data, "operator");
    } catch (error) {
      return sendError(reply, error);
    }
  });

  for (const [action, status] of [["pause", "paused"], ["resume", "active"]] as const) {
    app.post<{ Params: { id: string } }>(`/api/mandates/:id/${action}`, async (request, reply) => {
      try {
        return office.mandates.setStatus(request.params.id, status, "operator");
      } catch (error) {
        return sendError(reply, error);
      }
    });
  }

  app.post<{ Params: { id: string } }>("/api/mandates/:id/run", async (request, reply) => {
    try {
      return reply.code(202).send({ message: office.mandates.runNow(request.params.id, "The operator") });
    } catch (error) {
      return sendError(reply, error);
    }
  });

  app.get("/api/receipts/week", async () => office.store.kontor.week());
  app.get("/api/receipts", async (request, reply) => {
    const query = bodyOf(ReceiptsQuery, request.query);
    if (!query.ok) return reply.code(400).send({ error: query.error });
    return office.store.kontor.listReceipts(query.data);
  });

  app.post<{ Params: { id: string } }>("/api/receipts/:id/undo", async (request, reply) => {
    try {
      return await office.mandates.undoReceipt(request.params.id, "operator");
    } catch (error) {
      return sendError(reply, error);
    }
  });

  app.post<{ Params: { id: string } }>("/api/asks/:id/answer", async (request, reply) => {
    const body = bodyOf(AnswerAskBody, request.body);
    if (!body.ok) return reply.code(400).send({ error: body.error });
    try {
      return await office.mandates.answer(request.params.id, body.data);
    } catch (error) {
      return sendError(reply, error);
    }
  });

  app.post("/api/spaces", async (request, reply) => {
    const body = bodyOf(SpaceInputSchema, request.body);
    if (!body.ok) return reply.code(400).send({ error: body.error });
    try {
      return reply.code(201).send(office.mandates.createSpace(body.data));
    } catch (error) {
      return sendError(reply, error);
    }
  });

  app.patch<{ Params: { id: string } }>("/api/spaces/:id", async (request, reply) => {
    const body = bodyOf(SpacePatchSchema, request.body);
    if (!body.ok) return reply.code(400).send({ error: body.error });
    try {
      return office.mandates.updateSpace(request.params.id, body.data);
    } catch (error) {
      return sendError(reply, error);
    }
  });

  app.patch<{ Params: { id: string } }>("/api/routines/:id", async (request, reply) => {
    const body = bodyOf(RoutineBody, request.body);
    if (!body.ok) return reply.code(400).send({ error: body.error });
    try {
      const { scheduler } = office;
      if (!scheduler) throw new ConflictError("This daemon runs no routines.");
      const { weekends, paused } = body.data;
      let routine = weekends === undefined ? null : scheduler.setWeekends(request.params.id, weekends);
      if (paused !== undefined) routine = scheduler.setPaused(request.params.id, paused);
      return routine;
    } catch (error) {
      return sendError(reply, error);
    }
  });

  app.post<{ Params: { id: string } }>("/api/routines/:id/run", async (request, reply) => {
    try {
      if (!office.scheduler) throw new ConflictError("This daemon runs no routines.");
      return reply.code(202).send({ occurrenceId: office.scheduler.runNow(request.params.id) });
    } catch (error) {
      return sendError(reply, error);
    }
  });

  // Notes live at their vault path, such as /api/notes/Staff/chief-of-staff/Vera.md.
  app.get<{ Params: { "*": string } }>("/api/notes/*", async (request, reply) => {
    const path = notePath(request.params["*"]);
    if (!path) return reply.code(400).send({ error: "Not a note path" });
    const note: Note | null = office.notebook.read(path);
    return note ?? reply.code(404).send({ error: `No note at ${path}` });
  });

  app.put<{ Params: { "*": string } }>("/api/notes/*", async (request, reply) => {
    const path = notePath(request.params["*"]);
    if (!path) return reply.code(400).send({ error: "Not a note path" });
    const body = NoteBody.safeParse(request.body);
    if (!body.success) return reply.code(400).send({ error: z.prettifyError(body.error) });
    try {
      const note: NoteSummary = office.notebook.writeByOperator(path, body.data.body);
      return note;
    } catch (error) {
      return sendError(reply, error);
    }
  });

  // Server-sent events. A client loads /api/state, then follows from that snapshot's lastEventId.
  // EventSource sends Last-Event-ID itself when it reconnects. Open streams are ended on shutdown,
  // which would otherwise wait for every browser tab to disconnect.
  const streams = new Set<() => void>();
  app.addHook("preClose", async () => {
    for (const end of streams) end();
  });

  app.get<{ Querystring: { after?: string } }>("/api/events", (request, reply) => {
    const after = String(request.headers["last-event-id"] ?? request.query.after ?? office.bus.lastEventId);
    reply.hijack();
    const response = reply.raw;
    response.writeHead(200, {
      "content-type": "text/event-stream; charset=utf-8",
      "cache-control": "no-store",
      connection: "keep-alive",
    });
    // Start the body now, not with the first event, so the browser sees the stream open even
    // through a proxy that holds the headers until data arrives. EventSource ignores comments.
    response.write(": open\n\n");

    const backlog = office.bus.after(after);
    if (backlog === null) {
      response.end(`data: ${JSON.stringify({ type: "resync" })}\n\n`);
      return;
    }
    const send = ({ id, event }: SequencedEvent) => response.write(`id: ${office.bus.format(id)}\ndata: ${JSON.stringify(event)}\n\n`);
    for (const event of backlog) send(event);
    const unsubscribe = office.bus.subscribe(send);
    const heartbeat = setInterval(() => response.write(": keep-alive\n\n"), options.heartbeatMs ?? 15_000);
    const end = () => {
      clearInterval(heartbeat);
      unsubscribe();
      streams.delete(end);
      response.end();
    };
    streams.add(end);
    request.raw.on("close", end);
  });

  // API keys and addresses for the API runtime's providers (@aihub/runtimes: api/routes.ts).
  if (options.apiProviders) registerProviderRoutes(app, options.apiProviders);

  if (options.webRoot && existsSync(options.webRoot)) {
    await app.register(fastifyStatic, { root: options.webRoot });
    app.setNotFoundHandler((request, reply) =>
      request.url.startsWith("/api/") ? reply.code(404).send({ error: "Not found" }) : reply.sendFile("index.html"),
    );
  }

  return app;
}
