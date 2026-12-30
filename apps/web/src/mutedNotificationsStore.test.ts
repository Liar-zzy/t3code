import { parseThreadKey, threadKey } from "@t3tools/client-runtime/state/entities";
import { EnvironmentId, RunId, ThreadId } from "@t3tools/contracts/baseSchemas";
import { beforeEach, describe, expect, it } from "vite-plus/test";

import { resolveThreadStatusPill } from "./components/Sidebar.logic";
import {
  buildSidebarThreadMenuItems,
  buildThreadActionMenuItems,
  type ThreadActionMenuState,
} from "./components/threadActionMenu.logic";
import {
  isThreadNotificationsMuted,
  isThreadOrLineageNotificationsMuted,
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

  it("inherits mute state for side chats via parent or root lineage", () => {
    const sideChatId = ThreadId.make("side-chat-1");
    setThreadsNotificationsMuted([threadA], true);
    expect(
      isThreadOrLineageNotificationsMuted(threadA.environmentId, {
        id: sideChatId,
        lineage: { parentThreadId: threadA.threadId, rootThreadId: threadA.threadId },
      }),
    ).toBe(true);
    expect(
      isThreadOrLineageNotificationsMuted(threadB.environmentId, {
        id: sideChatId,
        lineage: { parentThreadId: threadA.threadId, rootThreadId: threadA.threadId },
      }),
    ).toBe(false);
  });

  it("suppresses Completed pill when muted while preserving errors and warnings", () => {
    const completedThread = {
      hasActionableProposedPlan: false,
      hasPendingApprovals: false,
      hasPendingUserInput: false,
      pendingSubagentRequest: null,
      pendingGuestMessageCount: 0,
      interactionMode: "default" as const,
      latestRun: {
        runId: RunId.make("run-1"),
        status: "completed" as const,
        requestedAt: "2026-12-30T00:00:00.000Z",
        startedAt: "2026-12-30T00:00:01.000Z",
        completedAt: "2026-12-30T00:00:10.000Z",
        assistantMessageId: null,
      },
      runtime: null,
      connectionPhase: undefined,
      remoteWorking: false,
      lastVisitedAt: "2026-12-30T00:00:00.000Z",
    };

    expect(resolveThreadStatusPill({ thread: completedThread })?.label).toBe("Completed");
    expect(
      resolveThreadStatusPill({ thread: completedThread, suppressUnseenCompletion: true }),
    ).toBeNull();
    expect(
      resolveThreadStatusPill({
        thread: { ...completedThread, hasPendingApprovals: true },
        suppressUnseenCompletion: true,
      })?.label,
    ).toBe("Pending Approval");
    expect(
      resolveThreadStatusPill({
        thread: { ...completedThread, hasPendingUserInput: true },
        suppressUnseenCompletion: true,
      })?.label,
    ).toBe("Awaiting Input");
    expect(
      resolveThreadStatusPill({
        thread: {
          ...completedThread,
          latestRun: { ...completedThread.latestRun, status: "failed" as const },
        },
        suppressUnseenCompletion: true,
      })?.label,
    ).toBe("Failed");
  });
});
