import {
  DEFAULT_CLIENT_SETTINGS,
  EnvironmentId,
  ProviderInstanceId,
  type ClientSettings,
} from "@t3tools/contracts";
import { afterEach, describe, expect, it, vi } from "vite-plus/test";

function createLocalStorageStub(): Storage {
  const store = new Map<string, string>();
  return {
    getItem: (key) => store.get(key) ?? null,
    setItem: (key, value) => {
      store.set(key, value);
    },
    removeItem: (key) => {
      store.delete(key);
    },
    clear: () => {
      store.clear();
    },
    key: (index) => [...store.keys()][index] ?? null,
    get length() {
      return store.size;
    },
  };
}

function getTestWindow(): Window & typeof globalThis {
  const localStorage = createLocalStorageStub();
  const testWindow = {
    localStorage,
  } as Window & typeof globalThis;
  vi.stubGlobal("window", testWindow);
  vi.stubGlobal("localStorage", localStorage);
  return testWindow;
}

afterEach(() => {
  vi.resetModules();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe("clientPersistenceStorage", () => {
  it.each(['{"wordWrap":"invalid"}'])(
    "does not treat invalid saved settings as absent: %s",
    async (value) => {
      const testWindow = getTestWindow();
      testWindow.localStorage.setItem("t3code:client-settings:v1", value);
      const { readBrowserClientSettings } = await import("./clientPersistenceStorage");

      expect(() => readBrowserClientSettings()).toThrow(
        expect.objectContaining({
          _tag: "LocalStorageOperationError",
          operation: "decode",
          storageKey: "t3code:client-settings:v1",
        }),
      );
      expect(testWindow.localStorage.getItem("t3code:client-settings:v1")).toBe(value);
    },
  );

  it("keeps usage pins when the desktop app drops settings it does not know", async () => {
    const testWindow = getTestWindow();
    let saved: ClientSettings | null = null;
    testWindow.desktopBridge = {
      getClientSettings: async () => saved,
      setClientSettings: async (settings: ClientSettings) => {
        const { pinnedUsageProviders: _pins, pinnedUsagePlacement: _place, ...known } = settings;
        saved = known as ClientSettings;
      },
    } as unknown as NonNullable<Window["desktopBridge"]>;
    const { persistence } = (await import("./localApi")).createLocalApi();
    const settings: ClientSettings = {
      ...DEFAULT_CLIENT_SETTINGS,
      pinnedUsageProviders: [
        {
          environmentId: EnvironmentId.make("env-1"),
          instanceId: ProviderInstanceId.make("codex"),
        },
      ],
      pinnedUsagePlacement: "sidebar",
    };

    await persistence.setClientSettings(settings);
    expect(await persistence.getClientSettings()).toEqual(settings);

    testWindow.localStorage.setItem("t3code:usage-pins:v1", "not json");
    expect(await persistence.getClientSettings()).toEqual(saved);
  });
});
