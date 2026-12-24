import { useEffect, useRef, useState, type ReactNode } from "react";
import { createSnapTabWidgetClient, type SnapTabInitContext } from "../sdk/snaptab-widget-sdk";

export type SnapTabClient = ReturnType<typeof createSnapTabWidgetClient>;

let singletonClient: SnapTabClient | null = null;

export function getSnapTabClient(): SnapTabClient {
  if (!singletonClient) {
    singletonClient = createSnapTabWidgetClient();
  }
  return singletonClient;
}

export function isSettingsMode(): boolean {
  return new URLSearchParams(window.location.search).get("mode") === "settings";
}

export function WidgetShell<TSettings extends Record<string, unknown>>({
  defaults,
  children
}: {
  defaults: TSettings;
  children: (props: {
    settings: TSettings;
    updateSettings: (patch: Partial<TSettings>) => void;
    mode: "widget" | "settings";
    client: SnapTabClient;
    ready: boolean;
    storageSnapshot: Record<string, unknown>;
  }) => ReactNode;
}) {
  const client = getSnapTabClient();
  const mode = isSettingsMode() ? "settings" : "widget";
  const [settings, setSettings] = useState<TSettings>(defaults);
  const [storageSnapshot, setStorageSnapshot] = useState<Record<string, unknown>>({});
  const [ready, setReady] = useState(false);
  const lastSettingsJsonRef = useRef<string | null>(null);

  useEffect(() => {
    document.body.classList.add(mode === "settings" ? "mode-settings" : "mode-widget");
    let mounted = true;

    void client.ready.then((ctx: SnapTabInitContext) => {
      if (!mounted) return;
      const merged = { ...defaults, ...(ctx.settings as Partial<TSettings>) };
      lastSettingsJsonRef.current = JSON.stringify(merged);
      setStorageSnapshot(ctx.storageSnapshot ?? {});
      setSettings(merged);
      setReady(true);
    });

    const unsub = client.onSettingsChange((next) => {
      const merged = { ...defaults, ...(next as Partial<TSettings>) };
      const nextJson = JSON.stringify(merged);
      if (nextJson === lastSettingsJsonRef.current) {
        return;
      }
      lastSettingsJsonRef.current = nextJson;
      setSettings(merged);
    });

    return () => {
      mounted = false;
      unsub();
    };
  }, [client, mode]);

  useEffect(() => {
    if (mode !== "settings") {
      return;
    }

    const report = () => {
      const height = Math.ceil(document.documentElement.scrollHeight);
      if (height > 20) {
        client.notifyHeight(height);
      }
    };

    report();
    const observer = new ResizeObserver(report);
    observer.observe(document.body);
    return () => observer.disconnect();
  }, [client, mode, settings]);

  function updateSettings(patch: Partial<TSettings>) {
    setSettings((current) => {
      const merged = { ...current, ...patch };
      lastSettingsJsonRef.current = JSON.stringify(merged);
      return merged;
    });
    client.updateSettings(patch as Record<string, unknown>);
  }

  return <>{children({ settings, updateSettings, mode, client, ready, storageSnapshot })}</>;
}
