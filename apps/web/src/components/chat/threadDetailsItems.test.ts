import { EnvironmentId, ProviderInstanceId } from "@t3tools/contracts";
import { describe, expect, it } from "vite-plus/test";

import {
  moveThreadDetailsBlock,
  resolveThreadDetailsOrder,
  resolveCardUsagePins,
  resolveThreadDetailsUsageItem,
  resolveThreadDetailsVisibility,
  setThreadDetailsItem,
  THREAD_DETAILS_ITEMS,
} from "./threadDetailsItems";

describe("thread details items", () => {
  it.each([
    {
      legacy: true,
      items: { usage: false },
      usage: false,
      context: true,
      repositories: true,
    },
    {
      legacy: false,
      items: { usage: true, retired: false, gitActions: false },
      usage: true,
      context: false,
      repositories: false,
    },
  ])("resolves Usage and Context from overrides and the retired Labs flag: %o", (row) => {
    const visibility = resolveThreadDetailsVisibility({
      threadDetailsItems: row.items,
      threadDetailsUsageEnabled: row.legacy,
    });
    expect(visibility.usage).toBe(row.usage);
    expect(visibility.context).toBe(row.context);
    expect(visibility.servers).toBe(true);
    expect(visibility.gitActions).toBe(false);
    expect(visibility.branch).toBe(true);
    expect(visibility.changes).toBe(true);
    expect(visibility.repositories).toBe(row.repositories);
  });

  it("uses exact environment and instance identity when combining pins with current limits", () => {
    const current = {
      environmentId: EnvironmentId.make("local"),
      instanceId: ProviderInstanceId.make("codex"),
    };
    const remote = { ...current, environmentId: EnvironmentId.make("remote") };
    expect(resolveThreadDetailsUsageItem(false, [remote], current)).toEqual({
      visible: true,
      current: null,
    });
    expect(resolveThreadDetailsUsageItem(true, [remote], current)).toEqual({
      visible: true,
      current: current.instanceId,
    });
    expect(resolveThreadDetailsUsageItem(true, [remote, current], current)).toEqual({
      visible: true,
      current: null,
    });
    expect(resolveThreadDetailsUsageItem(false, [], current)).toEqual({
      visible: false,
      current: null,
    });
    expect(resolveThreadDetailsUsageItem(true, [], current)).toEqual({
      visible: true,
      current: current.instanceId,
    });

    // A pin shown in the sidebar must not hide the current provider from the card.
    const elsewhere = resolveCardUsagePins({
      pinnedUsagePlacement: "sidebar",
      pinnedUsageProviders: [current],
    });
    expect(resolveThreadDetailsUsageItem(true, elsewhere, current).current).toBe(
      current.instanceId,
    );
  });

  it.each([{}, { gitActions: false }, { gitActions: true, repositories: false }])(
    "keeps Repositories where it was when Git actions changes: %o",
    (items) => {
      const settings = { threadDetailsItems: items, threadDetailsUsageEnabled: false };
      const before = resolveThreadDetailsVisibility(settings);
      const gitActions = THREAD_DETAILS_ITEMS.find((item) => item.id === "gitActions")!;
      const after = resolveThreadDetailsVisibility({
        ...settings,
        threadDetailsItems: setThreadDetailsItem(settings, gitActions, !before.gitActions),
      });
      expect(after.gitActions).toBe(!before.gitActions);
      expect(after.repositories).toBe(before.repositories);
    },
  );

  it("orders blocks from the saved list, keeping unknown ids out and missing ones near their default neighbor", () => {
    expect(
      resolveThreadDetailsOrder({
        threadDetailsOrder: ["relationships", "retired", "environment", "branch", "relationships"],
      }),
    ).toEqual([
      "relationships",
      "tasks",
      "usage",
      "context",
      "machineLoad",
      "environment",
      "workspace",
      "openIn",
      "scripts",
      "branch",
      "git",
      "repositories",
      "servers",
      "automations",
    ]);
  });

  it("saves an order equal to the default as empty", () => {
    const order = resolveThreadDetailsOrder({ threadDetailsOrder: [] });
    const moved = moveThreadDetailsBlock(order, "usage", "environment");
    expect(moved[0]).toBe("usage");
    expect(
      moveThreadDetailsBlock(
        resolveThreadDetailsOrder({ threadDetailsOrder: moved }),
        "usage",
        "tasks",
      ),
    ).toEqual([]);
    expect(moveThreadDetailsBlock(order, "environment", "workspace").slice(0, 2)).toEqual([
      "workspace",
      "environment",
    ]);
  });
});
