import { useCallback, useEffect, useMemo, useReducer, useRef, useState } from "react";
import type { MandateInput, ApproveTeamRequest, ChiefPermissions, AccountSignInResponse, Conversation, DaemonEvent, Meeting, ModelChoice, ModelOption, OfficeDefault, ProjectAccess, SourcePreview, UpdateAgentRequest, WebGrant } from "@aihub/shared";
import {
  addProject,
  grantProject,
  removeProject,
  approvePolicy,
  approveProposal,
  cancelAccountSignIn,
  setOfficeDefault,
  approveTeam,
  declineTeam,
  answerChiefLook,
  setChiefPermissions,
  setWorkerModel,
  signInAccount,
  signOutAccount,
  submitAccountCode,
  approveService,
  approveChange,
  approveStaffChange,
  approveMeeting,
  callMeeting,
  endMeeting,
  sayInMeeting,
  declineService,
  refreshService,
  removeService,
  revokeServiceGrant,
  revokeSource,
  signInService,
  connectOffice,
  declinePolicy,
  declineProposal,
  declineChange,
  declineStaffChange,
  undoChange,
  dismissItem,
  listModels,
  openChat,
  previewProposal,
  renameTopic,
  startTopic,
  putNote,
  removeView,
  resolveItem,
  runRoutine,
  runStaffReview,
  sendChat,
  setAgentModel,
  setTrustedDeveloper,
  setWebGrant,
  updateAgent,
  updateRoutine,
  viewData,
  writePolicy,
  answerAsk,
  createMandate,
  runMandate,
  setMandateRunning,
  undoReceipt,
  updateMandate,
} from "./api.ts";
import { initialOfficeState, officeReducer } from "./state.ts";

/** Commands the operator gives. Each applies the daemon's answer at once; the stream confirms it. */
export interface OfficeCommands {
  send(conversationId: string, text: string, upload?: import("@aihub/shared").ChatUpload): Promise<void>;
  /** Opens the operator's general chat with a staff member and returns it. */
  openChat(agentId: string): Promise<Conversation>;
  /** Starts a chat on a topic with a staff member and returns it. */
  startTopic(agentId: string, title?: string): Promise<Conversation>;
  renameTopic(conversationId: string, title: string): Promise<void>;
  /** Calls a meeting and returns it. Without participants, every supervisor comes. */
  callMeeting(agenda: string, participantIds?: string[]): Promise<Meeting>;
  sayInMeeting(meetingId: string, text: string): Promise<void>;
  approveMeeting(meetingId: string, outcomeId: number): Promise<void>;
  endMeeting(meetingId: string): Promise<void>;
  updateAgent(agentId: string, changes: UpdateAgentRequest): Promise<void>;
  setWeb(agentId: string, web: WebGrant | null): Promise<void>;
  setTrustedDeveloper(agentId: string, enabled: boolean): Promise<void>;
  /** Loads every provider's models into `models`, and the office default into `officeDefault`. */
  loadModels(): Promise<ModelOption[]>;
  /** Sets what staff without a model of their own run on. */
  setOfficeDefault(choice: OfficeDefault): Promise<void>;
  /** Sets what workers run on, or null for each to start on its supervisor's model. */
  setWorkerModel(choice: ModelChoice | null): Promise<void>;
  /** Starts signing in to a model provider, and returns its page for the browser. */
  signInAccount(provider: string): Promise<AccountSignInResponse>;
  /** Hands a provider's sign-in the code its page showed. */
  submitAccountCode(provider: string, code: string): Promise<void>;
  cancelAccountSignIn(provider: string): Promise<void>;
  signOutAccount(provider: string): Promise<void>;
  addProject(name: string, path: string): Promise<void>;
  removeProject(projectId: string): Promise<void>;
  /** Gives a supervisor access to a project, or takes it away with null. Running commands needs `unsafe`. */
  grantProject(projectId: string, agentId: string, access: ProjectAccess | null, unsafe: boolean): Promise<void>;
  setModel(agentId: string, choice: ModelChoice): Promise<void>;
  setWeekends(routineId: string, weekends: boolean): Promise<void>;
  /** Turns the standup on or off. */
  setRoutineOn(routineId: string, on: boolean): Promise<void>;
  savePolicy(body: string): Promise<void>;
  approvePolicy(policyId: number): Promise<void>;
  declinePolicy(policyId: number): Promise<void>;
  /** `unsafe` holds the keys of the unsafe grants the operator ticked. */
  approveStaffChange(changeId: number, unsafe?: string[]): Promise<void>;
  declineStaffChange(changeId: number): Promise<void>;
  /** An office change that waited: `unsafe` is the tick for an unsafe grant, `always` stops her asking for changes like it. */
  approveChange(changeId: number, options?: { unsafe?: boolean; always?: boolean }): Promise<void>;
  declineChange(changeId: number): Promise<void>;
  /** Puts staff back as they stood before a change the Chief of Staff made. */
  undoChange(changeId: number): Promise<void>;
  /** Asks the Chief of Staff to review the staff now. */
  reviewStaff(): Promise<void>;
  /** What a proposal's source would read at a path. Changes nothing. */
  preview(proposalId: string, sourcePath: string): Promise<SourcePreview>;
  /** `unsafe` holds the keys of the unsafe grants the operator ticked. */
  approve(proposalId: string, sourcePath?: string, unsafe?: string[]): Promise<void>;
  decline(proposalId: string): Promise<void>;
  approveTeam(teamId: string, request: ApproveTeamRequest): Promise<void>;
  declineTeam(teamId: string): Promise<void>;
  /** Whether the Chief of Staff may look into a service to set staff up. */
  answerLook(serviceId: string, allowed: boolean): Promise<void>;
  setChiefPermissions(permissions: ChiefPermissions): Promise<void>;
  approveService(serviceId: string, unsafe: string[]): Promise<void>;
  declineService(serviceId: string): Promise<void>;
  /** Starts a sign-in and returns the address to open in the browser. */
  signInService(serviceId: string): Promise<string>;
  refreshService(serviceId: string): Promise<void>;
  removeService(serviceId: string): Promise<void>;
  revokeServiceGrant(grantId: number): Promise<void>;
  revokeSource(connectionId: string, agentId: string): Promise<void>;
  dismiss(itemId: number, note?: string): Promise<void>;
  resolve(itemId: number, note?: string): Promise<void>;
  runRoutine(routineId: string): Promise<void>;
  saveNote(path: string, body: string): Promise<void>;
  /** Runs a dashboard's data tool. */
  viewData(tool: string, args: Record<string, unknown>, viewId: string): Promise<unknown>;
  removeDashboard(viewId: string): Promise<void>;
  /** Kontor. Each applies the daemon's answer at once; the stream confirms it. */
  createMandate(input: MandateInput): Promise<string>;
  updateMandate(mandateId: string, patch: Partial<MandateInput>): Promise<void>;
  setMandateRunning(mandateId: string, running: boolean): Promise<void>;
  /** Runs a mandate now, and returns what the daemon said it started. */
  runMandate(mandateId: string): Promise<string>;
  undoReceipt(receiptId: string): Promise<void>;
  answerAsk(askId: string, optionId: string, text?: string): Promise<void>;
}

/** The office state, kept current from the daemon, and the operator's commands. */
export function useOffice() {
  const [state, dispatch] = useReducer(officeReducer, initialOfficeState);
  const sendQueue = useRef<Promise<unknown>>(Promise.resolve());
  // Not part of the office's state: the daemon asks the providers for them on request.
  const [models, setModels] = useState<ModelOption[] | null>(null);
  const [officeDefault, setOfficeDefaultState] = useState<OfficeDefault | null>(null);
  const [workerModel, setWorkerModelState] = useState<ModelChoice | null>(null);

  useEffect(
    () =>
      connectOffice({
        onSnapshot: (snapshot) => dispatch({ type: "snapshot", snapshot }),
        onEvent: (event) => dispatch({ type: "event", event }),
        onStatus: (status, error) => dispatch({ type: "connection", status, error }),
      }),
    [],
  );

  // One request at a time, so messages sent in quick succession reach the daemon in order.
  const send = useCallback((conversationId: string, text: string, upload?: import("@aihub/shared").ChatUpload): Promise<void> => {
    const sending = sendQueue.current.then(() => sendChat({ conversationId, text, ...(upload && { upload }) }));
    sendQueue.current = sending.catch(() => undefined);
    return sending.then((response) => dispatch({ type: "sent", response }));
  }, []);

  const commands = useMemo<OfficeCommands>(() => {
    const apply = (event: DaemonEvent) => dispatch({ type: "event", event });
    return {
      send,
      openChat: async (agentId) => {
        const { conversation } = await openChat(agentId);
        apply({ type: "conversation", conversation });
        return conversation;
      },
      startTopic: async (agentId, title) => {
        const { conversation } = await startTopic(agentId, title);
        apply({ type: "conversation", conversation });
        return conversation;
      },
      renameTopic: async (conversationId, title) => {
        const { conversation } = await renameTopic(conversationId, title);
        apply({ type: "conversation", conversation });
      },
      callMeeting: async (agenda, participantIds) => {
        const meeting = await callMeeting(agenda, participantIds);
        dispatch({ type: "meeting_called", meeting });
        return meeting;
      },
      sayInMeeting: async (meetingId, text) => apply({ type: "message", message: await sayInMeeting(meetingId, text) }),
      approveMeeting: async (meetingId, outcomeId) => apply({ type: "meeting", meeting: await approveMeeting(meetingId, outcomeId) }),
      endMeeting: async (meetingId) => apply({ type: "meeting", meeting: await endMeeting(meetingId) }),
      updateAgent: async (agentId, changes) => apply({ type: "agent", agent: await updateAgent(agentId, changes) }),
      setWeb: async (agentId, web) => apply({ type: "agent", agent: await setWebGrant(agentId, web) }),
      setTrustedDeveloper: async (agentId, enabled) => apply({ type: "agent", agent: await setTrustedDeveloper(agentId, enabled) }),
      loadModels: async () => {
        const { models, officeDefault, workerModel } = await listModels();
        setModels(models);
        setOfficeDefaultState(officeDefault ?? null);
        setWorkerModelState(workerModel ?? null);
        return models;
      },
      setOfficeDefault: async (choice) => {
        const { models, officeDefault } = await setOfficeDefault(choice);
        setModels(models);
        setOfficeDefaultState(officeDefault ?? null);
      },
      setWorkerModel: async (choice) => {
        const { models, workerModel } = await setWorkerModel(choice);
        setModels(models);
        setWorkerModelState(workerModel ?? null);
      },
      signInAccount: (provider) => signInAccount(provider),
      submitAccountCode: (provider, code) => submitAccountCode(provider, code),
      cancelAccountSignIn: (provider) => cancelAccountSignIn(provider),
      signOutAccount: async (provider) => apply({ type: "runtime", runtime: await signOutAccount(provider) }),
      // The event stream brings the projects back, with the change.
      addProject: async (name, path) => void (await addProject({ name, path })),
      removeProject: async (projectId) => removeProject(projectId),
      grantProject: async (projectId, agentId, access, unsafe) => void (await grantProject(projectId, agentId, access, unsafe)),
      setModel: async (agentId, choice) => apply({ type: "agent", agent: await setAgentModel(agentId, choice) }),
      setWeekends: async (routineId, weekends) => apply({ type: "routine", routine: await updateRoutine(routineId, { weekends }) }),
      setRoutineOn: async (routineId, on) => apply({ type: "routine", routine: await updateRoutine(routineId, { paused: !on }) }),
      savePolicy: async (body) => apply({ type: "policy", policy: await writePolicy(body) }),
      approvePolicy: async (policyId) => apply({ type: "policy", policy: await approvePolicy(policyId) }),
      declinePolicy: async (policyId) => apply({ type: "policy", policy: await declinePolicy(policyId) }),
      approveStaffChange: async (changeId, unsafe) => apply({ type: "staff_change", change: await approveStaffChange(changeId, unsafe) }),
      declineStaffChange: async (changeId) => apply({ type: "staff_change", change: await declineStaffChange(changeId) }),
      approveChange: async (changeId, options) => apply({ type: "change", change: await approveChange(changeId, options) }),
      declineChange: async (changeId) => apply({ type: "change", change: await declineChange(changeId) }),
      undoChange: async (changeId) => apply({ type: "change", change: await undoChange(changeId) }),
      reviewStaff: () => runStaffReview(),
      preview: (proposalId, sourcePath) => previewProposal(proposalId, { sourcePath }),
      approve: async (proposalId, sourcePath, unsafe) =>
        apply({ type: "proposal", proposal: await approveProposal(proposalId, { ...(sourcePath && { sourcePath }), ...(unsafe?.length && { unsafe }) }) }),
      decline: async (proposalId) => apply({ type: "proposal", proposal: await declineProposal(proposalId) }),
      approveTeam: async (teamId, request) => apply({ type: "team", team: await approveTeam(teamId, request) }),
      declineTeam: async (teamId) => apply({ type: "team", team: await declineTeam(teamId) }),
      answerLook: async (serviceId, allowed) => apply({ type: "service", service: await answerChiefLook(serviceId, allowed) }),
      setChiefPermissions: async (permissions) => apply({ type: "chief_permissions", permissions: await setChiefPermissions(permissions) }),
      approveService: async (serviceId, unsafe) => apply({ type: "service", service: await approveService(serviceId, unsafe.length ? { unsafe } : {}) }),
      declineService: async (serviceId) => apply({ type: "service", service: await declineService(serviceId) }),
      signInService: async (serviceId) => (await signInService(serviceId)).url,
      refreshService: async (serviceId) => apply({ type: "service", service: await refreshService(serviceId) }),
      removeService: async (serviceId) => apply({ type: "service", service: await removeService(serviceId) }),
      revokeServiceGrant: (grantId) => revokeServiceGrant(grantId),
      revokeSource: (connectionId, agentId) => revokeSource(connectionId, agentId),
      dismiss: async (itemId, note) => apply({ type: "item", item: await dismissItem(itemId, note ? { note } : {}) }),
      resolve: async (itemId, note) => apply({ type: "item", item: await resolveItem(itemId, note ? { note } : {}) }),
      runRoutine: async (routineId) => {
        await runRoutine(routineId);
      },
      saveNote: async (path, body) => apply({ type: "note", note: await putNote(path, { body }) }),
      viewData: (tool, args, viewId) => viewData({ tool, args, viewId }),
      removeDashboard: async (viewId) => {
        await removeView(viewId);
        apply({ type: "view_removed", viewId });
      },
      createMandate: async (input) => {
        const mandate = await createMandate(input);
        apply({ type: "mandate", mandate });
        return mandate.id;
      },
      updateMandate: async (mandateId, patch) => apply({ type: "mandate", mandate: await updateMandate(mandateId, patch) }),
      setMandateRunning: async (mandateId, running) => apply({ type: "mandate", mandate: await setMandateRunning(mandateId, running) }),
      runMandate: async (mandateId) => (await runMandate(mandateId)).message,
      undoReceipt: async (receiptId) => apply({ type: "receipt", receipt: await undoReceipt(receiptId) }),
      answerAsk: async (askId, optionId, text) => apply({ type: "ask", ask: await answerAsk(askId, text ? { optionId, text } : { optionId }) }),
    };
  }, [send]);

  // Signing in to another account can bring other models: read them again when who is signed in changes.
  const signedIn = (state.runtime?.accounts ?? [])
    .filter((account) => account.signedIn)
    .map((account) => account.provider)
    .join(",");
  const loaded = models !== null;
  const { loadModels } = commands;
  useEffect(() => {
    if (loaded) void loadModels().catch(() => undefined);
    // Only a change in who is signed in reads them again.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [signedIn]);

  return { state, commands, models, officeDefault, workerModel };
}
