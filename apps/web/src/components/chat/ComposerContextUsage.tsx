import type { ContextWindowSnapshot } from "@t3tools/client-runtime/state/context-window";
import { useGT, useMessages } from "gt-react";

import { useFormattingLocale } from "../../i18n/I18nProvider";
import { formatContextWindowTokens } from "../../lib/contextWindow";
import { cn } from "../../lib/utils";
import { Tooltip, TooltipPopup, TooltipTrigger } from "../ui/tooltip";
import { formatContextWindowCompactionMessage } from "./compaction.logic";

const RING_RADIUS = 5.5;
const RING_CIRCUMFERENCE = 2 * Math.PI * RING_RADIUS;

export function ComposerContextUsage({
  usage,
}: {
  readonly usage: ContextWindowSnapshot | null | undefined;
}) {
  const gt = useGT();
  const m = useMessages();
  const locale = useFormattingLocale();

  if (!usage) return null;

  const maxTokens = usage.maxTokens != null && usage.maxTokens > 0 ? usage.maxTokens : null;
  const used =
    maxTokens !== null && usage.usedPercentage !== null
      ? Math.round(Math.max(0, Math.min(100, usage.usedPercentage)))
      : null;
  const tone = used === null ? null : used >= 90 ? "error" : used >= 80 ? "warning" : null;
  const threshold = usage.autoCompactThreshold ?? null;
  const { inputTokens = null, cachedInputTokens = null, outputTokens = null } = usage;
  const usedTokens = formatContextWindowTokens(usage.usedTokens, locale);
  const progress = used !== null ? Math.max(used > 0 ? 4 : 0, used) / 100 : null;
  const dashOffset = progress !== null ? RING_CIRCUMFERENCE * (1 - progress) : RING_CIRCUMFERENCE;
  const label = gt({ context: "context window row label" })`Context`;
  const ariaValue = used !== null ? gt`${{ used }}% used` : gt`${{ usedTokens }} tokens used`;

  return (
    <Tooltip>
      <TooltipTrigger
        render={
          <div
            tabIndex={0}
            data-composer-context-usage="true"
            aria-label={gt`${{ label }}: ${{ value: ariaValue }}`}
            className={cn(
              "inline-flex h-7 shrink-0 cursor-default items-center gap-1.5 rounded-lg px-2 text-xs font-medium whitespace-nowrap tabular-nums outline-none hover:bg-black/[0.035] focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring data-popup-open:bg-black/[0.035] dark:hover:bg-white/[0.08] dark:data-popup-open:bg-white/[0.08]",
              tone === "error"
                ? "text-error-foreground"
                : tone === "warning"
                  ? "text-warning-foreground"
                  : "text-muted-foreground",
            )}
          />
        }
      >
        {used !== null ? (
          <svg aria-hidden="true" viewBox="0 0 14 14" className="size-3.5 shrink-0 -rotate-90">
            <circle
              cx="7"
              cy="7"
              r={RING_RADIUS}
              fill="none"
              strokeWidth="1.75"
              className="stroke-muted-foreground/30 dark:stroke-muted-foreground/20"
            />
            {used > 0 ? (
              <circle
                cx="7"
                cy="7"
                r={RING_RADIUS}
                fill="none"
                strokeWidth="1.75"
                strokeLinecap="round"
                strokeDasharray={RING_CIRCUMFERENCE}
                strokeDashoffset={dashOffset}
                className={cn(
                  tone === "error"
                    ? "stroke-error"
                    : tone === "warning"
                      ? "stroke-warning"
                      : "stroke-current",
                )}
              />
            ) : null}
          </svg>
        ) : null}
        <span>{used !== null ? `${used}%` : usedTokens}</span>
      </TooltipTrigger>
      <TooltipPopup side="top" sideOffset={8}>
        <div className="flex flex-col gap-0.5">
          <span className="text-foreground">
            {used !== null
              ? gt`Context: ${{ used }}% used`
              : gt`Context: ${{ usedTokens }} tokens used`}
          </span>
          {maxTokens !== null ? (
            <span className="text-muted-foreground">
              {gt`${{ used: usage.usedTokens.toLocaleString(locale) }} of ${{ max: maxTokens.toLocaleString(locale) }} tokens`}
            </span>
          ) : null}
          {inputTokens !== null ? (
            <span className="text-muted-foreground">
              {cachedInputTokens !== null && cachedInputTokens > 0
                ? gt`Input: ${{ tokens: inputTokens.toLocaleString(locale) }}, ${{ cached: cachedInputTokens.toLocaleString(locale) }} cached`
                : gt`Input: ${{ tokens: inputTokens.toLocaleString(locale) }}`}
            </span>
          ) : null}
          {outputTokens !== null ? (
            <span className="text-muted-foreground">
              {gt`Output: ${{ tokens: outputTokens.toLocaleString(locale) }}`}
            </span>
          ) : null}
          {threshold !== null && threshold > 0 ? (
            <span className="text-muted-foreground">
              {formatContextWindowCompactionMessage(threshold, m, locale)}
            </span>
          ) : null}
        </div>
      </TooltipPopup>
    </Tooltip>
  );
}
