"use client";

import { useEffect, useState } from "react";

const basePath = process.env.NEXT_PUBLIC_BASE_PATH ?? "";
const VERSION_KEY = "shelter-sonara-app-version";
const CACHE_PREFIX = "shelter-sonara-";

export default function PwaManager() {
  const [availableVersion, setAvailableVersion] = useState<number | null>(null);
  const [updating, setUpdating] = useState(false);

  useEffect(() => {
    if (!("serviceWorker" in navigator)) return;
    const checkVersion = async () => {
      try {
        const response = await fetch(`${basePath}/version.json?check=${Date.now()}`, { cache: "no-store" });
        if (!response.ok) return;
        const payload = (await response.json()) as { version?: number };
        const serverVersion = Number(payload.version);
        if (!Number.isFinite(serverVersion) || serverVersion < 1) return;
        const storedVersion = Number(localStorage.getItem(VERSION_KEY) ?? "0");
        if (!storedVersion) localStorage.setItem(VERSION_KEY, String(serverVersion));
        else if (serverVersion > storedVersion) setAvailableVersion(serverVersion);
      } catch {
        // Offline: keep using the cached application.
      }
    };
    void navigator.serviceWorker.register(`${basePath}/sw.js`, { scope: `${basePath}/` }).catch(() => undefined);
    void checkVersion();
    const intervalId = window.setInterval(() => void checkVersion(), 5 * 60 * 1000);
    return () => window.clearInterval(intervalId);
  }, []);

  async function applyUpdate() {
    if (availableVersion === null || updating) return;
    setUpdating(true);
    try {
      const cacheNames = await caches.keys();
      await Promise.all(cacheNames.filter(name => name.startsWith(CACHE_PREFIX)).map(name => caches.delete(name)));
      localStorage.setItem(VERSION_KEY, String(availableVersion));
      const registration = await navigator.serviceWorker.getRegistration(`${basePath}/`);
      await registration?.update();
      window.location.reload();
    } catch {
      setUpdating(false);
    }
  }

  if (availableVersion === null) return null;
  return <aside className="pwa-update" role="status" aria-live="polite">
    <div className="pwa-update-copy"><strong>Доступно обновление</strong><span>Версия {availableVersion} уже готова.</span></div>
    <button type="button" onClick={applyUpdate} disabled={updating}>{updating ? "Обновляем…" : "Обновить"}</button>
  </aside>;
}
