import { shortcutLabelForCommand } from "./keybindings";
import { describe, expect, it } from "vite-plus/test";

import {
  colabReviewAction,
  colabReviewState,
  commandForProjectScript,
  nextProjectScriptId,
  releaseClaimedRoles,
  setColabReview,
} from "./projectScripts";

describe("projectScripts helpers", () => {
  it.each(["install-javascript-dependencies"])(
    "omits the shortcut for legacy script ID %j without crashing script menus",
    (id) => {
      const commands = ["lint", id, "test"].map(commandForProjectScript);
      expect(commands).toEqual(["script.lint.run", null, "script.test.run"]);
      expect(commands.map((command) => shortcutLabelForCommand([], command))).toEqual([
        null,
        null,
        null,
      ]);
    },
  );

  it("slugifies and dedupes project script ids", () => {
    expect(nextProjectScriptId("Run Tests", [])).toBe("run-tests");
    expect(nextProjectScriptId("Run Tests", ["run-tests"])).toBe("run-tests-2");
    expect(nextProjectScriptId("!!!", [])).toBe("script");
  });

  it("moves the setup and settle roles to the script that claims them", () => {
    const input = {
      name: "Next",
      command: "true",
      icon: "play",
      waitForSetup: false,
      previewUrl: null,
      autoOpenPreview: false,
    } as const;
    const holder = {
      id: "holder",
      name: "Holder",
      command: "true",
      icon: "play" as const,
      runOnWorktreeCreate: true,
      runOnSettle: true,
    };

    expect(
      releaseClaimedRoles(holder, { ...input, runOnWorktreeCreate: false, runOnSettle: true }),
    ).toMatchObject({ runOnWorktreeCreate: true, runOnSettle: false });
    expect(
      releaseClaimedRoles(holder, { ...input, runOnWorktreeCreate: true, runOnSettle: false }),
    ).toMatchObject({ runOnWorktreeCreate: false, runOnSettle: true });
    expect(
      releaseClaimedRoles(holder, { ...input, runOnWorktreeCreate: false, runOnSettle: false }),
    ).toBe(holder);
  });

  it("toggles colab review while preserving other actions and flagging conflicts", () => {
    const otherSettle = { ...colabReviewAction, id: "cleanup", command: "cleanup" };
    expect(colabReviewState([otherSettle])).toEqual({ enabled: false, conflict: true });
    expect(setColabReview([otherSettle], true)).toEqual([otherSettle]);

    const duplicateCommand = {
      ...colabReviewAction,
      id: "custom-review",
      runOnSettle: false,
    };
    expect(colabReviewState([duplicateCommand])).toEqual({ enabled: false, conflict: true });
    expect(setColabReview([duplicateCommand], true)).toEqual([duplicateCommand]);

    const regular = { ...otherSettle, runOnSettle: false };
    const enabled = setColabReview([regular], true);
    expect(enabled).toEqual([regular, colabReviewAction]);
    expect(colabReviewState(enabled)).toEqual({ enabled: true, conflict: false });
    expect(setColabReview(enabled, true)).toEqual(enabled);
    expect(setColabReview(enabled, false)).toEqual([regular]);
  });
});
