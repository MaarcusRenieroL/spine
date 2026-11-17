/**
 * Binds the real agent layer, approval policy and file layer into the daemon.
 *
 * Kept separate from `server.ts` so the HTTP surface can be constructed and
 * tested against fakes, and the real wiring is only needed at boot.
 */

import type { AgentId, AgentStatus, Task } from "@spine/types";
import { createAgentRegistry, getAllAgentStatuses } from "./agents/registry.js";
import { type DaemonConfig, loadDaemonConfig } from "./core/config.js";
import { CommandExecutor } from "./core/executor.js";
import { DaemonStore } from "./core/store.js";
import { WsHub } from "./core/ws-hub.js";
import type { DaemonDeps } from "./server.js";
import { createDaemonApp } from "./server.js";

export interface Runtime {
  config: DaemonConfig;
  store: DaemonStore;
  hub: WsHub;
  executor: CommandExecutor;
  deps: DaemonDeps;
}

export function createRuntime(overrides: Partial<DaemonConfig> = {}): Runtime {
  const config = loadDaemonConfig(overrides);
  const store = new DaemonStore({ dbPath: config.dbPath });
  const hub = new WsHub();
  const agents = createAgentRegistry({ config });
  const executor = new CommandExecutor({ config, store, hub, agents });

  const deps: DaemonDeps = {
    config,
    store,
    hub,
    agentStatuses: async (): Promise<AgentStatus[]> => getAllAgentStatuses(agents),
    executeCommand: async ({ prompt, projectId, preferredAgent, sessionId }) =>
      (await executor.execute({ prompt, projectId, preferredAgent, sessionId })).response,
    handoffTask: (taskId: string, agentId: AgentId): Task | null =>
      executor.handoff(taskId, agentId),
    resolveApproval: async (approvalId: string, approve: boolean): Promise<Task | null> =>
      executor.resolveApproval(approvalId, approve),
  };

  return { config, store, hub, executor, deps };
}

/** App factory wired to the real runtime. Used by `index.ts` and by tests. */
export function createProductionApp(overrides: Partial<DaemonConfig> = {}) {
  const runtime = createRuntime(overrides);
  const app = createDaemonApp(runtime.deps);
  return { app, runtime };
}
