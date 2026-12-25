import { useAtomValue } from "@effect/atom-react";
import type {
  EnvironmentId,
  ProviderInstanceId,
  UsageLimitSourceSnapshots,
} from "@t3tools/contracts";
import { Link } from "@tanstack/react-router";
import { GaugeIcon } from "lucide-react";
import { useRef, useState } from "react";
import type { ContextWindowSnapshot } from "@t3tools/client-runtime/state/context-window";
import { useGT, useMessages } from "gt-react";

import { useFormattingLocale } from "../../i18n/I18nProvider";
import { useClientSettings } from "../../hooks/useSettings";
import { formatContextWindowTokens } from "../../lib/contextWindow";
import { cn } from "../../lib/utils";
import { serverEnvironment, EMPTY_SERVER_PROVIDERS } from "../../state/server";
import { Button } from "../ui/button";
import { Menu, MenuPopup, MenuTrigger } from "../ui/menu";
import { Popover, PopoverPopup, PopoverTitle, PopoverTrigger } from "../ui/popover";
import { UsageAccessDialog, type UsageAccessPrompt } from "../usage/UsageAccessDialog";
import { PinnedUsagePlacementMenuItems } from "./PinnedUsageLimits";
import { canShowProviderLimits, ProviderUsageLimitList } from "./ProviderUsageLimitRows";
import { openUsageLimits, ThreadDetailsContext } from "./ThreadDetailsUsage";
import { Tooltip, TooltipPopup, TooltipTrigger } from "../ui/tooltip";
import { formatContextWindowCompactionMessage } from "./compaction.logic";

const RING_RADIUS = 5.5;
const RING_CIRCUMFERENCE = 2 * Math.PI * RING_RADIUS;

const EMPTY_SOURCES: UsageLimitSourceSnapshots = [];

export function ComposerContextUsage({
  environmentId,
  instanceId,
  model,
  usage,
}: {
  readonly environmentId: EnvironmentId;
  readonly instanceId: ProviderInstanceId;
  readonly model: string | null;
  readonly usage: ContextWindowSnapshot | null | undefined;
}) {
  const gt = useGT();
  const m = useMessages();
  const locale = useFormattingLocale();

  const [open, setOpen] = useState(false);
  const [tooltipOpen, setTooltipOpen] = useState(false);
  const trigger = useRef<HTMLButtonElement>(null);
  const popup = useRef<HTMLDivElement>(null);
  const [setup, setSetup] = useState<UsageAccessPrompt | null>(null);
  const hasPins = useClientSettings((settings) => settings.pinnedUsageProviders.length > 0);
  const hasProviders = useAtomValue(
    serverEnvironment.configValueAtom(environmentId),
    (config) =>
      !usage &&
      (config?.providers.some((provider) =>
        canShowProviderLimits(
          provider,
          config.usageLimitSources ?? EMPTY_SOURCES,
          provider.instanceId === instanceId ? model : null,
        ),
      ) ??
        false),
  );
  if (!usage && !hasProviders && !setup && !open) return null;

  const maxTokens = usage?.maxTokens != null && usage.maxTokens > 0 ? usage.maxTokens : null;
  const used =
    maxTokens !== null && usage && usage.usedPercentage !== null
      ? Math.round(Math.max(0, Math.min(100, usage.usedPercentage)))
      : null;
  const tone = used === null ? null : used >= 90 ? "error" : used >= 80 ? "warning" : null;
  const threshold = usage?.autoCompactThreshold ?? null;
  const { inputTokens = null, cachedInputTokens = null, outputTokens = null } = usage ?? {};
  const usedTokens = formatContextWindowTokens(usage?.usedTokens ?? 0, locale);
  const progress = used !== null ? Math.max(used > 0 ? 4 : 0, used) / 100 : null;
  const dashOffset = progress !== null ? RING_CIRCUMFERENCE * (1 - progress) : RING_CIRCUMFERENCE;
  const title = gt`Usage limits`;
  const contextLabel =
    used !== null ? gt`Context: ${{ used }}% used` : gt`Context: ${{ usedTokens }} tokens used`;

  return (
    <>
      <Popover
        open={open}
        onOpenChange={(next) => {
          setOpen(next);
          if (next) setTooltipOpen(false);
        }}
      >
        <Tooltip open={!open && !setup && tooltipOpen} onOpenChange={setTooltipOpen}>
          <PopoverTrigger
            render={
              <TooltipTrigger
                disabled={open || setup !== null}
                render={
                  <button
                    ref={trigger}
                    type="button"
                    data-composer-context-usage="true"
                    aria-label={usage ? `${title} · ${contextLabel}` : title}
                    className={cn(
                      "inline-flex h-7 shrink-0 cursor-pointer items-center gap-1.5 rounded-lg px-2 text-xs font-medium whitespace-nowrap tabular-nums outline-none hover:bg-black/[0.035] focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring data-popup-open:bg-black/[0.035] dark:hover:bg-white/[0.08] dark:data-popup-open:bg-white/[0.08]",
                      tone === "error"
                        ? "text-error-foreground"
                        : tone === "warning"
                          ? "text-warning-foreground"
                          : "text-muted-foreground",
                    )}
                  />
                }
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
            ) : (
              <GaugeIcon aria-hidden className="size-3.5" />
            )}
            {usage ? <span>{used !== null ? `${used}%` : usedTokens}</span> : null}
          </PopoverTrigger>
          {!open && !setup ? (
            <TooltipPopup side="top" sideOffset={8}>
              <div className="flex flex-col gap-0.5">
                <span className="text-foreground">{usage ? contextLabel : title}</span>
                {usage && maxTokens !== null ? (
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
          ) : null}
        </Tooltip>
        <PopoverPopup
          ref={popup}
          initialFocus={popup}
          side="top"
          align="end"
          width="lg"
          padding="compact"
          aria-label={title}
        >
          <div className="flex flex-col gap-2">
            {usage ? <ThreadDetailsContext usage={usage} expanded /> : null}
            <PopoverTitle>{title}</PopoverTitle>
            <div className="max-h-[min(45vh,22rem)] overflow-y-auto">
              <ComposerProviderLimits
                environmentId={environmentId}
                instanceId={instanceId}
                model={model}
                onSetup={(prompt) => {
                  setOpen(false);
                  setSetup(prompt);
                }}
              />
            </div>
            <div className="flex flex-wrap justify-between gap-1">
              <Button
                render={<Link to="/usage" onClick={openUsageLimits} />}
                size="xs"
                variant="ghost"
              >
                {gt`Open usage`}
              </Button>
              {hasPins ? (
                <Menu>
                  <MenuTrigger render={<Button size="xs" variant="ghost" />}>
                    {gt`Move pinned limits`}
                  </MenuTrigger>
                  <MenuPopup align="end" side="top">
                    <PinnedUsagePlacementMenuItems />
                  </MenuPopup>
                </Menu>
              ) : null}
            </div>
          </div>
        </PopoverPopup>
      </Popover>
      {setup ? (
        <UsageAccessDialog
          prompts={[setup]}
          finalFocus={trigger}
          onOpenChange={(next) => {
            if (!next) setSetup(null);
          }}
        />
      ) : null}
    </>
  );
}

function ComposerProviderLimits({
  environmentId,
  instanceId,
  model,
  onSetup,
}: {
  readonly environmentId: EnvironmentId;
  readonly instanceId: ProviderInstanceId;
  readonly model: string | null;
  readonly onSetup: (prompt: UsageAccessPrompt) => void;
}) {
  const providers =
    useAtomValue(serverEnvironment.providersValueAtom(environmentId)) ?? EMPTY_SERVER_PROVIDERS;
  const sources = useAtomValue(
    serverEnvironment.configValueAtom(environmentId),
    (config) => config?.usageLimitSources ?? EMPTY_SOURCES,
  );
  return (
    <ProviderUsageLimitList
      environmentId={environmentId}
      providers={providers}
      sources={sources}
      current={instanceId}
      model={model}
      onSetup={onSetup}
    />
  );
}
