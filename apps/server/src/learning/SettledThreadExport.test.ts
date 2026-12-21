import * as NodeServices from "@effect/platform-node/NodeServices";
import * as NodeCrypto from "@effect/platform-node/NodeCrypto";
import { assert, it } from "@effect/vitest";
import { EventId, ThreadId, type OrchestrationV2AppThread } from "@t3tools/contracts";
import * as DateTime from "effect/DateTime";
import * as Deferred from "effect/Deferred";
import * as Effect from "effect/Effect";
import * as FileSystem from "effect/FileSystem";
import * as Layer from "effect/Layer";
import * as Logger from "effect/Logger";
import * as Path from "effect/Path";
import { ExitCode } from "effect/process/ChildProcessSpawner";
import * as Stream from "effect/Stream";

import { makeThread, threadCreatedEvent } from "../../testkit/PersistenceFixtures.ts";
import { ServerConfig } from "../config.ts";
import * as ProjectionStore from "../orchestration-v2/ProjectionStore.ts";
import * as Sqlite from "../persistence/Sqlite.ts";
import * as ProcessRunner from "../processRunner.ts";
import * as SettledThreadExport from "./SettledThreadExport.ts";

const now = DateTime.makeUnsafe("2026-12-21T00:00:00.000Z");
const settledThread = (id: string, overrides: Partial<OrchestrationV2AppThread> = {}) =>
  makeThread(ThreadId.make(id), now, { settledOverride: "settled", settledAt: now, ...overrides });

const root = settledThread("root");
const lineage = root.lineage;

it.each([
  ["main checkout", root, true],
  ["worktree", { ...root, worktreePath: "/worktree" }, true],
  ["subagent", { ...root, lineage: { ...lineage, relationshipToParent: "subagent" } }, false],
  [
    "fork",
    { ...root, lineage: { ...lineage, parentThreadId: root.id, relationshipToParent: "fork" } },
    false,
  ],
  ["side chat", { ...root, lineage: { ...lineage, sideChat: true } }, false],
  ["workflow step", { ...root, lineage: { ...lineage, workflowStep: true } }, false],
  ["deleted", { ...root, deletedAt: now }, false],
  ["unsettled", { ...root, settledOverride: "active", settledAt: null }, false],
] satisfies ReadonlyArray<readonly [string, OrchestrationV2AppThread, boolean]>)(
  "checks export eligibility for a %s thread",
  (_name, thread, expected) => {
    assert.equal(SettledThreadExport.isTopLevelSettled(thread), expected);
  },
);

it.effect("warns once for a missing exporter and continues after runner failures", () =>
  Effect.gen(function* () {
    const config = yield* ServerConfig;
    const path = yield* Path.Path;
    const fs = yield* FileSystem.FileSystem;
    const projections = yield* ProjectionStore.ProjectionStoreV2;
    const scriptPath = path.join(config.stateDir, "stub exporter.py");
    const threads = [
      settledThread("missing-first"),
      settledThread("missing-second"),
      settledThread("nonzero ; checkout"),
      settledThread("timeout", { worktreePath: "/worktree" }),
      settledThread("spawn-error"),
      settledThread("success"),
    ] as const;
    const created = threadCreatedEvent("event:root", root);
    yield* projections.apply(created);
    for (const thread of threads) {
      yield* projections.apply(threadCreatedEvent(`created:${thread.id}`, thread));
    }

    const calls: ProcessRunner.ProcessRunInput[] = [];
    const warnings: unknown[] = [];
    const done = yield* Deferred.make<void>();
    const result = {
      stdout: "",
      stderr: "",
      code: ExitCode(0),
      timedOut: false,
      stdoutTruncated: false,
      stderrTruncated: false,
      stdoutInvalidUtf8: false,
      stderrInvalidUtf8: false,
    };
    const runner = Layer.succeed(ProcessRunner.ProcessRunner, {
      run: Effect.fnUntraced(function* (input: ProcessRunner.ProcessRunInput) {
        calls.push(input);
        switch (calls.length) {
          case 1:
            return { ...result, code: ExitCode(1), stderr: `${"a".repeat(550)}export failed` };
          case 2:
            return { ...result, code: null, timedOut: true };
          case 3:
            return yield* new ProcessRunner.ProcessSpawnError({
              command: input.command,
              argumentCount: input.args.length,
              cause: new Error("python3 unavailable"),
            });
          default:
            return result;
        }
      }),
    });

    const service = yield* SettledThreadExport.make(scriptPath).pipe(Effect.provide(runner));

    yield* service
      .start(
        Stream.fromIterable([
          created,
          ...threads.map((thread) => ({
            id: EventId.make(`event:${thread.id}`),
            type: "thread.settled" as const,
            threadId: thread.id,
            occurredAt: now,
            payload: thread,
          })),
        ]).pipe(
          Stream.tap((event) =>
            event.threadId === threads[2].id ? fs.writeFileString(scriptPath, "") : Effect.void,
          ),
          Stream.orDie,
          Stream.ensuring(Deferred.succeed(done, undefined)),
        ),
      )
      .pipe(
        Effect.provide(
          Logger.layer([
            Logger.make(({ logLevel, message }) => {
              if (logLevel === "Warn") warnings.push(message);
            }),
          ]),
        ),
      );

    yield* Deferred.await(done);
    assert.deepStrictEqual(
      calls,
      threads.slice(2).map((thread) => ({
        command: "python3",
        args: ["-E", scriptPath, "--thread", thread.id, "--source", config.dbPath],
        timeout: "2 minutes",
        timeoutBehavior: "timedOutResult",
      })),
    );
    assert.lengthOf(warnings, 4);
    assert.includeDeepMembers(warnings, [
      ["Settled thread exporter script is missing", { threadId: threads[0].id }],
      [
        "Settled thread export failed",
        {
          threadId: threads[2].id,
          code: 1,
          stderr: `${"a".repeat(487)}export failed`,
          timedOut: false,
        },
      ],
      [
        "Settled thread export failed",
        { threadId: threads[3].id, code: null, stderr: "", timedOut: true },
      ],
    ]);
  }).pipe(
    Effect.provide(
      Layer.merge(
        ServerConfig.layerTest("/work", { prefix: "settled-export-test-" }).pipe(
          Layer.provideMerge(NodeServices.layer),
        ),
        ProjectionStore.layer.pipe(
          Layer.provide(Layer.merge(NodeCrypto.layerDigest, Sqlite.layerMemory)),
        ),
      ),
    ),
  ),
);
