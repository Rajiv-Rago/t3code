import { useAtomValue } from "@effect/atom-react";
import type { EnvironmentId, ProviderInstanceId } from "@t3tools/contracts";
import type { PinnedUsagePlacement } from "@t3tools/contracts/settings";
import { msg, useGT, useMessages } from "gt-react";
import { GripVerticalIcon } from "lucide-react";
import { useRef, useState } from "react";
import { createPortal } from "react-dom";

import { environmentCatalog } from "../../connection/catalog";
import { persistClientSettingsUpdate, useClientSettings } from "../../hooks/useSettings";
import { useOwnerWindow } from "../../lib/ownerWindow";
import { cn } from "../../lib/utils";
import { Button } from "../ui/button";
import {
  Menu,
  MenuGroup,
  MenuGroupLabel,
  MenuPopup,
  MenuRadioGroup,
  MenuRadioItem,
  MenuRadioItemIndicator,
  MenuTrigger,
} from "../ui/menu";
import { ScrollArea } from "../ui/scroll-area";
import { SidebarGroup } from "../ui/sidebar";
import { toastManager } from "../ui/toast";
import { ComposerBanner } from "./ComposerBanner";
import { startPinnedUsageDrag, usePinnedUsageDrag } from "./pinnedUsageDrag";
import { PinnedProviderUsageLimits } from "./ProviderUsageLimitRows";

const PLACEMENTS: ReadonlyArray<{ id: PinnedUsagePlacement; label: string }> = [
  { id: "card", label: msg("Thread details") },
  { id: "sidebar", label: msg("Sidebar") },
  { id: "composer", label: msg("Above the composer") },
];

interface CurrentProvider {
  readonly environmentId: EnvironmentId;
  readonly instanceId: ProviderInstanceId | null;
  readonly model: string | null;
}

function useMovePinnedUsage() {
  const m = useMessages();
  return (placement: PinnedUsagePlacement) =>
    persistClientSettingsUpdate((settings) => ({
      ...settings,
      pinnedUsagePlacement: placement,
    })).catch(() => {
      toastManager.add({ type: "error", title: m(msg("Setting not saved")) });
    });
}

/** The "Move to" choices, shared by the pinned group and the composer's usage popover. */
export function PinnedUsagePlacementMenuItems({
  onMove,
}: {
  readonly onMove?: (placement: PinnedUsagePlacement, moved: Promise<unknown>) => void;
}) {
  const gt = useGT();
  const m = useMessages();
  const placement = useClientSettings((settings) => settings.pinnedUsagePlacement);
  const move = useMovePinnedUsage();
  return (
    <MenuGroup>
      <MenuGroupLabel>{gt`Move pinned limits to`}</MenuGroupLabel>
      <MenuRadioGroup
        value={placement}
        onValueChange={(next: PinnedUsagePlacement) => {
          const moved = move(next);
          onMove?.(next, moved);
        }}
      >
        {PLACEMENTS.map(({ id, label }) => (
          <MenuRadioItem key={id} value={id} closeOnClick>
            <span className="flex items-center gap-3">
              <span className="flex-1">{m(label)}</span>
              <span className="flex size-3.5 shrink-0">
                <MenuRadioItemIndicator />
              </span>
            </span>
          </MenuRadioItem>
        ))}
      </MenuRadioGroup>
    </MenuGroup>
  );
}

/** The old place's button is gone after a move, so focus follows the group when its new place shows. */
function focusMovedGroup(ownerDocument: Document, placement: PinnedUsagePlacement) {
  const view = ownerDocument.defaultView;
  // One frame commits the move, the next lets the closing menu finish returning focus.
  view?.requestAnimationFrame(() =>
    view.requestAnimationFrame(() => {
      const handle = ownerDocument.querySelector<HTMLElement>(
        `[data-pinned-usage-group="${placement}"] [data-pinned-usage-move]`,
      );
      if (handle?.checkVisibility({ visibilityProperty: true })) {
        handle.focus({ preventScroll: true });
      }
    }),
  );
}

function PinnedUsageMoveButton({ placement }: { readonly placement: PinnedUsagePlacement }) {
  const gt = useGT();
  const button = useRef<HTMLButtonElement>(null);
  const ownerDocument = useOwnerWindow().document;
  const [open, setOpen] = useState(false);
  const label = gt`Move pinned limits`;
  const move = useMovePinnedUsage();
  const dragging = usePinnedUsageDrag(({ drag }) => drag?.from === placement);
  const follow = (next: PinnedUsagePlacement, moved: Promise<unknown>) => {
    void moved.then(() => focusMovedGroup(ownerDocument, next));
  };
  return (
    <>
      <Menu
        open={open}
        onOpenChange={(next, details) => {
          // A press may become a drag, so the pointer opens the menu on click instead.
          if (next && details.event.type === "mousedown") details.cancel();
          else setOpen(next);
        }}
      >
        <MenuTrigger
          ref={button}
          aria-label={label}
          title={label}
          data-pinned-usage-move
          onPointerDown={(event) =>
            startPinnedUsageDrag(event, placement, (next) => follow(next, move(next)))
          }
          onClick={() => setOpen(true)}
          render={
            <Button
              size="icon-xs"
              variant="ghost"
              className={cn("touch-none", dragging ? "cursor-grabbing" : "cursor-grab")}
            />
          }
        >
          <GripVerticalIcon className="text-muted-foreground" />
        </MenuTrigger>
        <MenuPopup align="end">
          <PinnedUsagePlacementMenuItems onMove={follow} />
        </MenuPopup>
      </Menu>
      {dragging
        ? createPortal(
            <div
              ref={(ghost) => usePinnedUsageDrag.getState().drag?.follow(ghost)}
              aria-hidden
              style={{ left: 0, top: 0 }}
              className="pointer-events-none fixed z-[140] flex items-center gap-1 rounded-md border border-border/65 bg-popover px-2 py-1 text-xs whitespace-nowrap shadow-md"
            >
              <GripVerticalIcon className="size-3 text-muted-foreground" />
              {gt`Pinned limits`}
            </div>,
            ownerDocument.body,
          )
        : null}
    </>
  );
}

/** The pinned providers, drawn only by the place the user chose for them. */
export function PinnedUsageLimits({
  placement,
  environmentId,
  instanceId,
  model,
}: { readonly placement: PinnedUsagePlacement } & Partial<CurrentProvider>) {
  const gt = useGT();
  const pins = useClientSettings((settings) => settings.pinnedUsageProviders);
  const active = useClientSettings((settings) => settings.pinnedUsagePlacement === placement);
  const dragging = usePinnedUsageDrag(({ drag }) => drag?.from === placement);
  const severalEnvironments = useAtomValue(
    environmentCatalog.catalogValueAtom,
    (catalog) => catalog.entries.size > 1,
  );
  if (!active || pins.length === 0) return null;

  const title = gt`Pinned limits`;
  const rows = pins.map((pin) => (
    <PinnedProviderUsageLimits
      key={JSON.stringify([pin.environmentId, pin.instanceId])}
      pin={pin}
      // Without a thread there is no "this machine", so every row names its own.
      showEnvironment={
        environmentId === undefined ? severalEnvironments : pin.environmentId !== environmentId
      }
      model={
        pin.environmentId === environmentId && pin.instanceId === instanceId
          ? (model ?? null)
          : null
      }
    />
  ));

  if (placement === "composer") {
    return (
      <ComposerBanner.Attachment>
        <ComposerBanner.Root role="group" aria-label={title} data-pinned-usage-group={placement}>
          <ComposerBanner.Scroll className="max-h-[min(12rem,25dvh)]">
            <div className={cn("flex items-start gap-1", dragging && "opacity-50")}>
              {/* An open row beside closed ones would leave a hole, so opening one stacks them. */}
              <div className="grid min-w-0 flex-1 grid-cols-[repeat(auto-fit,minmax(min(100%,13rem),1fr))] gap-x-2 has-[[aria-expanded=true]]:grid-cols-1">
                {rows}
              </div>
              <PinnedUsageMoveButton placement={placement} />
            </div>
          </ComposerBanner.Scroll>
        </ComposerBanner.Root>
      </ComposerBanner.Attachment>
    );
  }

  const group = (
    <div
      role="group"
      aria-label={title}
      data-pinned-usage-group={placement}
      className={cn("flex min-w-0 flex-col gap-1", dragging && "opacity-50")}
    >
      <div className="flex shrink-0 items-center gap-1 ps-2">
        <span className="min-w-0 flex-1 truncate text-2xs font-medium text-muted-foreground select-none">
          {title}
        </span>
        <PinnedUsageMoveButton placement={placement} />
      </div>
      {placement === "sidebar" ? (
        <ScrollArea radius="none" scrollFade className="h-auto max-h-[min(13rem,28dvh)]">
          <div className="flex min-w-0 flex-col gap-1">{rows}</div>
        </ScrollArea>
      ) : (
        <div className="flex min-w-0 flex-col gap-1">{rows}</div>
      )}
    </div>
  );
  // Outside the thread list's scroller, so a long list neither hides it nor counts its height.
  return placement === "sidebar" ? (
    <div className="shrink-0 border-t border-border/65">
      <SidebarGroup>{group}</SidebarGroup>
    </div>
  ) : (
    group
  );
}
