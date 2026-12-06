import { getVisibleText } from "./visibleElements";
import {
  ACTIVATE_AUTOMATION,
  ACTIVATE_CAPTURE,
  AUTO_COLLECT_MAX_SCREENSHOTS,
  AUTO_COLLECT_SCROLLBAR_STOPPED,
  BULK_AUTOMATION,
  CAPTURE_VISIBLE_TAB,
  NO_VISIBLE_TEXT,
} from "../../../services/constants";
import { getPageInfo } from "../index";
import { debug } from "../../../services/logger_services";

/** Local state machine */
const STATE_STOPPED = "stopped" as const;
const STATE_INITIALIZED = "initialized" as const;
const STATE_ACTIVE = "active" as const;

export type AutoScrollState = typeof STATE_STOPPED | typeof STATE_INITIALIZED | typeof STATE_ACTIVE;
export let state: AutoScrollState = STATE_INITIALIZED;
let hasConnection: boolean = true;

type Direction = "down" | "up";

export type BulkAutomationRecord = {
  value: number;
  screenShotsCollected: number;
  completedOn?: number | null;
  description?: string | null;
  status?: "queued" | "running" | "done" | "failed";
  // allow extra fields without breaking
  [key: string]: unknown;
};

type AutoScrollerMessage = {
  cmd?: string;
  automation?: BulkAutomationRecord | null;
  delayMs?: number; // optional override
  [key: string]: unknown;
};

type AnyRecord = Record<string, unknown>;

const DEFAULT_DELAY_MS = 1050;
const MAX_RUNTIME_ERRORS_BEFORE_STOP = 3;

let screenCollectionCount = 0;
let automation: BulkAutomationRecord | null = null;

/** Used to detect non-scrolling issue */
let previousScrollTop = -1;

/** Prevents overlapping loops (each start/stop bumps this token) */
let runToken = 0;

/** Soft-fail counter for transient runtime errors */
let consecutiveRuntimeErrors = 0;
let activeScrollElement: HTMLElement | null = null;

export function stopAutoScroller(): boolean {
  const wasActive = state === STATE_ACTIVE;
  runToken++;
  state = STATE_STOPPED;
  return wasActive;
}

function isObject(v: unknown): v is AnyRecord {
  return typeof v === "object" && v !== null;
}

function getScrollDetailsByHostName(): { scrollElement: HTMLElement; direction: Direction } {
  const documentScrollElement =
    (document.scrollingElement as HTMLElement | null) ?? document.documentElement;

  if (isScrollable(documentScrollElement)) {
    activeScrollElement = documentScrollElement;
    return { scrollElement: documentScrollElement, direction: "down" };
  }

  if (activeScrollElement?.isConnected && isScrollable(activeScrollElement)) {
    return { scrollElement: activeScrollElement, direction: "down" };
  }

  const candidates = Array.from(
    document.querySelectorAll<HTMLElement>("body *")
  ).filter((element) => {
    const style = window.getComputedStyle(element);
    if (!["auto", "scroll", "overlay"].includes(style.overflowY)) {
      return false;
    }

    if (
      !isScrollable(element) ||
      element.clientWidth < 100 ||
      element.clientHeight < 100 ||
      style.display === "none" ||
      style.visibility === "hidden"
    ) {
      return false;
    }

    const rect = element.getBoundingClientRect();
    return rect.width >= 100 && rect.height >= 100;
  });

  activeScrollElement =
    candidates.sort(
      (left, right) => getVisibleArea(right) - getVisibleArea(left)
    )[0] ?? documentScrollElement;

  return { scrollElement: activeScrollElement, direction: "down" };
}

function getVisibleArea(element: HTMLElement): number {
  const rect = element.getBoundingClientRect();
  const visibleWidth = Math.max(
    0,
    Math.min(rect.right, window.innerWidth) - Math.max(rect.left, 0)
  );
  const visibleHeight = Math.max(
    0,
    Math.min(rect.bottom, window.innerHeight) - Math.max(rect.top, 0)
  );
  return visibleWidth * visibleHeight;
}

function setAutomation(msg: AutoScrollerMessage): void {
  if (Object.prototype.hasOwnProperty.call(msg, "automation")) {
    automation = (msg.automation ?? null) as BulkAutomationRecord | null;
  }
}

async function safeSendMessage<T = unknown>(payload: AnyRecord): Promise<T | null> {
  if(!hasConnection){
    debug('Cannot send message', payload);
    return null;
  }

  try {
    const res = (await chrome.runtime.sendMessage(payload)) as T;
    consecutiveRuntimeErrors = 0;
    return res;
  } catch (e) {
    consecutiveRuntimeErrors++;
    await remoteDebug("chrome.runtime.sendMessage failed", {
      error: e instanceof Error ? e.message : String(e),
      consecutiveRuntimeErrors,
      payload,
    });
    hasConnection = false;
    return null;
  }
}

function hasCompleted(resp: unknown): boolean {
  return isObject(resp) && "completed" in resp;
}

function isScrollable(root: HTMLElement): boolean {
  return root.scrollHeight > root.clientHeight + 1;
}

function atBottom(root: HTMLElement): boolean {
  // Be tolerant to rounding.
  const epsilon = 2;
  return root.scrollTop + root.clientHeight >= root.scrollHeight - epsilon;
}

function normalizeVisibleText(t: unknown): string {
  if (typeof t !== "string") return "";
  return t.trim();
}

/**
 * Scrolls up or down depending upon which host it is trying to scan.
 * @param message the message received from the background worker
 */
export function autoScroller(message: AutoScrollerMessage): void {
  // Each invocation cancels any previous loop.
  runToken++;
  const myToken = runToken;
  remoteDebug('autoScroller: message received', message)
  previousScrollTop = -1;
  activeScrollElement = null;
  consecutiveRuntimeErrors = 0;

  setAutomation(message);

  // Toggle behavior: if already active, stop. Otherwise start only on known commands.
  if (state === STATE_ACTIVE) {
    state = STATE_STOPPED;
  } else if ([ACTIVATE_AUTOMATION, ACTIVATE_CAPTURE].includes(String(message.cmd ?? ""))) {
    state = STATE_ACTIVE;
    // Reset counters on new run
    screenCollectionCount = 0;
  } else {
    remoteDebug('autoScroller:hard stopped', message)
    state = STATE_STOPPED;
  }

  if (state === STATE_STOPPED) {
    remoteDebug('autoScroller:stopped', message);
    return;
  }

  const delayMs = Number.isFinite(message.delayMs) ? Math.max(0, Number(message.delayMs)) : DEFAULT_DELAY_MS;

  const loop = (): void => {
    // Cancelled or stopped?
    if (myToken !== runToken || state !== STATE_ACTIVE) {
      void remoteDebug("Autoscroller stopped/cancelled", { myToken, runToken, state });
      void remoteDebug("Automation stopped");
      return;
    }

    const { scrollElement: root, direction } = getScrollDetailsByHostName();
    const clientHeight = root.clientHeight || document.documentElement.clientHeight;
    const scrollAmount = clientHeight;

    void (async () => {
      // Bail out on repeated runtime failures (e.g., MV3 service worker asleep/no listener).
      if (consecutiveRuntimeErrors >= MAX_RUNTIME_ERRORS_BEFORE_STOP) {
        state = STATE_STOPPED;
        await remoteDebug("Automation stopped due to repeated runtime errors");
        return;
      }

      // If page isn’t scrollable, finish quickly.
      if (!isScrollable(root) || scrollAmount <= 0) {
        state = STATE_STOPPED;
        await safeSendMessage({
          cmd: AUTO_COLLECT_SCROLLBAR_STOPPED,
          pageInfo: { ...(await getPageInfo()), automation, sequence: screenCollectionCount },
        });
        await remoteDebug("Automation finished, non-scrollable page");
        return;
      }

      const visibleText = normalizeVisibleText(getVisibleText());
      if (!visibleText) {
        state = STATE_STOPPED;
        await remoteDebug("Text could not be read in.");

        await safeSendMessage({
          cmd: NO_VISIBLE_TEXT,
          pageInfo: { ...(await getPageInfo()), automation, sequence: screenCollectionCount++ },
        });

        return;
      }

      // Capture
      const captureResp = await safeSendMessage({
        cmd: CAPTURE_VISIBLE_TAB,
        pageInfo: { ...(await getPageInfo()), automation, sequence: screenCollectionCount++ },
      });

      if (myToken !== runToken || state !== STATE_ACTIVE) {
        return;
      }

      if (!hasCompleted(captureResp)) {
        state = STATE_STOPPED;
        await remoteDebug("Failed to save");
        await remoteDebug("Could not save rapport, stopping loop", { pageInfo: await getPageInfo(), captureResp });
        return;
      }

      // Update automation progress
      if (automation) {
        //await safeUpdateAutomation({ screenShotsCollected: screenCollectionCount });
      }

      // Stop if we can’t scroll further
      if (atBottom(root)) {
        state = STATE_STOPPED;
        await safeSendMessage({
          cmd: AUTO_COLLECT_SCROLLBAR_STOPPED,
          pageInfo: { ...(await getPageInfo()), automation, sequence: screenCollectionCount },
        });
        await remoteDebug("Automation finished, reached bottom of page");
        return;
      }

      // Detect stuck scroll position
      if (previousScrollTop !== root.scrollTop) {
        previousScrollTop = root.scrollTop;
      } else {
        await remoteDebug("Window not scrolling");
        state = STATE_STOPPED;

        await safeSendMessage({
          cmd: AUTO_COLLECT_SCROLLBAR_STOPPED,
          pageInfo: { ...(await getPageInfo()), automation, sequence: screenCollectionCount },
        });

        await remoteDebug("Automation finished, window not scrolling");
        return;
      }

      // Scroll step
      if (direction === "down") {
        root.scrollTo({
          top: Math.min(root.scrollTop + scrollAmount, root.scrollHeight),
          left: 0,
          behavior: "instant" as ScrollBehavior,
        });
      } else {
        root.scrollTop = Math.max(0, root.scrollTop - scrollAmount);
      }

      // Stop if max screenshots reached
      if (automation && screenCollectionCount >= Number(automation.value ?? 0)) {
        await safeSendMessage({
          cmd: AUTO_COLLECT_MAX_SCREENSHOTS,
          pageInfo: { ...(await getPageInfo()), automation, sequence: screenCollectionCount },
        });
        remoteDebug("Max screenshots collected");
        state = STATE_STOPPED;
        return;
      }

      // Continue loop
      if (myToken === runToken && state === STATE_ACTIVE) {
        setTimeout(loop, delayMs);
      }
    })();
  };

  loop();
}

export async function remoteDebug(
  message: string,
  data: any = {},
): Promise<void> {
  message = 'contentScript:debug ' + message;

  await debug(message, data)
  await safeSendMessage({
    cmd: 'remoteDebug',
    message: message,
    data: { ...(await getPageInfo()), sequence: screenCollectionCount, ...data }
  });

}
