import { EnvironmentId, ProviderInstanceId } from "@t3tools/contracts";
import { expect, it } from "vite-plus/test";

import { render } from "../../../test/render";
import { Collapsible, CollapsiblePanel, CollapsibleTrigger } from "../ui/collapsible";
import { getClientSettings, persistClientSettingsUpdate } from "../../hooks/useSettings";
import { PinnedUsageDropZone } from "./PinnedUsageDropZone";
import { PinnedUsageLimits } from "./PinnedUsageLimits";
import { revealOpenedRow } from "./ProviderUsageLimitRows";

it("drags the pinned group to another place, and Escape or a plain click leaves it", async () => {
  await persistClientSettingsUpdate((settings) => ({
    ...settings,
    pinnedUsagePlacement: "card",
    pinnedUsageProviders: [
      { environmentId: EnvironmentId.make("env"), instanceId: ProviderInstanceId.make("codex") },
    ],
  }));
  await using screen = await render(
    <>
      <PinnedUsageLimits placement="card" />
      <PinnedUsageLimits placement="sidebar" />
      <div style={{ position: "relative", height: 200 }}>
        <PinnedUsageDropZone placement="sidebar" className="inset-0" />
      </div>
    </>,
  );
  const handle = screen.getByRole("button", { name: "Move pinned limits" });
  const zone = () => document.querySelector<HTMLElement>("[data-pinned-usage-drop]");
  const point = (type: string, target: Element, x: number, y: number) =>
    target.dispatchEvent(
      new PointerEvent(type, {
        bubbles: true,
        cancelable: true,
        clientX: x,
        clientY: y,
        isPrimary: true,
        pointerId: 1,
      }),
    );
  // Synthetic pointers cannot be captured.
  handle.element().setPointerCapture = () => undefined;
  const lift = async () => {
    const box = handle.element().getBoundingClientRect();
    point("pointerdown", handle.element(), box.x + 2, box.y + 2);
    point("pointermove", handle.element(), box.x + 12, box.y + 12);
    await expect.poll(zone).not.toBeNull();
    const target = zone()!.getBoundingClientRect();
    return [target.x + target.width / 2, target.y + target.height / 2] as const;
  };
  const release = (x: number, y: number) => {
    point("pointerup", handle.element(), x, y);
    (handle.element() as HTMLElement).click();
  };

  const cancelled = await lift();
  window.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", cancelable: true }));
  await expect.poll(zone).toBeNull();
  release(...cancelled);
  expect(getClientSettings().pinnedUsagePlacement).toBe("card");
  expect(document.querySelector("[role=menu]")).toBeNull();

  const dropped = await lift();
  release(...dropped);
  await expect.poll(() => getClientSettings().pinnedUsagePlacement).toBe("sidebar");
  await expect
    .poll(() => document.activeElement?.closest("[data-pinned-usage-group]"))
    .not.toBeNull();
  expect(document.querySelector("[role=menu]")).toBeNull();

  await handle.click();
  await screen.getByRole("menuitemradio", { name: "Thread details" }).click();
  await expect.poll(() => getClientSettings().pinnedUsagePlacement).toBe("card");
  await expect
    .poll(() => document.activeElement?.hasAttribute("data-pinned-usage-move"))
    .toBe(true);
});

it("scrolls an opened row's details into view while they animate", async () => {
  await using screen = await render(
    <div data-pinned-usage-group="composer">
      <style>{`
        [data-slot="collapsible-panel"] {
          overflow: hidden;
          height: var(--collapsible-panel-height);
          transition: height 100ms;
        }
        [data-slot="collapsible-panel"][data-starting-style] { height: 0; }
      `}</style>
      <div data-slot="scroll-area-viewport" style={{ height: 130, overflow: "auto" }}>
        <div style={{ height: 110 }} />
        <Collapsible onOpenChange={(_open, details) => revealOpenedRow(details.event.target)}>
          <CollapsibleTrigger style={{ display: "block", height: 36 }}>Codex</CollapsibleTrigger>
          <CollapsiblePanel>
            <div style={{ height: 148 }} />
          </CollapsiblePanel>
        </Collapsible>
      </div>
    </div>,
  );
  await screen.getByRole("button", { name: "Codex" }).click();
  const visible = () => {
    const box = document.querySelector('[data-slot="scroll-area-viewport"]')!;
    const panel = document.querySelector('[data-slot="collapsible-panel"]')!;
    return box.getBoundingClientRect().bottom - panel.getBoundingClientRect().top;
  };
  // 130px of space, less the 24px fade and the 36px row.
  await expect.poll(visible).toBe(70);
});
