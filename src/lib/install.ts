import { useSyncExternalStore } from 'react';

interface InstallPromptEvent extends Event {
  prompt(): Promise<unknown>;
}

export type InstallWay = 'prompt' | 'ios' | 'mac-safari';

interface Device {
  userAgent: string;
  maxTouchPoints: number;
}

const DOCK_SAFARI = 17;

export function manualInstall({ userAgent, maxTouchPoints }: Device): InstallWay | null {
  if (!userAgent.includes('Safari/')) return null;
  const mac = userAgent.includes('Macintosh');
  if (/iPhone|iPad|iPod/.test(userAgent) || (mac && maxTouchPoints > 1)) return 'ios';
  const safari = Number(userAgent.match(/Version\/(\d+)[\d.]* Safari\//)?.[1] ?? 0);
  return mac && safari >= DOCK_SAFARI ? 'mac-safari' : null;
}

let offered: InstallPromptEvent | null = null;
let installed = false;
const listeners = new Set<() => void>();

function update(event: InstallPromptEvent | null) {
  offered = event;
  for (const listener of listeners) listener();
}

export function watchInstall() {
  installed =
    window.matchMedia('(display-mode: standalone)').matches ||
    (navigator as { standalone?: boolean }).standalone === true;
  window.addEventListener('beforeinstallprompt', (event) => {
    event.preventDefault();
    update(event as InstallPromptEvent);
  });
  window.addEventListener('appinstalled', () => {
    installed = true;
    update(null);
  });
}

export async function install() {
  const event = offered;
  update(null);
  await event?.prompt().catch(() => undefined);
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

function currentWay(): InstallWay | null {
  if (installed) return null;
  return offered ? 'prompt' : manualInstall(navigator);
}

export const useInstallWay = () => useSyncExternalStore(subscribe, currentWay, () => null);
