const FACEBOOK_MODAL_SCROLL_SELECTOR =
  'div[data-visualcompletion="ignore"][data-thumb="1"]';

export function isScrollable(element: HTMLElement): boolean {
  return element.scrollHeight > element.clientHeight + 1;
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

function getNearestScrollableAncestor(
  element: HTMLElement,
  boundary: HTMLElement
): HTMLElement | null {
  let current: HTMLElement | null = element;
  while (current) {
    const overflowY = window.getComputedStyle(current).overflowY;
    if (
      isScrollable(current) &&
      current.clientHeight > 0 &&
      ['auto', 'scroll', 'overlay'].includes(overflowY)
    ) {
      return current;
    }
    if (current === boundary) break;
    current = current.parentElement;
  }
  return null;
}

export function getScrollElement(
  previousElement: HTMLElement | null = null,
  preferFacebookModalScroller = false
): HTMLElement {
  const documentScrollElement =
    (document.scrollingElement as HTMLElement | null) ?? document.documentElement;
  if (!preferFacebookModalScroller && isScrollable(documentScrollElement)) {
    return documentScrollElement;
  }

  if (preferFacebookModalScroller) {
    const markedScrollElements = Array.from(
      document.querySelectorAll<HTMLElement>(FACEBOOK_MODAL_SCROLL_SELECTOR)
    );
    const dialogs = Array.from(
      document.querySelectorAll<HTMLElement>(
        '[role="dialog"], [aria-modal="true"]'
      )
    );
    const modalScrollElements = markedScrollElements.filter((element) =>
      dialogs.some((dialog) => dialog.contains(element))
    );
    const candidates =
      modalScrollElements.length > 0 ? modalScrollElements : markedScrollElements;
    const facebookModalScrollElement = Array.from(
      new Set(
        candidates
          .filter(
            (element) =>
              isScrollable(element) &&
              element.clientHeight > 0 &&
              getVisibleArea(element) > 0
          )
          .map((element) => {
            const dialog = dialogs.find((candidate) =>
              candidate.contains(element)
            );
            return (
              getNearestScrollableAncestor(element, dialog ?? document.body) ??
              element
            );
          })
      )
    ).sort(
      (left, right) =>
        getVisibleArea(right) - getVisibleArea(left) ||
        right.scrollHeight - left.scrollHeight
    )[0];
    if (facebookModalScrollElement) return facebookModalScrollElement;
  }

  if (previousElement?.isConnected && isScrollable(previousElement)) {
    return previousElement;
  }

  const candidates = Array.from(
    document.querySelectorAll<HTMLElement>('body *')
  ).filter((element) => {
    const style = window.getComputedStyle(element);
    if (!['auto', 'scroll', 'overlay'].includes(style.overflowY)) return false;
    if (
      !isScrollable(element) ||
      element.clientWidth < 100 ||
      element.clientHeight < 100 ||
      style.display === 'none' ||
      style.visibility === 'hidden'
    ) {
      return false;
    }

    const rect = element.getBoundingClientRect();
    return rect.width >= 100 && rect.height >= 100;
  });

  return candidates.sort(
    (left, right) => getVisibleArea(right) - getVisibleArea(left)
  )[0] ?? documentScrollElement;
}
