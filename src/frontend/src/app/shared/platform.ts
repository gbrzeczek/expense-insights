/** Platform checks for progressive enhancements (motion, iOS quirks, installed app). */

export function prefersReducedMotion(): boolean {
  return (
    typeof window !== 'undefined' &&
    window.matchMedia?.('(prefers-reduced-motion: reduce)').matches === true
  );
}

/** Any iOS/iPadOS browser (all of them are WebKit). iPadOS reports itself as a Mac with touch. */
export function isIOS(
  ua = typeof navigator === 'undefined' ? '' : navigator.userAgent,
  maxTouchPoints = typeof navigator === 'undefined' ? 0 : navigator.maxTouchPoints,
): boolean {
  return /iP(hone|od|ad)/.test(ua) || (/Macintosh/.test(ua) && maxTouchPoints > 1);
}

/** Running as an installed app (home screen), not in a browser tab. */
export function isStandalone(): boolean {
  if (typeof window === 'undefined') {
    return false;
  }
  return (
    (navigator as Navigator & { standalone?: boolean }).standalone === true ||
    window.matchMedia?.('(display-mode: standalone)').matches === true
  );
}

/**
 * iOS has no Vibration API, but since iOS 18 toggling a native `<input type="checkbox" switch>`
 * plays the system selection tick. It needs a user gesture, so it works on taps and releases.
 * (splittr, `frontend/src/lib/platform.ts`.)
 */
function iosTick(): void {
  try {
    const label = document.createElement('label');
    label.ariaHidden = 'true';
    label.style.display = 'none';
    const input = document.createElement('input');
    input.type = 'checkbox';
    input.setAttribute('switch', '');
    input.tabIndex = -1;
    label.append(input);
    document.head.append(label);
    label.click();
    label.remove();
  } catch {
    // Haptics are decorative.
  }
}

function vibrate(ms: number): void {
  if (typeof navigator === 'undefined' || prefersReducedMotion()) {
    return;
  }
  if (typeof navigator.vibrate === 'function') {
    navigator.vibrate(ms);
  } else if (isIOS() && window.matchMedia?.('(pointer: coarse)').matches) {
    iosTick();
  }
}

/** Light tactile feedback on phones (Android vibration, the iOS selection tick). */
export const haptic = {
  /** A selection: a month, a tab, a category chip. */
  tick: () => vibrate(8),
  /** A gesture crossing its threshold (pull to refresh, swipe back, sheet dismiss). */
  snap: () => vibrate(14),
};
