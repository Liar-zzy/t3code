import { scopedThreadKey } from "@t3tools/client-runtime/environment";
import type { EnvironmentId, ThreadId } from "@t3tools/contracts/baseSchemas";
import type { ScopedThreadRef } from "@t3tools/contracts/environment";
import { create } from "zustand";

export const MUTED_NOTIFICATIONS_STORAGE_KEY = "t3code:muted-notifications:v1";

interface PersistedMutedNotifications {
  mutedThreadKeys?: Record<string, boolean> | string[];
}

interface MutedNotificationsStore {
  mutedThreadKeys: Record<string, true>;
  setThreadKeysMuted: (keys: readonly string[], muted: boolean) => void;
  toggleThreadKeyMuted: (key: string) => boolean;
  syncFromStorage: () => void;
}

function sanitizeMutedThreadKeys(value: unknown): Record<string, true> {
  if (Array.isArray(value)) {
    const next: Record<string, true> = {};
    for (const entry of value) {
      if (typeof entry === "string" && entry.length > 0) next[entry] = true;
    }
    return next;
  }
  if (!value || typeof value !== "object") return {};
  const next: Record<string, true> = {};
  for (const [key, enabled] of Object.entries(value)) {
    if (key.length > 0 && enabled === true) next[key] = true;
  }
  return next;
}

function readPersistedMutedThreadKeys(): Record<string, true> {
  if (typeof window === "undefined") return {};
  try {
    const raw = window.localStorage.getItem(MUTED_NOTIFICATIONS_STORAGE_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw) as PersistedMutedNotifications;
    return sanitizeMutedThreadKeys(parsed.mutedThreadKeys);
  } catch {
    return {};
  }
}

function writePersistedMutedThreadKeys(mutedThreadKeys: Readonly<Record<string, true>>): void {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(
      MUTED_NOTIFICATIONS_STORAGE_KEY,
      JSON.stringify({ mutedThreadKeys } satisfies PersistedMutedNotifications),
    );
  } catch {
    // Ignore storage quota or private-mode errors.
  }
}

function recordsEqual(
  left: Readonly<Record<string, true>>,
  right: Readonly<Record<string, true>>,
): boolean {
  const leftKeys = Object.keys(left);
  if (leftKeys.length !== Object.keys(right).length) return false;
  return leftKeys.every((key) => right[key] === true);
}

export const useMutedNotificationsStore = create<MutedNotificationsStore>((set, get) => ({
  mutedThreadKeys: readPersistedMutedThreadKeys(),
  setThreadKeysMuted: (keys, muted) => {
    const current = get().mutedThreadKeys;
    let changed = false;
    const next: Record<string, true> = { ...current };
    for (const key of keys) {
      if (key.length === 0) continue;
      if (muted) {
        if (next[key] !== true) {
          next[key] = true;
          changed = true;
        }
      } else if (next[key] === true) {
        delete next[key];
        changed = true;
      }
    }
    if (!changed) return;
    set({ mutedThreadKeys: next });
    writePersistedMutedThreadKeys(next);
  },
  toggleThreadKeyMuted: (key) => {
    const nextMuted = get().mutedThreadKeys[key] !== true;
    get().setThreadKeysMuted([key], nextMuted);
    return nextMuted;
  },
  syncFromStorage: () => {
    const next = readPersistedMutedThreadKeys();
    if (!recordsEqual(get().mutedThreadKeys, next)) {
      set({ mutedThreadKeys: next });
    }
  },
}));

export function isThreadNotificationsMuted(ref: ScopedThreadRef): boolean {
  return useMutedNotificationsStore.getState().mutedThreadKeys[scopedThreadKey(ref)] === true;
}

export function isThreadOrLineageNotificationsMuted(
  environmentId: EnvironmentId,
  thread: {
    readonly id: ThreadId;
    readonly lineage?: {
      readonly parentThreadId?: ThreadId | null | undefined;
      readonly rootThreadId?: ThreadId | null | undefined;
    };
  },
): boolean {
  const muted = useMutedNotificationsStore.getState().mutedThreadKeys;
  if (muted[scopedThreadKey({ environmentId, threadId: thread.id })] === true) return true;
  if (
    thread.lineage?.parentThreadId != null &&
    muted[scopedThreadKey({ environmentId, threadId: thread.lineage.parentThreadId })] === true
  ) {
    return true;
  }
  if (
    thread.lineage?.rootThreadId != null &&
    muted[scopedThreadKey({ environmentId, threadId: thread.lineage.rootThreadId })] === true
  ) {
    return true;
  }
  return false;
}

export function setThreadsNotificationsMuted(
  refs: readonly ScopedThreadRef[],
  muted: boolean,
): void {
  useMutedNotificationsStore.getState().setThreadKeysMuted(
    refs.map((ref) => scopedThreadKey(ref)),
    muted,
  );
}

if (typeof window !== "undefined" && typeof window.addEventListener === "function") {
  window.addEventListener("storage", (event) => {
    if (event.key === null || event.key === MUTED_NOTIFICATIONS_STORAGE_KEY) {
      useMutedNotificationsStore.getState().syncFromStorage();
    }
  });
}
