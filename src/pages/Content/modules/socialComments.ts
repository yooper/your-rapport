import type {
  SocialCommentCapture,
  SocialCommentPlatform,
  SocialCommentSnapshot,
} from '../../../types';

type PlatformAdapter = {
  platform: SocialCommentPlatform;
  commentSelector: string;
  authorSelector: string;
  textSelector: string;
  timestampSelector: string;
  reactionSelector: string;
  expandSelector: string;
  expandPattern: RegExp;
};

const platformAdapters: Record<SocialCommentPlatform, PlatformAdapter> = {
  facebook: {
    platform: 'facebook',
    commentSelector: '[data-testid="comment"], [aria-label*="Comment by"]',
    authorSelector: 'a[role="link"]',
    textSelector: '[data-ad-preview="message"], [dir="auto"]',
    timestampSelector: 'time, abbr[title]',
    reactionSelector: '[aria-label*="reaction"], [aria-label*="Like"]',
    expandSelector: 'button, [role="button"], a[role="button"]',
    expandPattern: /(?:view|see|show|load)\s+(?:all\s+)?(?:\d+\s+)?(?:more\s+)?(?:comments?|repl(?:y|ies)|responses?)/i,
  },
  youtube: {
    platform: 'youtube',
    commentSelector: 'ytd-comment-view-model, ytd-comment-renderer',
    authorSelector: '#author-text',
    textSelector: '#content-text',
    timestampSelector: '#published-time-text, time',
    reactionSelector: '#vote-count-middle',
    expandSelector: 'ytd-comment-replies-renderer button, ytd-comment-thread-renderer button, ytd-comments button, ytd-comments [role="button"]',
    expandPattern: /(?:view|show|load)\s+(?:all\s+)?(?:\d+\s+)?(?:more\s+)?(?:comments?|repl(?:y|ies))/i,
  },
  reddit: {
    platform: 'reddit',
    commentSelector: 'shreddit-comment, [data-testid="comment"]',
    authorSelector: 'a[slot="author"], a[href*="/user/"], a[href*="/u/"]',
    textSelector: '[slot="comment"], [data-testid="comment"]',
    timestampSelector: 'time',
    reactionSelector: '[aria-label*="vote"], [aria-label*="upvote"]',
    expandSelector: 'shreddit-comment button, shreddit-comment [role="button"], [data-testid="comment"] button, button[slot="more-comments"]',
    expandPattern: /(?:load|show|view|continue)\s+(?:\d+\s+)?(?:more\s+)?(?:comments?|repl(?:y|ies)|thread)/i,
  },
  tiktok: {
    platform: 'tiktok',
    commentSelector: '[data-e2e="comment-item"]',
    authorSelector: '[data-e2e="comment-username-1"] a, [data-e2e="comment-username-1"]',
    textSelector: '[data-e2e="comment-level-1"], [data-e2e="comment-text"]',
    timestampSelector: 'time',
    reactionSelector: '[data-e2e="comment-like-count"]',
    expandSelector: '[data-e2e="comment-item"] button, [data-e2e="comment-item"] [role="button"], button',
    expandPattern: /(?:view|see|show|load)\s+(?:all\s+)?(?:\d+\s+)?(?:more\s+)?(?:comments?|repl(?:y|ies))/i,
  },
  x: {
    platform: 'x',
    commentSelector: 'article[data-testid="tweet"]',
    authorSelector: '[data-testid="User-Name"] a',
    textSelector: '[data-testid="tweetText"]',
    timestampSelector: 'time',
    reactionSelector: '[data-testid="like"]',
    expandSelector: 'main button, main [role="button"]',
    expandPattern: /(?:show|view)\s+(?:more\s+)?(?:repl(?:y|ies)|responses?|this thread|hidden replies)/i,
  },
  instagram: {
    platform: 'instagram',
    commentSelector: 'article ul li',
    authorSelector: 'a[href^="/"]',
    textSelector: 'span',
    timestampSelector: 'time',
    reactionSelector: '[aria-label*="like"], [aria-label*="Like"]',
    expandSelector: 'article button, article [role="button"], article a[role="button"]',
    expandPattern: /(?:view|see|load)\s+(?:all\s+)?(?:\d+\s+)?(?:more\s+)?(?:comments?|repl(?:y|ies))/i,
  },
};

const MAX_EXPANSION_CLICKS = 20;
const MAX_EXPANSION_DURATION_MS = 30_000;
const EXPANSION_SETTLE_DELAY_MS = 650;
const DOM_QUIET_DELAY_MS = 350;
const MAX_EXPANSION_WAIT_MS = 1_500;

export interface SocialCommentExpansionResult {
  platform: SocialCommentPlatform | null;
  expandedControlCount: number;
  expansionLimitReached: boolean;
}

function getPlatform(url: string): SocialCommentPlatform | null {
  try {
    const host = new URL(url).hostname.toLowerCase().replace(/^www\./, '');
    if (host === 'facebook.com' || host.endsWith('.facebook.com')) return 'facebook';
    if (host === 'youtube.com' || host.endsWith('.youtube.com') || host === 'youtu.be') return 'youtube';
    if (host === 'reddit.com' || host.endsWith('.reddit.com')) return 'reddit';
    if (host === 'tiktok.com' || host.endsWith('.tiktok.com')) return 'tiktok';
    if (host === 'x.com' || host.endsWith('.x.com') || host === 'twitter.com' || host.endsWith('.twitter.com')) return 'x';
    if (host === 'instagram.com' || host.endsWith('.instagram.com')) return 'instagram';
  } catch {
    return null;
  }
  return null;
}

function isInViewport(element: Element): boolean {
  const rect = element.getBoundingClientRect();
  return rect.width > 0 &&
    rect.height > 0 &&
    rect.bottom > 0 &&
    rect.right > 0 &&
    rect.top < window.innerHeight &&
    rect.left < window.innerWidth;
}

function normalizeText(value: string | null | undefined): string {
  return (value ?? '').replace(/\s+/g, ' ').trim();
}

function queryAllDeep(root: Node & ParentNode, selector: string): Element[] {
  const matches = Array.from(root.querySelectorAll(selector));
  const walker = document.createTreeWalker(root, NodeFilter.SHOW_ELEMENT);
  let node = walker.nextNode();

  while (node) {
    const element = node as Element;
    if (element instanceof HTMLElement && element.shadowRoot) {
      matches.push(...queryAllDeep(element.shadowRoot, selector));
    }
    node = walker.nextNode();
  }

  return matches;
}

function getComposedParent(element: Element): Element | null {
  if (element.parentElement) return element.parentElement;
  const root = element.getRootNode();
  return root instanceof ShadowRoot ? root.host : null;
}

function closestComposed(element: Element, selector: string): Element | null {
  let current: Element | null = element;
  while (current) {
    if (current.matches(selector)) return current;
    current = getComposedParent(current);
  }
  return null;
}

function stableId(value: string): string {
  let hash = 2166136261;
  for (let index = 0; index < value.length; index += 1) {
    hash ^= value.charCodeAt(index);
    hash = Math.imul(hash, 16777619);
  }
  return `visible-${(hash >>> 0).toString(16)}`;
}

function parseCount(value: string | null | undefined): number | null {
  const normalized = normalizeText(value).replace(/,/g, '').toLowerCase();
  const match = normalized.match(/(\d+(?:\.\d+)?)\s*([kmb])?/);
  if (!match) return null;
  const multiplier = match[2] === 'k' ? 1_000 : match[2] === 'm' ? 1_000_000 : match[2] === 'b' ? 1_000_000_000 : 1;
  return Math.round(Number(match[1]) * multiplier);
}

function getControlLabel(element: Element): string {
  const ariaLabel = element.getAttribute('aria-label');
  const title = element.getAttribute('title');
  return normalizeText(ariaLabel || title || element.textContent);
}

function isDisabled(element: Element): boolean {
  return element instanceof HTMLButtonElement
    ? element.disabled || element.getAttribute('aria-disabled') === 'true'
    : element.getAttribute('aria-disabled') === 'true';
}

function getExpansionSignature(
  element: Element,
  adapter: PlatformAdapter,
  postUrl: string,
  label: string
): string {
  const comment = closestComposed(element, adapter.commentSelector);
  const context = comment
    ? getElementId(comment, adapter, postUrl)
    : element.parentElement?.textContent ?? label;
  return `${adapter.platform}|${context}|${label.toLowerCase()}`;
}

async function waitForExpansion(control: Element): Promise<void> {
  await new Promise<void>((resolve) => {
    let minimumDelayElapsed = false;
    let sawMutation = false;
    let quietTimer: number | undefined;
    let minimumTimer = 0;
    let maximumTimer = 0;
    let observer: MutationObserver | undefined;
    const finish = () => {
      observer?.disconnect();
      if (quietTimer !== undefined) window.clearTimeout(quietTimer);
      window.clearTimeout(minimumTimer);
      window.clearTimeout(maximumTimer);
      resolve();
    };

    observer = new MutationObserver(() => {
      sawMutation = true;
      if (minimumDelayElapsed) {
        if (quietTimer !== undefined) window.clearTimeout(quietTimer);
        quietTimer = window.setTimeout(finish, DOM_QUIET_DELAY_MS);
      }
    });

    minimumTimer = window.setTimeout(() => {
      minimumDelayElapsed = true;
      if (sawMutation) {
        quietTimer = window.setTimeout(finish, DOM_QUIET_DELAY_MS);
      } else {
        finish();
      }
    }, EXPANSION_SETTLE_DELAY_MS);
    maximumTimer = window.setTimeout(finish, MAX_EXPANSION_WAIT_MS);
    const roots: Node[] = [document.body];
    const controlRoot = control.getRootNode();
    if (controlRoot instanceof ShadowRoot) roots.push(controlRoot);
    roots.forEach((root) =>
      observer?.observe(root, {
        childList: true,
        subtree: true,
        characterData: true,
      })
    );
  });
}

export async function expandVisibleSocialComments(
  url: string
): Promise<SocialCommentExpansionResult> {
  const platform = getPlatform(url);
  if (!platform) {
    return { platform: null, expandedControlCount: 0, expansionLimitReached: false };
  }

  const adapter = platformAdapters[platform];
  const pageUrl = new URL(url);
  if (platform === 'x' && !/\/status\/[^/]+/.test(pageUrl.pathname)) {
    return { platform, expandedControlCount: 0, expansionLimitReached: false };
  }

  const startTime = Date.now();
  const expandedControls = new Set<string>();
  let expandedControlCount = 0;
  let control: Element | undefined;

  while (
    expandedControlCount < MAX_EXPANSION_CLICKS &&
    Date.now() - startTime < MAX_EXPANSION_DURATION_MS
  ) {
    control = queryAllDeep(document, adapter.expandSelector).find((candidate) => {
      if (!isInViewport(candidate) || isDisabled(candidate)) return false;
      const label = getControlLabel(candidate);
      if (!adapter.expandPattern.test(label)) return false;
      return !expandedControls.has(
        getExpansionSignature(candidate, adapter, url, label)
      );
    });

    if (!control) break;

    const label = getControlLabel(control);
    expandedControls.add(getExpansionSignature(control, adapter, url, label));
    if (control instanceof HTMLElement) {
      control.click();
    } else {
      break;
    }

    expandedControlCount += 1;
    await waitForExpansion(control);
  }

  const expansionLimitReached =
    expandedControlCount >= MAX_EXPANSION_CLICKS ||
    (Date.now() - startTime >= MAX_EXPANSION_DURATION_MS && Boolean(control));

  return { platform, expandedControlCount, expansionLimitReached };
}

function getText(element: Element, selector: string): string {
  const matchedText = queryAllDeep(element, selector)
    .map((match) => normalizeText(match.textContent))
    .filter(Boolean)
    .sort((left, right) => right.length - left.length)[0];
  if (matchedText) return matchedText;

  const clone = element.cloneNode(true) as Element;
  clone.querySelectorAll('button, [role="button"], time, svg').forEach((child) => child.remove());
  return normalizeText(clone.textContent);
}

function getElementId(element: Element, adapter: PlatformAdapter, postUrl: string): string {
  return element.getAttribute('data-commentid') ||
    element.getAttribute('data-comment-id') ||
    element.getAttribute('id') ||
    stableId(`${adapter.platform}|${postUrl}|${getText(element, adapter.textSelector)}`);
}

function extractComment(
  element: Element,
  adapter: PlatformAdapter,
  postUrl: string
): SocialCommentSnapshot | null {
  const text = getText(element, adapter.textSelector);
  if (!text) return null;

  const author = queryAllDeep(element, adapter.authorSelector)[0];
  const authorName = normalizeText(author?.textContent) || null;
  const authorHrefValue = author?.getAttribute('href');
  const authorHref = author instanceof HTMLAnchorElement
    ? author.href
    : authorHrefValue
      ? new URL(authorHrefValue, postUrl).href
      : null;
  const timestampElement = queryAllDeep(element, adapter.timestampSelector)[0];
  const timestamp = timestampElement?.getAttribute('datetime') ??
    timestampElement?.getAttribute('title') ??
    normalizeText(timestampElement?.textContent) ??
    null;
  const reactionElement = queryAllDeep(element, adapter.reactionSelector)[0];
  const reactions = parseCount(
    reactionElement?.getAttribute('aria-label') ?? reactionElement?.textContent
  );
  const declaredParentId =
    element.getAttribute('data-parent-comment-id') ||
    element.getAttribute('data-parent-id');
  const parentElement = closestComposed(
    getComposedParent(element) ?? element,
    adapter.commentSelector
  );
  const parentCommentId = declaredParentId ??
    (parentElement ? getElementId(parentElement, adapter, postUrl) : null);

  return {
    id: getElementId(element, adapter, postUrl),
    parentCommentId,
    authorName,
    authorUrl: authorHref,
    text,
    timestamp: timestamp || null,
    reactions,
    rawHtml: element.outerHTML,
  };
}

export function captureVisibleSocialComments(
  url: string,
  expansion: SocialCommentExpansionResult = {
    platform: null,
    expandedControlCount: 0,
    expansionLimitReached: false,
  }
): SocialCommentCapture | null {
  const platform = getPlatform(url);
  if (!platform) return null;

  const adapter = platformAdapters[platform];
  const visibleComments = Array.from(
    queryAllDeep(document, adapter.commentSelector)
  ).filter(isInViewport);

  if (platform === 'x' && /\/status\/[^/]+/.test(new URL(url).pathname)) {
    const postId = new URL(url).pathname.match(/\/status\/([^/]+)/)?.[1];
    if (postId) {
      visibleComments.splice(
        0,
        visibleComments.length,
        ...visibleComments.filter((element) => {
          const ownPostLink = element.querySelector('time')?.closest('a[href*="/status/"]');
          if (!(ownPostLink instanceof HTMLAnchorElement)) return true;
          const ownPostId = new URL(ownPostLink.href).pathname.match(/\/status\/([^/]+)/)?.[1];
          return ownPostId !== postId;
        })
      );
    }
  }

  const unique = new Map<string, SocialCommentSnapshot>();
  visibleComments.forEach((element) => {
    const comment = extractComment(element, adapter, url);
    if (comment) unique.set(comment.id, comment);
  });

  if (unique.size === 0) return null;

  return {
    platform,
    postUrl: url,
    capturedAt: Date.now(),
    expandedControlCount: expansion.expandedControlCount,
    expansionLimitReached: expansion.expansionLimitReached,
    comments: Array.from(unique.values()),
  };
}
