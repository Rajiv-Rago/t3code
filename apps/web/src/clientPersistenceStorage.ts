import { ClientSettingsSchema, type ClientSettings } from "@t3tools/contracts";
import * as Schema from "effect/Schema";

import { getLocalStorageItem, setLocalStorageItem } from "./hooks/useLocalStorage";

const CLIENT_SETTINGS_STORAGE_KEY = "t3code:client-settings:v1";
const USAGE_PINS_STORAGE_KEY = "t3code:usage-pins:v1";

const UsagePinsSchema = Schema.Struct({
  pinnedUsageProviders: ClientSettingsSchema.fields.pinnedUsageProviders,
  pinnedUsagePlacement: ClientSettingsSchema.fields.pinnedUsagePlacement,
});

function hasWindow(): boolean {
  return typeof window !== "undefined";
}

export function readBrowserClientSettings(): ClientSettings | null {
  if (!hasWindow()) {
    return null;
  }

  return getLocalStorageItem(CLIENT_SETTINGS_STORAGE_KEY, ClientSettingsSchema);
}

export function writeBrowserClientSettings(settings: ClientSettings): void {
  if (!hasWindow()) {
    return;
  }

  setLocalStorageItem(CLIENT_SETTINGS_STORAGE_KEY, settings, ClientSettingsSchema);
}

/**
 * The official desktop app drops settings its own schema lacks, so as its custom
 * frontend this build keeps a copy of the pins and restores them when they are missing.
 */
export function restoreUsagePins(settings: ClientSettings | null): ClientSettings | null {
  if (!settings || "pinnedUsageProviders" in settings) return settings;
  try {
    const pins = getLocalStorageItem(USAGE_PINS_STORAGE_KEY, UsagePinsSchema);
    return pins ? { ...(settings as ClientSettings), ...pins } : settings;
  } catch {
    // An unreadable copy must not block every other setting from loading.
    return settings;
  }
}

export function backUpUsagePins(settings: ClientSettings): void {
  setLocalStorageItem(USAGE_PINS_STORAGE_KEY, settings, UsagePinsSchema);
}

/** Storage events fire only for other tabs' writes; a null key means storage was cleared. */
export function subscribeBrowserClientSettingsWrites(onChange: () => void): () => void {
  if (!hasWindow()) {
    return () => undefined;
  }
  const handleStorage = (event: StorageEvent) => {
    if (event.key === CLIENT_SETTINGS_STORAGE_KEY || event.key === null) {
      onChange();
    }
  };
  const target = window;
  target.addEventListener("storage", handleStorage);
  return () => target.removeEventListener("storage", handleStorage);
}
