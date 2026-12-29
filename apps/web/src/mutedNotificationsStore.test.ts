import { parseThreadKey, threadKey } from "@t3tools/client-runtime/state/entities";
import { EnvironmentId, ThreadId } from "@t3tools/contracts/baseSchemas";
import { beforeEach, describe, expect, it } from "vite-plus/test";

import {
  buildSidebarThreadMenuItems,
  buildThreadActionMenuItems,
  type ThreadActionMenuState,
} from "./components/threadActionMenu.logic";
import {
  isThreadNotificationsMuted,
  MUTED_NOTIFICATIONS_STORAGE_KEY,
  setThreadsNotificationsMuted,
  useMutedNotificationsStore,
} from "./mutedNotificationsStore";

function makeMemoryStorage(): Storage {
  const data = new Map<string, string>();
  return {
    get length() {
      return data.size;
    },
    clear() {
      data.clear();
    },
    getItem(key: string) {
      return data.get(key) ?? null;
    },
    key(index: number) {
      return [...data.keys()][index] ?? null;
    },
    removeItem(key: string) {
      data.delete(key);
    },
    setItem(key: string, value: string) {
      data.set(key, value);
    },
  };
}

describe("mutedNotificationsStore", () => {
  const threadA = {
    environmentId: EnvironmentId.make("env-a"),
    threadId: ThreadId.make("thread-1"),
  };
  const threadB = {
    environmentId: EnvironmentId.make("env-b"),
    threadId: ThreadId.make("thread-1"),
  };

  beforeEach(() => {
    const localStorage = makeMemoryStorage();
    Object.defineProperty(globalThis, "window", {
      value: { localStorage },
      configurable: true,
      writable: true,
    });
    useMutedNotificationsStore.setState({ mutedThreadKeys: {} });
  });

  it("defaults every thread to unmuted and scopes muting per environment", () => {
    expect(isThreadNotificationsMuted(threadA)).toBe(false);
    expect(isThreadNotificationsMuted(threadB)).toBe(false);

    setThreadsNotificationsMuted([threadA], true);
    expect(isThreadNotificationsMuted(threadA)).toBe(true);
    expect(isThreadNotificationsMuted(parseThreadKey(threadKey(threadA)))).toBe(true);
    expect(isThreadNotificationsMuted(threadB)).toBe(false);

    setThreadsNotificationsMuted([threadA], false);
    expect(isThreadNotificationsMuted(threadA)).toBe(false);
  });

  it("persists to dedicated localStorage and syncs changes back from storage", () => {
    setThreadsNotificationsMuted([threadA, threadB], true);
    const persisted = window.localStorage.getItem(MUTED_NOTIFICATIONS_STORAGE_KEY);
    expect(persisted).toBeTruthy();

    useMutedNotificationsStore.setState({ mutedThreadKeys: {} });
    expect(isThreadNotificationsMuted(threadA)).toBe(false);

    useMutedNotificationsStore.getState().syncFromStorage();
    expect(isThreadNotificationsMuted(threadA)).toBe(true);
    expect(isThreadNotificationsMuted(threadB)).toBe(true);
  });

  it("exposes mute/unmute menu actions in both menus even on read-only connections", () => {
    const baseState: ThreadActionMenuState = {
      canOperate: false,
      branch: null,
      isPinned: false,
      isSettled: false,
      autoSettleEnabled: true,
      isSnoozed: false,
      canSnoozeNow: true,
      isRegeneratingTitle: false,
      isRunning: false,
      hasCompletedRun: true,
      supports: {
        settlement: true,
        autoSettleOptOut: true,
        snooze: true,
        pinning: true,
        titleRegeneration: true,
      },
      snoozePresets: [],
    };

    const unmutedHeader = buildThreadActionMenuItems({ ...baseState, isNotificationsMuted: false });
    const muteHeaderItem = unmutedHeader.find((item) => item.id === "mute-notifications");
    expect(muteHeaderItem).toBeDefined();
    expect(muteHeaderItem?.disabled).not.toBe(true);

    const mutedHeader = buildThreadActionMenuItems({ ...baseState, isNotificationsMuted: true });
    const unmuteHeaderItem = mutedHeader.find((item) => item.id === "unmute-notifications");
    expect(unmuteHeaderItem).toBeDefined();
    expect(unmuteHeaderItem?.disabled).not.toBe(true);

    const sidebarMuted = buildSidebarThreadMenuItems({
      ...baseState,
      isNotificationsMuted: true,
      confirmsDelete: false,
    });
    expect(sidebarMuted.find((item) => item.id === "unmute-notifications")?.disabled).not.toBe(
      true,
    );
  });
});
