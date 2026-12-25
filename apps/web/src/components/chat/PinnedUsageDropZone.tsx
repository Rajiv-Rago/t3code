import type { PinnedUsagePlacement } from "@t3tools/contracts/settings";
import { T } from "gt-react";

import { useOwnerWindow } from "../../lib/ownerWindow";
import { cn } from "../../lib/utils";
import { usePinnedUsageDrag } from "./pinnedUsageDrag";

/** Overlays its positioned parent while pinned limits are dragged from another place. */
export function PinnedUsageDropZone({
  placement,
  className,
}: {
  readonly placement: PinnedUsagePlacement;
  readonly className: string;
}) {
  const ownerDocument = useOwnerWindow().document;
  const shown = usePinnedUsageDrag(
    ({ drag }) => drag !== null && drag.from !== placement && drag.document === ownerDocument,
  );
  const over = usePinnedUsageDrag(({ drag }) => drag?.over === placement);
  if (!shown) return null;
  return (
    <div
      aria-hidden
      data-pinned-usage-drop={placement}
      className={cn(
        "absolute z-30 flex items-center justify-center rounded-xl border border-dashed text-xs font-medium",
        over
          ? "border-primary bg-accent text-accent-foreground"
          : "border-muted-foreground/50 bg-popover/90 text-muted-foreground",
        className,
      )}
    >
      <T>Drop here</T>
    </div>
  );
}
