import * as NodeOS from "node:os";

import {
  isListedThreadLineage,
  type OrchestrationV2AppThread,
  type ThreadId,
} from "@t3tools/contracts";
import * as Effect from "effect/Effect";
import * as FileSystem from "effect/FileSystem";
import * as Path from "effect/Path";
import * as Semaphore from "effect/Semaphore";
import * as Stream from "effect/Stream";

import * as ServerConfig from "../config.ts";
import type { OrchestratorV2Shape } from "../orchestration-v2/Orchestrator.ts";
import * as ProjectionStore from "../orchestration-v2/ProjectionStore.ts";
import * as ProcessRunner from "../processRunner.ts";
import { forkParked } from "../serverActivation.ts";

export const COMMAND = "python3";
export const TIMEOUT = "2 minutes";

export const isTopLevelSettled = (thread: OrchestrationV2AppThread): boolean =>
  thread.deletedAt === null &&
  thread.settledOverride === "settled" &&
  thread.lineage.parentThreadId === null &&
  isListedThreadLineage(thread.lineage);

export const make = Effect.fn("SettledThreadExport.make")(function* (scriptPath?: string) {
  const projections = yield* ProjectionStore.ProjectionStoreV2;
  const runner = yield* ProcessRunner.ProcessRunner;
  const config = yield* ServerConfig.ServerConfig;
  const fileSystem = yield* FileSystem.FileSystem;
  const path = yield* Path.Path;
  const exporter =
    scriptPath ?? path.join(NodeOS.homedir(), ".local/share/t3-learning/exporter.py");
  const permit = yield* Semaphore.make(1);
  let warnedMissingExporter = false;

  const handle = Effect.fn("SettledThreadExport.handle")(
    function* (threadId: ThreadId) {
      const thread = yield* projections.findThread(threadId);
      if (thread === null || !isTopLevelSettled(thread)) return;

      if (!(yield* fileSystem.exists(exporter))) {
        if (!warnedMissingExporter) {
          warnedMissingExporter = true;
          yield* Effect.logWarning("Settled thread exporter script is missing", { threadId });
        }
        return;
      }

      const { code, stderr, timedOut } = yield* runner.run({
        command: COMMAND,
        args: ["-E", exporter, "--thread", threadId, "--source", config.dbPath],
        timeout: TIMEOUT,
        timeoutBehavior: "timedOutResult",
      });
      if (timedOut || code !== 0) {
        yield* Effect.logWarning("Settled thread export failed", {
          threadId,
          code,
          stderr: stderr.slice(-500),
          timedOut,
        });
      }
    },
    (effect, threadId) =>
      permit
        .withPermit(effect)
        .pipe(
          Effect.catchCause((cause) =>
            Effect.logWarning("Could not run settled thread export", { threadId, cause }),
          ),
        ),
  );

  const start = Effect.fn("SettledThreadExport.start")(
    (events: OrchestratorV2Shape["streamDomainEvents"]) =>
      forkParked(
        events.pipe(
          Stream.filter((event) => event.type === "thread.settled"),
          Stream.runForEach((event) => handle(event.threadId)),
          Effect.catchCause((cause) =>
            Effect.logWarning("Settled thread export event stream failed", { cause }),
          ),
        ),
      ),
  );

  return { start };
});
