import type { PinnedUsagePlacement } from "@t3tools/contracts/settings";
import type { PointerEvent as ReactPointerEvent } from "react";
import { create } from "zustand";

const DRAG_DISTANCE = 4;

interface PinnedUsageDrag {
  readonly from: PinnedUsagePlacement;
  readonly over: PinnedUsagePlacement | null;
  /** The window being dragged in; a thread pop-out shares this store but not its drop zones. */
  readonly document: Document;
  /** Takes the label that moves with the pointer. */
  readonly follow: (label: HTMLElement | null) => void;
}

export const usePinnedUsageDrag = create<{ readonly drag: PinnedUsageDrag | null }>(() => ({
  drag: null,
}));

/**
 * Drags the pinned group between places. They sit in separate React trees, two of them inside or
 * beside their own dnd-kit context, so this uses plain pointer events and finds the zone under the
 * pointer. The store changes only when that zone does, never per pointer move.
 */
export function startPinnedUsageDrag(
  event: ReactPointerEvent<HTMLElement>,
  from: PinnedUsagePlacement,
  onDrop: (placement: PinnedUsagePlacement) => void,
) {
  if (event.button !== 0 || !event.isPrimary) return;
  const handle = event.currentTarget;
  const { pointerId, clientX: startX, clientY: startY } = event;
  const { ownerDocument } = handle;
  const view = ownerDocument.defaultView;
  if (!view) return;
  const listeners = new AbortController();
  const options = { capture: true, signal: listeners.signal };
  let state: "pressed" | "dragging" | "cancelled" = "pressed";

  const zoneAt = (x: number, y: number) => {
    // Only the topmost element counts: a zone behind a popover cannot be seen.
    const zone = ownerDocument
      .elementFromPoint(x, y)
      ?.closest<HTMLElement>("[data-pinned-usage-drop]");
    return zone ? (zone.dataset.pinnedUsageDrop as PinnedUsagePlacement) : null;
  };
  let label: HTMLElement | null = null;
  let position = "";
  const moveLabel = (x: number, y: number) => {
    // Percentages are the label's own size, which keeps it inside the window.
    position = `min(${x + 12}px, calc(100vw - 100% - 8px)) min(${y + 12}px, calc(100vh - 100% - 8px))`;
    if (label) label.style.translate = position;
  };
  const follow = (next: HTMLElement | null) => {
    label = next;
    if (label) label.style.translate = position;
  };
  const cancel = () => {
    if (state === "dragging") usePinnedUsageDrag.setState({ drag: null });
    state = "cancelled";
  };
  const finish = () => {
    // The release of a drag, or of one cancelled with Escape, must not also click the handle.
    if (state !== "pressed") {
      const swallow = (click: Event) => {
        click.preventDefault();
        click.stopPropagation();
      };
      view.addEventListener("click", swallow, { capture: true, once: true });
      view.setTimeout(() => view.removeEventListener("click", swallow, { capture: true }));
    }
    listeners.abort();
  };

  view.addEventListener(
    "pointermove",
    (move) => {
      if (move.pointerId !== pointerId || state === "cancelled") return;
      if (state === "pressed") {
        if (!handle.isConnected) {
          listeners.abort();
          return;
        }
        if (Math.hypot(move.clientX - startX, move.clientY - startY) < DRAG_DISTANCE) return;
        state = "dragging";
        moveLabel(move.clientX, move.clientY);
        // Keeps the pointer's events here over embedded previews.
        handle.setPointerCapture(pointerId);
        usePinnedUsageDrag.setState({
          drag: { from, over: null, document: ownerDocument, follow },
        });
        return;
      }
      moveLabel(move.clientX, move.clientY);
      const over = zoneAt(move.clientX, move.clientY);
      const { drag } = usePinnedUsageDrag.getState();
      if (drag && drag.over !== over) usePinnedUsageDrag.setState({ drag: { ...drag, over } });
    },
    options,
  );
  view.addEventListener(
    "pointerup",
    (up) => {
      if (up.pointerId !== pointerId) return;
      const target = state === "dragging" ? zoneAt(up.clientX, up.clientY) : null;
      finish();
      if (state === "dragging") usePinnedUsageDrag.setState({ drag: null });
      if (target) onDrop(target);
    },
    options,
  );
  view.addEventListener(
    "pointercancel",
    (cancelled) => {
      if (cancelled.pointerId !== pointerId) return;
      cancel();
      listeners.abort();
    },
    options,
  );
  view.addEventListener(
    "blur",
    (blur) => {
      if (blur.target === view) cancel();
    },
    options,
  );
  view.addEventListener(
    "keydown",
    (key) => {
      if (key.key !== "Escape" || state !== "dragging") return;
      // The card's popover would close on the same key.
      key.preventDefault();
      key.stopImmediatePropagation();
      cancel();
    },
    options,
  );
}
