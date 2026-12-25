import { useAtomValue } from "@effect/atom-react";
import type { EnvironmentId, ProviderInstanceId } from "@t3tools/contracts";
import type { PinnedUsagePlacement } from "@t3tools/contracts/settings";
import { msg, useGT, useMessages } from "gt-react";
import { GripVerticalIcon } from "lucide-react";
import { useRef, useState } from "react";

import { environmentCatalog } from "../../connection/catalog";
import { persistClientSettingsUpdate, useClientSettings } from "../../hooks/useSettings";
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
} from "../ui/menu";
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
  const [open, setOpen] = useState(false);
  const label = gt`Move pinned limits`;
  const move = useMovePinnedUsage();
  const dragging = usePinnedUsageDrag(({ drag }) => drag?.from === placement);
  const follow = (next: PinnedUsagePlacement, moved: Promise<unknown>) => {
    const ownerDocument = button.current?.ownerDocument;
    if (ownerDocument) void moved.then(() => focusMovedGroup(ownerDocument, next));
  };
  return (
    <>
      <Button
        ref={button}
        size="icon-xs"
        variant="ghost"
        aria-label={label}
        title={label}
        aria-haspopup="menu"
        aria-expanded={open}
        data-pinned-usage-move
        className={cn("touch-none", dragging ? "cursor-grabbing" : "cursor-grab")}
        onPointerDown={(event) =>
          startPinnedUsageDrag(event, placement, (next) => follow(next, move(next)))
        }
        onClick={() => setOpen(true)}
      >
        <GripVerticalIcon className="text-muted-foreground" />
      </Button>
      <Menu open={open} onOpenChange={setOpen}>
        <MenuPopup anchor={button} align="end" finalFocus={button}>
          <PinnedUsagePlacementMenuItems onMove={follow} />
        </MenuPopup>
      </Menu>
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
          <ComposerBanner.Scroll>
            <div className="flex items-start gap-1">
              <div className="grid min-w-0 flex-1 grid-cols-[repeat(auto-fill,minmax(min(100%,13rem),1fr))] gap-x-2">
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
      className="flex min-h-0 min-w-0 flex-col gap-1"
    >
      <div className="flex shrink-0 items-center gap-1 ps-2">
        <span className="min-w-0 flex-1 truncate text-2xs font-medium text-muted-foreground select-none">
          {title}
        </span>
        <PinnedUsageMoveButton placement={placement} />
      </div>
      <div
        className={cn(
          "flex min-w-0 flex-col gap-1",
          placement === "sidebar" && "min-h-0 overflow-y-auto overscroll-contain",
        )}
      >
        {rows}
      </div>
    </div>
  );
  // Outside the thread list's scroller, so a long list neither hides it nor counts its height.
  return placement === "sidebar" ? (
    <div className="flex max-h-[min(16rem,35dvh)] shrink-0 flex-col border-t border-border/65">
      <SidebarGroup className="min-h-0">{group}</SidebarGroup>
    </div>
  ) : (
    group
  );
}
