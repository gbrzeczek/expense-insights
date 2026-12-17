# 10 · App feel: interactive charts, PWA robustness, native interactions

**Status:** In review. Comes from [`docs/research/interactivity-pwa-ux.md`](../research/interactivity-pwa-ux.md)
(its top recommendations, plus a pass for a native feel and less text on screen).

## Goal

The installed app should feel like a phone app, not a set of web pages: every tap answers where it
happened, screens move like native ones, the app opens without a connection, and the screens show
numbers rather than explanations.

## Tasks

- [x] Months change in place: `loadOn` keeps the shown data while the next month loads
      (`refreshing`, faded after 150 ms), month links use `replaceUrl`, and `ScrollMemory` keeps the
      position for query-only changes and restores it on Back.
- [x] Month chart: a fixed window of the latest 24 months (API: `history` and a category's `trend`
      no longer depend on the selected month), scrolled sideways to the selected month, animated
      heights, an outline for the projection of a month in progress, arrow keys, edge fade,
      a haptic tick. A swipe on the header changes month.
- [x] Offline start: `offlineCacheInterceptor` keeps the last answer of every API read in Cache
      Storage and serves it when the server can't be reached (no network, Tailscale off, a read over
      8 s); cleared on sign-out and account deletion. Guards no longer fail on a network error
      (a blank page before). A quiet "Offline" pill in the shell.
- [x] Updates: `AppUpdates` shows "Jest nowa wersja aplikacji · Odśwież" (snackbar, stays until
      used), reloads on an unrecoverable worker state, checks again when the app returns after 30
      min, and reloads once (with a cooldown) when a deploy removed a lazy route's code.
- [x] Android share target for the ING CSV: `public/sw.js` wraps `ngsw-worker.js` and parks a shared
      file; `/import?shared=1` uploads it. Manifest: `share_target`, `launch_handler`, `shortcuts`
      (Import, Do sprawdzenia), no orientation lock. A server fallback redirects a share that
      arrives before the service worker is installed. iOS meta tags and a launch shell in
      `index.html`.
- [x] `BottomSheet`: slides up, drags down to close (touch events, flick or distance), Esc,
      Android Back (CloseWatcher), scroll lock, focus trap and return, status bar dimmed with the
      scrim, centred panel on desktop. The transaction sheet uses it.
- [x] `TopBar` on every screen: back chevron with the parent's name (history-aware, never leaves
      the app), compact title and hairline once the large title scrolls away, sticky under the
      safe area. Replaces the "Wróć do …" text links.
- [x] Gestures: pull to refresh (`PullToRefresh`, waits for the loads it started), the iOS edge
      swipe back in the installed app (`SwipeBack`; Safari and Android have their own), re-tapping
      the current tab scrolls to the top.
- [x] Motion and touch: router view transitions (push/pop slide, fade between tabs; skipped for
      query changes, reduced motion and iOS Safari tabs), delayed press feedback (`press.ts`), no
      tap flash, link callouts or double-tap zoom delay, haptic ticks (Android vibration, the
      iOS 18 switch tick), skeletons for first loads, snackbar slides in and swipes away.
- [x] Screens: sticky day headers in the transaction list, review actions pinned in the thumb
      zone with a progress bar and the next card sliding in, whole insight cards tappable.
- [x] Less prose: label/value stats instead of sentences ("Zwykle", "Prognoza", "Wpływy"); no
      medians or calculation notes in the UI; import checks only list what failed; intros cut to
      one short line or removed.

## Acceptance

- Tapping a bar at 390 px never blanks the page, moves the bars or the scroll position, and adds
  no Back step (`e2e/insights.spec.ts`, "choosing another month keeps the screen where it is").
- A production build opened offline after one visit shows the last data instead of a blank page.
- Unit tests for `loadOn`, the offline cache, `BottomSheet`, `AppUpdates`, the guards; API tests for
  the fixed history window and the share-target fallback.

## Not done (see the research doc)

- iOS splash screen images (`apple-touch-startup-image`); the launch shell covers the white flash.
- The swipe back reveals the paper background, not the previous screen (that would need it kept
  rendered underneath).
- A pace line chart for the month in progress, per-category "vs usual" marks, merchant display
  names, filters in the URL.
