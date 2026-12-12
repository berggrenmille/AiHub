// The routes that set up the API runtime's providers: which are set up, a key or address to save,
// one to forget, and a test call. Keys go into the credential vault and never come back out.
import type { FastifyInstance } from "fastify";
import { z } from "zod";
import type { ApiProviderStatus } from "@aihub/shared";
import type { ApiRuntime } from "./api-runtime.ts";
import { PROVIDERS, providerInfo, type ProviderInfo } from "./providers.ts";
import type { ProviderSettings } from "./settings.ts";

export type { ApiProviderStatus };

export interface ProviderRoutesOptions {
  /** One runtime per provider, as the daemon runs them. */
  runtimes: ApiRuntime[];
  settings: ProviderSettings;
  /** Called after a provider's setup changed, so the office asks who is signed in again. */
  storage?: string;
  onChange?: () => void;
}

const Url = z
  .string()
  .trim()
  .max(500)
  .refine((value) => {
    try {
      return ["http:", "https:"].includes(new URL(value).protocol);
    } catch {
      return false;
    }
  }, "Give an address that starts with http:// or https://");

const ProviderBody = z
  .object({
    apiKey: z
      .string()
      .trim()
      .min(1, "The API key is empty")
      .max(500)
      .regex(/^\S+$/, "An API key has no spaces in it")
      .optional(),
    baseUrl: Url.nullable().optional(),
  })
  .strict();

export function registerProviderRoutes(app: FastifyInstance, options: ProviderRoutesOptions) {
  const { settings } = options;
  const runtimeOf = (info: ProviderInfo) => options.runtimes.find((runtime) => runtime.name === info.name);

  async function status(info: ProviderInfo): Promise<ApiProviderStatus> {
    const hasKey = Boolean(await settings.apiKey(info.id).catch(() => null));
    return {
      id: info.id,
      name: info.name,
      kind: info.kind,
      configured: info.kind === "local" ? settings.enabled(info.id) : hasKey,
      hasKey,
      needsKey: info.needsKey,
      baseUrl: settings.baseUrl(info.id),
      defaultBaseUrl: info.defaultBaseUrl,
      keyHint: info.keyHint,
    };
  }

  const known = (id: string) => {
    const info = providerInfo(id);
    return info && runtimeOf(info) ? info : null;
  };

  app.get("/api/providers", async () => ({
    storage: options.storage,
    providers: await Promise.all(PROVIDERS.filter((info) => runtimeOf(info)).map(status)),
  }));

  app.put<{ Params: { provider: string } }>("/api/providers/:provider", async (request, reply) => {
    const info = known(request.params.provider);
    if (!info) return reply.code(404).send({ error: `Kontor doesn't run ${request.params.provider}` });
    const body = ProviderBody.safeParse(request.body ?? {});
    if (!body.success) return reply.code(400).send({ error: z.prettifyError(body.error) });
    const { apiKey, baseUrl } = body.data;
    if (info.needsKey && apiKey === undefined && !(await settings.apiKey(info.id))) {
      return reply.code(400).send({ error: `${info.name} needs an API key. ${info.keyHint}` });
    }
    if (apiKey !== undefined) await settings.setApiKey(info.id, apiKey);
    if (baseUrl !== undefined) settings.setBaseUrl(info.id, baseUrl);
    // Saving a local server's setup turns it on.
    if (info.kind === "local") settings.setEnabled(info.id, true);
    options.onChange?.();
    return status(info);
  });

  app.delete<{ Params: { provider: string } }>("/api/providers/:provider", async (request, reply) => {
    const info = known(request.params.provider);
    if (!info) return reply.code(404).send({ error: `Kontor doesn't run ${request.params.provider}` });
    settings.deleteApiKey(info.id);
    settings.setBaseUrl(info.id, null);
    settings.setEnabled(info.id, false);
    options.onChange?.();
    return status(info);
  });

  app.post<{ Params: { provider: string } }>("/api/providers/:provider/preview", async (request, reply) => {
    const info = known(request.params.provider);
    if (!info) return reply.code(404).send({ error: "Unknown provider" });
    return runtimeOf(info)!.preview();
  });

  app.post<{ Params: { provider: string } }>("/api/providers/:provider/test", async (request, reply) => {
    const info = known(request.params.provider);
    if (!info) return reply.code(404).send({ error: `Kontor doesn't run ${request.params.provider}` });
    return runtimeOf(info)!.check();
  });
}
