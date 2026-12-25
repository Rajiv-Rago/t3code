import { useAtomValue } from "@effect/atom-react";
import {
  isProviderAvailable,
  ProviderDriverKind,
  type ProviderInstanceId,
  type ServerProvider,
  type UsageLimitSourceSnapshots,
} from "@t3tools/contracts";
import type { ClientSettings } from "@t3tools/contracts/settings";
import { hubRoutes, instanceHubs } from "@t3tools/shared/usageLimits";
import { limitsNotice } from "@t3tools/shared/usageLimitsCopy";
import { msg, useGT, useMessages } from "gt-react";
import { ChevronDownIcon, GaugeIcon, PinIcon } from "lucide-react";
import * as Schema from "effect/Schema";
import { useState, type ComponentProps } from "react";
import { useLocalStorage } from "../../hooks/useLocalStorage";

import { useNowMinute } from "../../hooks/useNowMinute";
import { persistClientSettingsUpdate, useClientSettings } from "../../hooks/useSettings";
import { isElementOfAnyWindow } from "../../lib/ownerWindow";
import { cn } from "../../lib/utils";
import { useEnvironmentPresentation } from "../../state/presentation";
import { EMPTY_SERVER_PROVIDERS, serverEnvironment } from "../../state/server";
import { providerClients } from "../settings/providerDriverMeta";
import { redactEmailsInLabel } from "../settings/RedactedSensitiveText";
import { Button } from "../ui/button";
import { toastManager } from "../ui/toast";
import { Tooltip, TooltipPopup, TooltipTrigger } from "../ui/tooltip";
import { Collapsible, CollapsiblePanel, CollapsibleTrigger } from "../ui/collapsible";
import { UsageAccessDialog, type UsageAccessPrompt } from "../usage/UsageAccessDialog";
import { usageAccountLabel } from "./ComposerUsageLimits";
import { sameUsageProvider } from "./threadDetailsItems";
import { ProviderInstanceIcon } from "./ProviderInstanceIcon";
import { resolveThreadDetailsLimits, resolveThreadHttpQuotas } from "./ThreadDetailsUsage.logic";
import {
  LimitRow,
  limitReading,
  limitValueColor,
  UsageAccessButton,
  UsageUnavailableRow,
} from "./ThreadDetailsUsage";

type Pin = ClientSettings["pinnedUsageProviders"][number];
const EMPTY_SOURCES: UsageLimitSourceSnapshots = [];

export function canShowProviderLimits(
  provider: ServerProvider,
  sources: UsageLimitSourceSnapshots,
  model: string | null = null,
) {
  if (!provider.enabled || !provider.installed || !isProviderAvailable(provider)) return false;
  const own = provider.usageLimits;
  if (own?.needsUsageAccess || (own && limitsNotice(own) === null)) return true;
  const hubs = instanceHubs(provider, sources);
  const routes = hubRoutes(hubs, provider.driver, model);
  return (
    hubs.some((source) =>
      source.accounts.some(
        (account) => routes(account) && limitsNotice(account.usageLimits) === null,
      ),
    ) ||
    sources.some(
      (source) =>
        source.kind === "http" &&
        source.quotaAccounts?.some(
          (account) =>
            account.providerInstanceId === provider.instanceId && account.windows.length > 0,
        ),
    )
  );
}

export function ProviderUsageLimitList({
  environmentId,
  providers,
  sources,
  current,
  model,
  onSetup,
}: {
  readonly environmentId: Pin["environmentId"];
  readonly providers: readonly ServerProvider[];
  readonly sources: UsageLimitSourceSnapshots;
  readonly current: ProviderInstanceId;
  readonly model: string | null;
  readonly onSetup: (prompt: UsageAccessPrompt) => void;
}) {
  const pins = useClientSettings((settings) => settings.pinnedUsageProviders);
  const m = useMessages();
  const candidates = providers.filter((provider) =>
    canShowProviderLimits(provider, sources, provider.instanceId === current ? model : null),
  );
  if (candidates.length === 0) {
    return <p className="py-1 text-xs text-muted-foreground">{m(msg("No limits reported."))}</p>;
  }
  const first = candidates.find((provider) => provider.instanceId === current);
  const ordered = first
    ? [first, ...candidates.filter((provider) => provider !== first)]
    : candidates;
  return ordered.map((provider) => {
    const pin = { environmentId, instanceId: provider.instanceId };
    return (
      <ProviderUsageLimitRow
        key={provider.instanceId}
        pin={pin}
        provider={provider}
        providers={providers}
        sources={sources}
        model={provider === first ? model : null}
        pinned={pins.some((entry) => sameUsageProvider(entry, pin))}
        defaultOpen={provider === first}
        onSetup={onSetup}
      />
    );
  });
}

const SCROLL_FADE = 24;
const ROW_OPENING_MS = 400;

/** The sidebar and composer groups scroll in little space, so an opened row must bring its details. */
export function revealOpenedRow(trigger: EventTarget | null) {
  if (!isElementOfAnyWindow(trigger)) return;
  const row = trigger.closest('[data-slot="collapsible"]');
  const viewport = row?.closest('[data-slot="scroll-area-viewport"]');
  const view = row?.ownerDocument.defaultView;
  if (!row || !view || !viewport?.closest("[data-pinned-usage-group]")) return;
  // Follows the row while its panel animates open; there is only room to scroll as it grows.
  const observer = new view.ResizeObserver(() => {
    const rowBox = row.getBoundingClientRect();
    const box = viewport.getBoundingClientRect();
    const above = rowBox.top - box.top - SCROLL_FADE;
    const below = rowBox.bottom - box.bottom + SCROLL_FADE;
    viewport.scrollTop += Math.min(above, Math.max(0, below));
  });
  observer.observe(row);
  view.setTimeout(() => observer.disconnect(), ROW_OPENING_MS);
}

export function PinnedProviderUsageLimits({
  pin,
  showEnvironment,
  model,
}: {
  readonly pin: Pin;
  readonly showEnvironment: boolean;
  readonly model: string | null;
}) {
  const providers = useAtomValue(serverEnvironment.providersValueAtom(pin.environmentId));
  const sources = useAtomValue(
    serverEnvironment.configValueAtom(pin.environmentId),
    (config) => config?.usageLimitSources ?? EMPTY_SOURCES,
  );
  const { presentation } = useEnvironmentPresentation(pin.environmentId);
  const provider = providers?.find((entry) => entry.instanceId === pin.instanceId);
  const [setup, setSetup] = useState<UsageAccessPrompt | null>(null);
  const [open, setOpen] = useLocalStorage(
    `t3code:thread-details:pinned-usage-open:${JSON.stringify([pin.environmentId, pin.instanceId])}`,
    false,
    Schema.Boolean,
  );
  return (
    <>
      <ProviderUsageLimitRow
        pin={pin}
        provider={provider}
        providers={providers ?? EMPTY_SERVER_PROVIDERS}
        sources={sources}
        model={model}
        pinned
        savedOpen={open}
        onOpenChange={(next, details) => {
          setOpen(next);
          if (next) revealOpenedRow(details.event.target);
        }}
        onSetup={setSetup}
        showUnavailable
        connected={presentation?.connection.phase === "connected"}
        environmentLabel={showEnvironment ? presentation?.entry.target.label : undefined}
      />
      {setup ? (
        <UsageAccessDialog
          prompts={[setup]}
          onOpenChange={(next) => {
            if (!next) setSetup(null);
          }}
        />
      ) : null}
    </>
  );
}

function ProviderUsageLimitRow({
  pin,
  provider,
  providers,
  sources,
  model,
  pinned,
  defaultOpen = false,
  savedOpen,
  onOpenChange,
  showUnavailable = false,
  connected = true,
  environmentLabel,
  onSetup,
}: {
  readonly pin: Pin;
  readonly provider: ServerProvider | undefined;
  readonly providers: readonly ServerProvider[];
  readonly sources: UsageLimitSourceSnapshots;
  readonly model: string | null;
  readonly pinned: boolean;
  readonly defaultOpen?: boolean;
  readonly savedOpen?: boolean;
  readonly onOpenChange?: ComponentProps<typeof Collapsible>["onOpenChange"];
  readonly showUnavailable?: boolean;
  readonly connected?: boolean;
  readonly environmentLabel?: string | undefined;
  readonly onSetup?: (prompt: UsageAccessPrompt) => void;
}) {
  const gt = useGT();
  const m = useMessages();
  const showUsed = useClientSettings((settings) => settings.usageLimitsShowUsed);
  const minute = useNowMinute();
  const now = Date.parse(`${minute}:00Z`);
  const [popupOpen, setPopupOpen] = useState(defaultOpen);
  const open = savedOpen ?? popupOpen;
  const available =
    connected && provider !== undefined && canShowProviderLimits(provider, sources, model);
  const resolved = available
    ? resolveThreadDetailsLimits(pin.instanceId, model, providers, sources, now)
    : null;
  const limits = resolved?.kind === "instance" ? resolved.limits : undefined;
  const windows =
    resolved?.kind === "pool"
      ? resolved.windows
      : limits && !limitsNotice(limits)
        ? limits.windows
        : [];
  const rows = [
    ...windows.map((window) => ({
      key: `${window.kind}:${window.id}`,
      reading: limitReading(window, now, showUsed),
      accountLabel: undefined,
    })),
    ...(available ? resolveThreadHttpQuotas(pin.instanceId, sources) : []).map(
      ({ key, window, accountLabel }) => ({
        key,
        reading: limitReading(window, now, showUsed),
        accountLabel: redactEmailsInLabel(accountLabel),
      }),
    ),
  ];
  const tightest = rows.reduce<(typeof rows)[number]["reading"] | null>(
    (best, { reading }) => (!best || reading.left < best.left ? reading : best),
    null,
  );
  const setup =
    limits?.needsUsageAccess && provider && onSetup
      ? () => onSetup({ ...pin, driver: provider.driver, environmentLabel: "" })
      : null;
  if (!tightest && !setup && !showUnavailable) return null;

  // An unnamed instance shows its driver: its id can spell out an email that redaction misses.
  const nameOf = (entry: ServerProvider) =>
    entry.displayName?.trim()
      ? redactEmailsInLabel(usageAccountLabel({ ...entry, label: entry.instanceId }))
      : (providerClients.get(entry.driver)?.label ?? String(entry.driver));
  const accountName = provider
    ? nameOf(provider)
    : // A provider's default instance id is its driver kind.
      (providerClients.get(ProviderDriverKind.make(pin.instanceId))?.label ?? gt`Provider`);
  // Same-named instances are numbered, since their ids cannot be shown.
  const sameName = provider
    ? providers
        .filter((entry) => nameOf(entry) === accountName)
        .map((entry) => entry.instanceId)
        .toSorted()
    : [];
  const [driverName, ...instanceName] = accountName.split(" · ");
  const name =
    sameName.length > 1
      ? [`${driverName} ${sameName.indexOf(pin.instanceId) + 1}`, ...instanceName].join(" · ")
      : accountName;
  const machine = environmentLabel ? redactEmailsInLabel(environmentLabel) : null;
  const label = machine ? `${name} · ${machine}` : name;
  const plan = provider?.auth.label ? redactEmailsInLabel(provider.auth.label) : undefined;
  const notice =
    showUnavailable && connected && provider?.usageLimits
      ? limitsNotice(provider.usageLimits, m)
      : null;
  const icon = provider ? (
    <ProviderInstanceIcon
      driverKind={provider.driver}
      displayName={name}
      accentColor={provider.accentColor}
      size="compact"
    />
  ) : (
    <GaugeIcon aria-hidden className="size-4 shrink-0" />
  );
  const pinLabel = pinned ? gt`Unpin ${{ provider: label }}` : gt`Pin ${{ provider: label }}`;
  return (
    <Collapsible open={open} onOpenChange={onOpenChange ?? setPopupOpen}>
      <div className={cn("flex min-w-0 gap-1", tightest ? "items-start" : "items-center")}>
        {tightest ? (
          <Tooltip>
            <TooltipTrigger
              render={
                <CollapsibleTrigger className="grid min-w-0 flex-1 grid-cols-[auto_minmax(0,1fr)_auto_auto] items-center gap-x-1.5 rounded-md px-2 py-1 text-start text-xs hover:bg-accent focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring" />
              }
            >
              {icon}
              <span className="truncate">{name}</span>
              <span
                className={cn("whitespace-nowrap tabular-nums", limitValueColor(tightest.tone))}
              >
                {showUsed
                  ? gt`${{ used: tightest.displayed }}% used`
                  : gt`${{ left: tightest.left }}% left`}
              </span>
              <ChevronDownIcon aria-hidden className={cn("size-3", !open && "-rotate-90")} />
              {machine ? (
                <span className="col-start-2 col-end-4 truncate text-2xs text-muted-foreground">
                  {machine}
                </span>
              ) : null}
              <span className="col-start-2 col-end-4 truncate text-2xs text-muted-foreground">
                {tightest.window.label}
              </span>
            </TooltipTrigger>
            <TooltipPopup>{label}</TooltipPopup>
          </Tooltip>
        ) : (
          <div className="flex min-w-0 flex-1 items-center gap-1.5 px-2 py-1 text-xs">
            {icon}
            {notice && !setup ? (
              <UsageUnavailableRow label={label} notice={redactEmailsInLabel(notice)} />
            ) : (
              <>
                <Tooltip>
                  <TooltipTrigger render={<span className="grid min-w-0 flex-1" tabIndex={0} />}>
                    <span className="truncate">{name}</span>
                    {machine ? (
                      <span className="truncate text-2xs text-muted-foreground">{machine}</span>
                    ) : null}
                  </TooltipTrigger>
                  <TooltipPopup>{label}</TooltipPopup>
                </Tooltip>
                {!setup ? <span className="text-muted-foreground">{gt`Unavailable`}</span> : null}
              </>
            )}
          </div>
        )}
        {setup ? <UsageAccessButton environmentId={pin.environmentId} onClick={setup} /> : null}
        <Button
          size="icon-xs"
          variant="ghost"
          aria-label={pinLabel}
          title={pinLabel}
          aria-pressed={pinned}
          data-usage-pin
          onClick={(event) => {
            const button = event.currentTarget;
            const list = button.closest("[data-pinned-usage-group]");
            const buttons =
              list && event.detail === 0
                ? Array.from(list.querySelectorAll<HTMLButtonElement>("[data-usage-pin]"))
                : [];
            const index = buttons.indexOf(button);
            if (index >= 0) (buttons[index + 1] ?? buttons[index - 1])?.focus();
            void persistClientSettingsUpdate((settings) => ({
              ...settings,
              pinnedUsageProviders: pinned
                ? settings.pinnedUsageProviders.filter((entry) => !sameUsageProvider(entry, pin))
                : settings.pinnedUsageProviders.some((entry) => sameUsageProvider(entry, pin))
                  ? settings.pinnedUsageProviders
                  : [...settings.pinnedUsageProviders, pin],
            })).catch(() =>
              toastManager.add({ type: "error", title: m(msg("Setting not saved")) }),
            );
          }}
        >
          <PinIcon className={pinned ? "fill-current text-foreground" : "text-muted-foreground"} />
        </Button>
      </div>
      {tightest ? (
        <CollapsiblePanel>
          <div className="flex flex-col gap-1 p-1">
            {plan ? (
              <span className="px-1 text-2xs wrap-anywhere text-muted-foreground">{plan}</span>
            ) : null}
            {rows.map(({ key, reading, accountLabel }) => (
              <LimitRow
                key={key}
                reading={reading}
                accountLabel={accountLabel}
                now={now}
                showUsed={showUsed}
                expanded
              />
            ))}
          </div>
        </CollapsiblePanel>
      ) : null}
    </Collapsible>
  );
}
