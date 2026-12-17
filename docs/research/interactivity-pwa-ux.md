# Research: interactivity, PWA and UX

**Status:** Research (2026-12-17). The top recommendations (A1, A2, B1–B4 in part, B5, C1–C5, C7,
C8) and a further pass for a native feel are implemented in
[plan 10](../plans/10-app-feel.md), with decisions D37–D39. The rest is still open; plans 11–13
below are outlines only.

**Scope.** (a) Make the app feel interactive, starting with the per-month chart the owner called out;
(b) make it a home-screen app that holds up as a PWA; (c) general UI and UX. The owner's other app,
[gbrzeczek/splittr](https://github.com/gbrzeczek/splittr) (cloned read-only to
`/home/user/gbrzeczek/splittr` for this research), is the main source of patterns. Paths starting
with `splittr/` refer to that repository; all other paths are in this one.

**How this was looked at.** Dev stack with a throwaway database and `test-data/fake_ing_history.csv`
imported (fake data only), Playwright in Chromium at 360 × 640–780 with touch, `pl-PL`. A production
build (`npm run build`) was served on localhost to check the service worker and offline start. The
screenshots in `img/` are from that fake data.

---

## Summary

The app is well built and lean (≈ 100 kB initial JS over the wire, every route lazy), but it behaves
like a set of documents, not an app. Three causes explain most of the "not interactive" feeling:

1. **Every interaction is a full page load.** Tapping a month bar navigates to `?month=`, and
   `loadOn` (`src/app/features/insights/loaded.ts`) replaces the whole page with "Wczytywanie…",
   which also throws the scroll position away. When the data comes back, the six bars are a
   *different* six months (the window always ends at the selected month), so the bar the user tapped
   jumps to the right edge. Nothing animates, so there is no sense of cause and effect.
2. **No continuity between states.** No transitions, no kept-stale data, no press feedback, no
   gestures. Sheets can't be dragged; Android Back leaves the page instead of closing the sheet.
3. **The PWA is installable but not robust.** Opening the installed app offline (or with Tailscale
   off) shows a **blank white page**; new versions arrive silently, only after two relaunches; there
   is no way to send a CSV to the app from the phone's share sheet.

Top recommendations, in order (details and effort in the [shortlist](#prioritised-shortlist)):

1. Keep the page on screen while a month loads, and change month in place (S).
2. A stable, scrollable month chart with a selected-month callout and animated bars (M).
3. Offline start that works: auth guard tolerant of no network, last-viewed data cached (M).
4. Update prompt through the existing snackbar, plus stale-chunk recovery (S).
5. Bottom sheet that drags, closes on Back, locks the page and dims the status bar (M).
6. Android share target for the ING CSV, via a thin custom service worker around `ngsw` (M).
7. View transitions between overview → category → transactions with Angular's built-in support (S).

None of these needs a new runtime dependency. D31 (CSS bars, no ECharts) holds; it would only be
amended to allow one small hand-made SVG line chart (see [decisions](#decisions-to-revisit)).

---

## What's there now

| Area | Now | Files |
|---|---|---|
| Overview | Month switcher, serif headline, tappable amount, 6-month bar chart with a dashed "usual" line, insight cards, category bars, upcoming payments | `src/app/features/insights/overview-page.{html,ts}`, `month-switcher.ts` |
| Month chart | CSS bars, compact labels, each bar a `routerLink` to `?month=`; phone shows the last 6 | `src/app/shared/ui/month-bars.ts` |
| Category breakdown | Labelled horizontal bars, share %, rows link to the category | `src/app/shared/ui/category-breakdown.ts` |
| Category page | Summary card vs usual, same bar chart over the 12-month trend (6 on a phone), top merchants | `src/app/features/insights/category-page.html` |
| Loading | `loadOn()` emits `loading` on every parameter change; pages render text "Wczytywanie…" | `src/app/features/insights/loaded.ts` |
| Transactions | Day-grouped list, search + filter chips (in a signal, not the URL), infinite scroll, bottom sheet for correction | `src/app/features/transactions/transactions-page.*`, `transaction-sheet.*` |
| Review | One card at a time, "Zgadza się" / chips / "Pomiń" | `src/app/features/transactions/review-page.*` |
| Feedback | Snackbar with an optional action (8 s) | `src/app/shared/ui/snackbar.ts` |
| Shell | Bottom nav with 5 items (side nav ≥ 1024 px), safe-area bottom padding | `src/app/core/layout/shell.{html,scss}`, `nav-items.ts` |
| Motion | Tokens `--duration-fast/base`, zeroed under reduced motion; used only for hover colours | `src/styles/_tokens.scss` |
| PWA | `@angular/service-worker`, `registerWhenStable:30000`, app shell + fonts + i18n precached, **no `dataGroups`**; manifest with any + maskable icons, `standalone`, `portrait`; `apple-touch-icon` | `ngsw-config.json`, `src/app/app.config.ts`, `public/manifest.webmanifest`, `src/index.html` |
| Router | `withComponentInputBinding()` only: no scroll restoration, no view transitions | `src/app/app.config.ts` |
| Bundle | Initial 355 kB raw / ≈ 100 kB transfer; budget warning at 500 kB | `angular.json` |

### The month chart, step by step

Tapping the fourth bar ("sie") with the API delayed by 800 ms:

| Before | 250 ms after the tap | Loaded |
|---|---|---|
| ![before](img/month-bars-1-before.png) | ![loading](img/month-bars-2-loading.png) | ![after](img/month-bars-3-after.png) |

- The whole page is replaced by the title and "Wczytywanie…"; the scroll position drops to 0
  (measured: 250 → 0).
- After loading, the window is March–September instead of May–October: "sie" moved from the fourth
  slot to the last, and October is gone. The user has to re-find the chart and the bar.
- Each tap pushes a history entry, so Back walks through every month looked at.
- The bars and labels don't animate; the selected bar's only change is its colour. An in-progress
  month is a faded olive, which reads as "selected but disabled".
- The bar is the only thing you can do with it: no value callout, no comparison with usual for that
  month, no way to reach the month's transactions from the chart.

The category page uses the same component and has all the same problems, plus it only shows 6 of
the 12 months it already receives.

### Other observations

- **Offline / Tailscale off:** installed and controlled by the service worker, the app opens to a
  blank page and lands on `/`. `authGuard` awaits `Session.ensureLoaded()`, which rethrows any
  non-401 error, so the first navigation fails (`src/app/core/auth/auth.guards.ts`,
  `session.ts`). With the app reachable only over the tailnet (D23), "offline" includes "VPN not on",
  which is common on a phone.
- **Updates:** nothing listens to `SwUpdate`, so a deploy is picked up on the launch *after* the one
  that downloaded it, and a stale lazy chunk after a deploy (first visit, no SW yet) has no recovery.
- **Sheet:** has a grabber but can't be dragged; Esc closes it, Android Back navigates away; the
  page behind still scrolls; the status bar stays bright above the scrim
  (![sheet](img/transaction-sheet.png)).
- **Transactions:** the filter and search live in signals, so Back from anywhere resets them. No day
  totals. Merchant names are raw (`JMP S.A. BIEDRONKA…`) and truncated on a phone, though the
  classifier already has a cleaned merchant key.
- **Loading everywhere** is a line of text; the design system asks for stable layouts and subtle
  skeletons (`docs/design-system.md`, *Motion and interaction*).
- **No press feedback** on touch: no `:active` styles and nothing like splittr's delayed highlight.

---

## (a) Interactivity

### A1. Keep content while reloading; change month in place — **S, high impact**

Make `loadOn` keep the last data and expose a `refreshing` flag:
`{ status: 'ready', data, refreshing: true }` instead of `loading` once something has loaded. Pages
then dim the changing numbers slightly (opacity on the data region, not a spinner) and never
collapse. Navigate months with `replaceUrl: true` (switcher and bars) so Back leaves the overview
rather than replaying months, and keep the scroll position for same-route query changes (see C7).

- Dependency: none.
- splittr precedent: "Local writes are instant and get no spinners" (`splittr/DESIGN.md` §1.5);
  queued writes are replayed "so the screen never jumps back" (`splittr/SPEC.md` §5.1). The idea
  carries; the mechanism (local-first Dexie) does not, because insights are computed on the server
  (D32).

### A2. A stable, scrollable month chart with a callout — **M, high impact**

- **Fixed window.** The chart shows the whole imported history (or the last 24 months), anchored
  at the latest month, in a horizontal scroller with `scroll-snap`; on open it scrolls the selected
  month into view. Tapping a bar selects it in place; the bars themselves never move.
  Needs a small API change: today `history` is the six months ending at the selected month
  (`GET /api/insights/overview`). Either return the full series once (a few dozen numbers) or add
  `GET /api/insights/history` that the chart loads once and keeps across months.
- **Callout under the chart** for the selected bar: month, amount, difference from usual (computed in
  code, as now in `SummaryCard`), and "Zobacz transakcje" linking to `/overview/transactions?month=`.
  This makes every bar lead to its transactions (plan 06, principle 4) without a tooltip, which on
  touch is hover-only by another name.
- **Motion:** bar heights via `transform: scaleY()` from the baseline, 180 ms with `--ease`; the
  selected bar's colour and label weight cross-fade; the usual line slides. All zero under reduced
  motion (the tokens already do that).
- **Keyboard and screen reader:** the bars become a `radiogroup`-like set (arrow keys move the
  selection, Enter opens the transactions), each with today's spoken description.
- **Partial month:** draw the in-progress bar as solid up to "spent so far" with a hatched or
  outlined segment up to the projection (`projected` is already in the overview response), instead of
  a faded fill. The projection is a number from code, so it fits rule 6.
- **Swipe the headline** left/right to change month (pointer events, a 40 px threshold, ignore
  vertical scroll); the arrows stay for one-handed taps and accessibility.
- Dependency: none. Still a CSS/HTML chart (D31).
- splittr precedent: the person filter that stays sticky and scrolls only when the selected pill is
  clipped (`splittr/frontend/src/features/charts/ChartsTab.tsx`, `PersonFilter`), "tap again to
  show everyone" selection (same file, `MemberChart`), "Show as table" so colour is never the only
  key (same file, `ChartCard`; `splittr/DESIGN.md` §8). Differs: splittr draws with Recharts.

### A3. Category breakdown: composition and "vs usual" — **M, medium–high impact**

- One stacked 100 % bar at the top of the card (the month's composition at a glance), each segment
  tappable to its category, with the existing rows below as the legend.
- On each row, a thin tick on the track at the category's usual amount and a short signed change
  ("+12% wobec zwykłego") with an arrow icon, never colour alone. Needs the per-category usual in the
  overview response; the engine already computes category baselines for the spike insight.
- A sort toggle (kwota / zmiana) as a two-option segmented control.
- Long tails collapse after 6 rows with "Pokaż wszystkie (n)".
- splittr precedent: the donut drill-down by subcategory with a back chevron
  (`ChartsTab.tsx`, `CategoryChart`); the 48 px stacked capsule bar on the PNG card
  (`splittr/DESIGN.md` §9 item 4). A donut is not recommended here: the design system and plan 06
  prefer horizontal bars.

### A4. Category page — **S, medium impact**

Reuse A2's chart over the 12-month trend it already receives; add a share bar per merchant (as in
`category-breakdown`) so the merchant list reads as a breakdown, not a plain list.

### A5. Pace chart for the month in progress — **M, medium impact**

The headline already compares "spent so far" with "usual by this day" (day-of-month profile, plan 06
*Statistics*). Show it: a small cumulative line for this month against the usual profile, with
today's dot and the projection to month end. This is the one place a line chart earns its space.
A hand-made SVG `polyline` (≈ 100 lines, no axes beyond a baseline and the day markers) is enough;
ECharts is not needed. Needs the API to return the cumulative series and the profile (both are
computed already for the projection).

### A6. Insight cards that lead somewhere — **S, medium impact**

Make the whole card the link (today only the small action link is), with a press state. Optionally
a 6-month sparkline of the category the insight is about, with the flagged month marked; data from
the API.

### A7. Transactions list — **S–M, medium impact**

Sticky day headers with the day total; a month divider with the month total; filter and search in
query parameters (`?filter=review&q=…`) so Back and reload keep them; chips in one horizontally
scrolling row (they wrap today). splittr precedent: day headers that "stick beneath the collapsed
nav bar" with the day total (`splittr/DESIGN.md` §7.5), chips that "scroll in one row and never
wrap" (§7.2).

### A8. Merchant display names — **M, medium impact**

Show a cleaned merchant name (`Biedronka`, `Lidl`, `Orlen`) in lists, with the raw counterparty in
the sheet's bank details. The normalizer already produces the key (`biedronka`); a display name per
key (title-cased key, or a `displayName` in `global-rules.json` for known brands) is a backend
change. The list then fits a 360 px row without truncating the useful part.

---

## (b) PWA

### B1. Offline start that works — **M, high impact**

1. **Auth guard:** on a network error (status 0 or a service-worker 504), let the app in when the
   device has signed in before. Keep the last `Me` in `localStorage` (id, display name, role; no
   email if avoidable), show an "Offline – pokazuję ostatnio pobrane dane" banner, and re-check
   `/api/me` on `online` and on `visibilitychange`.
2. **Cache last-viewed reads** with an `ngsw` data group, `freshness` strategy (network first,
   cached copy after a 3 s timeout or when offline):
   `/api/me`, `/api/categories`, `/api/insights/**`, `/api/transactions?…` (first page only is
   enough), `maxSize` ≈ 100, `maxAge` 30 days. Writes stay online-only, and their buttons say so
   when offline.
3. **Privacy:** this puts bank-derived data in the device's Cache Storage. It is the user's own
   device and already shows the same data, but sign-out and account deletion must clear it
   (`caches.keys()` → delete the `ngsw:…:data:` caches) and the decision belongs in the log.

- Dependency: none (`@angular/service-worker` is already there).
- Why it matters more here than usual: the app is tailnet-only (D23), so on a phone "offline" also
  means "Tailscale is off".
- splittr precedent: offline-first everything (`splittr/AGENTS.md` invariant 1); pulls "on start, on
  reconnect and when the app becomes visible" (`splittr/SPEC.md` §5.1 item 5). Differs: splittr owns
  the data on the device (Dexie, outbox); here the server computes insights (D32), so offline is a
  read-only cache, not local-first. Copying Dexie would be a large rewrite for little gain.

### B2. Update flow — **S, high impact**

- Subscribe to `SwUpdate.versionUpdates`; on `VERSION_READY`, show the existing snackbar:
  "Dostępna nowa wersja" + "Odśwież", which calls `activateUpdate()` then reloads.
- `SwUpdate.unrecoverable` → reload once.
- `checkForUpdate()` when the app becomes visible (at most every 30 min); installed PWAs can stay
  open for days.
- Stale lazy chunk after a deploy (router `NavigationError` matching a dynamic-import failure) →
  one automatic reload, guarded by a `sessionStorage` cooldown.
- splittr precedent: no unconditional `skipWaiting`; a waiting worker is activated on request
  (`splittr/frontend/src/sw.ts`, top comment) and `reloadApp()` / `tryAutoReloadForChunkError()`
  with a 30 s cooldown (`splittr/frontend/src/lib/recovery.ts`). Angular's `SwUpdate` gives the
  same flow without Workbox.

### B3. Share a CSV into the app (Android) — **M, high impact for the core flow**

The import starts on a phone with a file downloaded from ING's site. Today that means: open the app,
Import, pick, browse Downloads. With a share target it is: tap the download → Share → Wydatki.

- Manifest `share_target`: `action: "/share-target"`, `method: POST`, `enctype:
  multipart/form-data`, `files: [{ name: "statement", accept: [".csv", "text/csv",
  "text/comma-separated-values", "application/vnd.ms-excel", "text/plain"] }]` (Android apps label
  CSVs inconsistently; the server still validates the file).
- `ngsw` can't take custom fetch handlers, so register a thin `sw.js` that handles
  `POST /share-target` (park the file in Cache Storage, `303` to `/import?shared=1`) and then
  `importScripts('./ngsw-worker.js')`. `ngsw`'s `onFetch` calls `respondWith` for every request
  (`node_modules/@angular/service-worker/ngsw-worker.js`, `Driver.onFetch`), so the share handler
  is registered first and calls `event.stopImmediatePropagation()` after its own `respondWith`;
  every other request falls through to `ngsw` untouched.
- The import page takes the parked file once and starts the upload through the normal `XHR` path,
  so the XSRF header and upload progress work as today. (Posting straight to the API would not:
  no XSRF header, and SameSite cookies on a share POST are not something to rely on.)
- `launch_handler: { client_mode: ["navigate-existing", "auto"] }` so sharing reuses the open window.
- iOS has no share target for web apps; the Files picker remains the iOS path.
- Desktop Chromium: `file_handlers` + `launchQueue` ("open with Wydatki" for `.csv`) is a small add
  on top once the import accepts a parked file. Low priority.
- splittr precedent: exactly this for receipt photos: `share_target` in
  `splittr/frontend/vite.config.ts`, the POST handler in `splittr/frontend/src/sw.ts`, and
  take-once storage in `splittr/frontend/src/lib/sharedReceipt.ts`.

### B4. Install and launch polish — **S, medium impact**

- **Manifest:** `shortcuts` (Import, Do sprawdzenia) for a long-press on the Android icon;
  `screenshots` (a few of `docs/screenshots/`, narrow form factor) for the richer Android install
  sheet; `launch_handler` (above); consider dropping `orientation: portrait` so tablets and
  foldables aren't locked.
- **iOS:** `apple-mobile-web-app-capable`/`mobile-web-app-capable`,
  `apple-mobile-web-app-status-bar-style: default`, `apple-mobile-web-app-title: Wydatki`, and
  light/dark `apple-touch-startup-image` splash screens (iOS shows white otherwise). These can be
  rendered by `npm run icons` alongside the existing icons.
- **Launch shell:** put the app mark on the paper background inside `<app-root>` in
  `src/index.html` (Angular replaces it on bootstrap), with a tiny inline style using the light/dark
  `--color-bg` values, so a cold start never flashes white.
- **Install helper:** on iOS Safari (not standalone), a dismissible card on the overview or account
  page: "Dodaj do ekranu początkowego: Udostępnij → Do ekranu początkowego". On Chromium, a button
  driven by `beforeinstallprompt`.
- splittr precedent: `splittr/frontend/index.html` (meta tags, splash images, inline launch shell),
  the `launchShell()` Vite plugin that reads the icon and `--bg` token so they can't drift
  (`splittr/frontend/vite.config.ts`), `splittr/frontend/src/components/InstallHelper.tsx`,
  `splittr/frontend/src/lib/platform.ts` (`isIOSSafari`, `isStandalone`). Differs: Angular has no
  Vite plugin hook in the default builder; a build-time script (like `scripts/generate-icons.mjs`)
  can write the launch shell instead.

### B5. Refresh when the app comes back — **S, medium impact**

Installed PWAs have no pull-to-refresh (Chrome disables it in standalone; iOS never had it). After
an import on the desktop, the phone shows stale numbers until relaunch. Refetch the current page's
data on `visibilitychange` → visible when it is older than a few minutes, and on `online`. A
pull-to-refresh gesture is optional on top (splittr has one:
`splittr/frontend/src/components/ui/PullToSync.tsx`, ~300 lines with rubber-banding; worth it only
after B5's automatic refresh exists).

### B6. Later: app badge — **S, low impact**

`navigator.setAppBadge(n)` with the "Do sprawdzenia" count after an import (Android, desktop; iOS
only with notification permission). splittr: `splittr/frontend/src/lib/badge.ts`. Push notifications
(e.g. "Nowy miesiąc: zaimportuj wyciąg") are possible from a tailnet-only server (it only makes
outbound calls to push services) but need VAPID keys, a subscription table and per-user scoping;
not worth it before the rest.

---

## (c) UI and UX

### C1. Bottom sheet that behaves like one — **M, high impact**

- Drag the grabber/header down to dismiss (distance or flick velocity), with the scrim fading.
- Android Back and Esc close the sheet first: `CloseWatcher` where available (Chromium 120+), Esc
  elsewhere. iOS has no Back button.
- Lock page scroll while open; focus trap; return focus to the row that opened it.
- Dim `theme-color` with the scrim so the status bar doesn't stay bright.
- Slide up/down (≈ 300 ms, `cubic-bezier(.32,.72,0,1)`), fade only under reduced motion.
- After a correction, the row updates with a brief highlight instead of silently.
- Build it once as `shared/ui/bottom-sheet` and move the transaction sheet onto it; the category
  picker's "Więcej…" and future pickers can use it too.
- splittr precedent: `splittr/frontend/src/components/ui/Sheet.tsx` (thresholds for dismiss/expand,
  rubber band, keyboard-aware positioning via `visualViewport`), `splittr/frontend/src/lib/
  closeWatcher.ts`, `splittr/frontend/src/lib/themeColor.ts`, scroll lock in
  `splittr/frontend/src/lib/chrome.ts`. **Don't** copy the receding-screen effect
  (`chrome.ts`, `freeze.ts`): it is iOS theatre that the Warm Paper "quiet interaction" principle
  doesn't ask for, and it is the most fragile part of splittr.

### C2. Press feedback — **S, medium impact**

A global, delayed press highlight (a `data-pressed` attribute set ~70 ms after touch, cancelled on a
10 px move or scroll) styled with a subtle `--color-bg`/`--color-accent-soft` fill. Avoids the
"every scroll flashes a row" problem of `:active`. splittr: `splittr/frontend/src/lib/press.ts`
(85 lines, framework-free, can be ported as is). Keep Warm Paper's restraint: no scale on rows; at
most 0.98 on buttons, none under reduced motion.

### C3. Transitions between screens — **S, medium impact**

`provideRouter(..., withViewTransitions())` with a cross-fade by default and a short push/pop slide
for overview → category → transactions (set a `data-vt` attribute from the navigation direction).
Give the amount a `view-transition-name` so the category amount morphs from its row into the
summary card. Skip under reduced motion. Within a page, Angular's `animate.enter`/`animate.leave`
(CSS classes, no `@angular/animations`) cover list items and the snackbar.
- splittr precedent: `splittr/frontend/src/lib/viewTransition.ts` — and its warning that iOS Safari
  *tabs* snapshot only above the toolbar, so it runs transitions only when installed. Use the same
  guard.

### C4. Skeletons instead of "Wczytywanie…" — **S, medium impact**

First load only (A1 removes reload flashes): grey blocks the size of the headline, amount, chart and
three rows, using `--color-border` at low opacity, no shimmer under reduced motion. Matches the
design system's "stable layout, subtle skeletons".

### C5. Top bar and back behaviour — **S, medium impact**

Replace the "Wróć do przeglądu" text links with a compact sticky top bar on sub-pages: a 44 px back
chevron and the page title, which appears as the large serif title scrolls away. Back uses
`Location.back()` when the previous entry is inside the app, else navigates to the parent (deep
links from a share or a shortcut still have somewhere to go). splittr precedent: collapsing large
title and "deep-linked screens get Groups underneath, so Back always lands on Groups"
(`splittr/DESIGN.md` §6.3).

### C6. Overview order and density — **S, medium impact**

Follow the design system's mobile order (*Responsive behavior*): total and comparison, the top
insight, the category breakdown, then the chart and the rest. Today the chart comes before the
insights, and on a 360 px phone the first insight is below the fold. Add the last few transactions
("Ostatnie") at the bottom with a link to the list. Give "Wszystkie płatności cykliczne" a home in
the upcoming-payments card header instead of a lone link.

### C7. Scroll restoration — **S, medium impact**

`withInMemoryScrolling({ scrollPositionRestoration: 'enabled' })` so Back restores the list position
and forward navigation starts at the top, with an exception for same-route query-parameter changes
(month switch, filters) so they keep the position. Combined with A7 (filters in the URL), returning
from a transaction's category page lands where the user was.

### C8. Review flow — **S, medium impact**

Pin "Zgadza się" and "Pomiń" in a band above the bottom nav (thumb zone), show progress as a thin
bar ("1 z 34"), animate the next card in, and offer Undo on the snackbar after each decision.
Optional: swipe right to accept, left to skip, with the buttons always available. Haptic tick on
Android (`navigator.vibrate(8)`). splittr precedent: "the commit is always last… pinned to the
bottom on a surface band" (`splittr/DESIGN.md` §7.11), haptics in
`splittr/frontend/src/lib/platform.ts` (`haptic`).

### C9. Smaller items — **S each**

- A theme switch (System / Jasny / Ciemny) on the account page; the tokens already support
  `data-theme`, there is just no control. Apply it before first paint with a tiny inline script, as
  splittr does (`splittr/frontend/index.html`, `splittr/frontend/src/lib/theme.ts`).
- `interactive-widget=resizes-content` in the viewport meta so the keyboard resizes the layout on
  Android (search field, invitations).
- Snackbar: pause the timer while touched, swipe to dismiss (`splittr/DESIGN.md` §7.13).
- A bundle check closer to splittr's: tighten `angular.json`'s initial budget from 500 kB to about
  400 kB (now 355 kB), so a chart library can't slip into the first paint unnoticed
  (`splittr/frontend/bundleBudget.ts` does the same with a gzip budget and a lazy-only list).

### What not to borrow from splittr

| splittr does | Why it doesn't fit here |
|---|---|
| `user-scalable=no` and a zoom lock (`splittr/frontend/src/lib/zoomLock.ts`) | Blocks low-vision users from zooming into amounts; this app has no keypad that needs it. Inputs are already 16 px, which is what prevents iOS focus zoom. |
| Positive/negative colours for balances (green/red) | Hard rule here: expenses are never "bad", never red. |
| iOS "Inset" look: system blue, glass tab bar, heavy motion, receding screens | Warm Paper Finance is quieter: thin borders, few shadows, 120–200 ms transitions, no glass. Borrow the *behaviours* (sheets, back, press), not the styling. |
| Recharts for every chart | D31: CSS bars and, at most, a hand-made SVG line. Recharts is React-only anyway. |
| Local-first Dexie with an outbox | Insights are computed on the server per request (D32); a read-only cache gives the offline value at a fraction of the cost. |
| A centre "+" Quick Add | Imports happen monthly, not several times a day; the share target (B3) is the fast path. |
| Custom back-swipe on installed iOS (`splittr/frontend/src/lib/swipeBack.ts`) | 238 lines of gesture code for one platform; iOS standalone does lack edge-swipe back, but a visible back chevron (C5) covers it. Revisit only if it is missed in daily use. |

---

## Prioritised shortlist

| # | Item | Area | Effort | Impact | New dependency | splittr precedent |
|---|---|---|---|---|---|---|
| 1 | A1 keep content while loading, `replaceUrl` for months | a | S | High | – | DESIGN §1.5 |
| 2 | B2 update prompt + chunk recovery | b | S | High | – | `sw.ts`, `lib/recovery.ts` |
| 3 | A2 stable scrollable month chart, callout, animated bars (+ history API) | a | M | High | – | `ChartsTab.tsx` |
| 4 | B1 offline start + cached reads, cleared on sign-out | b | M | High | – | AGENTS inv. 1, SPEC §5.1 |
| 5 | C1 bottom sheet (drag, Back, scroll lock, theme-color) | c | M | High | – | `Sheet.tsx`, `closeWatcher.ts`, `themeColor.ts` |
| 6 | B3 Android share target for CSV | b | M | High | – | `vite.config.ts`, `sw.ts`, `sharedReceipt.ts` |
| 7 | C3 view transitions, C2 press feedback | c | S | Medium | – | `viewTransition.ts`, `press.ts` |
| 8 | C6 overview order, C4 skeletons, C7 scroll restoration | c | S | Medium | – | DESIGN §6.3 |
| 9 | A3 category composition + vs usual (API: per-category usual) | a | M | Medium–high | – | `ChartsTab.tsx` (category) |
| 10 | B4 manifest/iOS/launch shell/install helper, B5 refresh on visible | b | S | Medium | – | `index.html`, `InstallHelper.tsx` |
| 11 | A7 transactions (URL state, day totals, sticky headers), A8 merchant names | c | S–M | Medium | – | DESIGN §7.2, §7.5 |
| 12 | A5 pace chart (hand-made SVG), A6 insight cards, A4 category page | a | M | Medium | – | – |
| 13 | C8 review flow, C9 small items, B6 badge | c | S | Low–medium | – | DESIGN §7.11, `badge.ts` |

Items 1–2 are a day's work together and remove the worst of the "nothing responds" feeling on their
own; they don't depend on anything else.

---

## Proposed implementation plans (outlines only)

Numbering continues after plan 09. Each would follow the usual shape (goal, tasks, acceptance,
open questions) when written.

### 10 · Interactive charts and in-place navigation

**Goal:** every chart responds where it is tapped, and months change without the page moving.
**Depends on:** 06.

- `loadOn` keeps stale data with a `refreshing` flag; pages render a refreshing state, not a blank.
- Month changes use `replaceUrl`; same-route query changes keep the scroll position.
- API: the full monthly history once (`/api/insights/history` or a field on the overview) and the
  per-category usual amount; route isolation tests for anything new.
- `month-bars` v2: fixed window, horizontal scroll with snap, in-place selection, callout with the
  change vs usual and a link to the transactions, partial month as spent + projection, scaleY
  transitions, keyboard selection.
- Category breakdown v2: composition bar, usual tick and signed change per row, sort, collapse.
- Category page on the same chart over 12 months; merchant share bars.
- Swipe to change month on the overview header.
- Acceptance: tapping a bar at 360 px never blanks the page, never moves the bars, keeps the scroll
  position; Back leaves the overview in one step; Playwright test with a delayed API; reduced
  motion has no movement; the styleguide shows the new states.

### 11 · PWA robustness: offline, updates, share target

**Goal:** the installed app opens anywhere, updates visibly, and takes a CSV from the share sheet.
**Depends on:** 05.

- Auth guard tolerant of network errors; last `Me` remembered; offline banner.
- `ngsw` data group for read endpoints (freshness, 3 s timeout); cleared on sign-out and deletion.
- `SwUpdate` flow through the snackbar; `unrecoverable`; checks on visibility; chunk-error reload
  with a cooldown.
- Custom `sw.js` wrapping `ngsw-worker.js`; `share_target` + `launch_handler`; the import page
  takes a parked file once.
- Manifest shortcuts and screenshots; iOS meta tags and splash images from `npm run icons`; launch
  shell in `index.html`; install helper (iOS card, Chromium button).
- Refetch on `visibilitychange`/`online` when data is older than a few minutes.
- Acceptance: Playwright on the production build: offline cold start shows the last overview;
  a new build triggers the update snackbar; a simulated share POST lands on Import with the file;
  manual check on a real Android and iPhone over Tailscale.

### 12 · Native-feel interactions

**Goal:** sheets, back, presses and screen changes feel like an app, within Warm Paper's restraint.
**Depends on:** – (C1 benefits from 10's refreshing state for in-place row updates).

- `shared/ui/bottom-sheet`: drag to dismiss, CloseWatcher/Esc, scroll lock, focus trap and return,
  theme-color dimming, reduced-motion fade; the transaction sheet moves onto it.
- Global press feedback (port of splittr's `press.ts`), styled with tokens.
- Router view transitions with push/pop direction, amount morph, iOS-tab guard; `animate.enter` for
  list inserts and the snackbar.
- Compact sticky top bar with history-aware back on sub-pages.
- Motion tokens for sheets (`--duration-sheet`, `--ease-sheet`) added to `_tokens.scss` and the
  design system's *Motion* section.
- Acceptance: Android Back closes an open sheet and nothing else; no row flashes while scrolling;
  everything usable by keyboard; e2e at 390 px in light and dark.

### 13 · Screens polish

**Goal:** the everyday screens read faster on a phone.
**Depends on:** 10 (overview order uses its chart), 12 (review uses the sheet and press feedback).

- Overview order per the design system, skeleton first load, recent transactions section.
- Transactions: filter/search in the URL, sticky day headers with totals, month dividers, chips in
  one scrolling row.
- Merchant display names (backend: display name per merchant key; UI: lists use it, the sheet keeps
  the raw text).
- Review: pinned actions, progress bar, Undo, optional swipe, haptic tick.
- Pace chart (hand-made SVG) on the overview for the month in progress; insight cards as whole-card
  links with an optional sparkline.
- Theme switch on the account page; `interactive-widget` viewport; snackbar touch/swipe; tighter
  initial bundle budget.

---

## Decisions to revisit

| Decision | Proposal |
|---|---|
| **D31** (CSS bar charts, ECharts deferred) | Keep, and amend: "plus one hand-made SVG line chart (the month's pace) if plan 13 does it; ECharts stays deferred". Every item above works without a chart library. ECharts would only return for something like zoomable multi-year series or dense multi-series lines, none of which is proposed. Whatever is added must stay out of the initial bundle (lazy route chunk). |
| **D9** (PWA, not native) | Unchanged, but record what "PWA" now means: offline read cache, visible updates, Android share target, iOS install helper. |
| New: offline cache of bank-derived data | Record that last-viewed API reads are cached in the device's Cache Storage via `ngsw` data groups, cleared on sign-out and account deletion; writes stay online-only. The trade-off (data at rest on the phone, which already shows it) should be explicit next to D16/D19. |
| New: custom service worker wrapper | Record that `sw.js` wraps `ngsw-worker.js` only to add the share-target POST handler, and that nothing else goes in it. |
| **D13** (no component library) | Keep. The sheet, press feedback and transitions are a few hundred lines of our own code; Angular CDK would add overlay/drag machinery we don't need. |
| Plan 06 *Decided*: "Monthly only, no weekly view" | Keep; the pace chart (A5) shows within-month movement without a weekly view. |
| `docs/design-system.md` *Motion* | Add sheet motion tokens and the press-state rule (no scale on rows) when plan 12 lands. |
