# Mobil: evaluation

A throwaway prototype. The selected month's spending hangs as a Calder-style mobile. Each beam
balances by torque, each shape's area is proportional to its category's spending, and a long press
or a fast stroke across a thread snips a category as a what-if.

Open `index.html` through any static server (`python3 -m http.server` in this folder). Fonts are
local, so `file://` may block them. Data comes from `build_data.py`, which reads the fake
`test-data/fake_ing_history.csv` and its labels: 25 months, own transfers, investments and income
excluded, and refunds offsetting the merchant's usual category as in `SpendingLedger`.
`check.js` is the Playwright check that produced `screenshots/`.

## Verdict

**Fit: 4/10.** It is the most beautiful thing in the repo and the least useful. The mobile is
calm, warm and quiet, and it settles completely, so it doesn't feel like a toy. But a mobile turns
a ranked list of amounts into a puzzle of areas, and people judge areas badly. Each number sits
behind a tap. The snip what-if is the one idea worth keeping, and it works just as well as a
checkbox in a list. I'd ship it, if at all, as an occasional "month at a glance" easter egg, not
as the category breakdown.

## Rule by rule against `docs/design-system.md`

| Rule | Verdict |
| --- | --- |
| Paper, not decoration; 75–85% neutral | **Fits.** Surface card, charcoal hairline threads, flat fills. The colour share is low. |
| Tokens only, light + dark | **Fits.** Everything uses `tokens.css`, generated from `_tokens.scss`. Dark "lamp-lit paper" works well: the threads become cream lines. The only raw values are the physics numbers and the sheet easing, which the plan 10 note specifies. |
| Serif only for rare headings | **Fits.** One serif heading (the month). Every amount is Inter with tabular numerals. |
| Data comes first; scannable | **Fights it.** You can't read a value from the mobile. Areas are hard to compare, especially teardrop against half-moon. Ranking needs the list view. "Decorative charts without axis context" is on the avoid list, and this is close to one. |
| Never colour alone | **Partly.** There are 14 categories but only 6 colours, so each category gets a colour plus one of 5 shapes (unique pairs, same `colorIndex` rule as the app). Shape plus colour is still a key you have to learn. There are no direct labels on the mobile, which breaks "every bar and dot also has a direct text label". |
| Expenses never red; neutral wording | **Fits.** The what-if reads "o 995,34 zł mniej (20%) niż wszystkie 5 074,86 zł", with no judgement. |
| Show numbers, not methodology | **Fits.** The summary is label + amount + one line. A footnote says the physics computes nothing. |
| Quiet interaction, 120–200 ms motion | **Mixed.** The physics settles in about 1.1–1.2 s after a release, and a snip takes about 1.1 s including the fall. That's damped (ζ 0.9 / 0.85, barely any overshoot), but it is more motion than the system otherwise allows. It only moves when touched. |
| Reduced motion | **Fits.** It shows the settled state directly. Snips and restores jump to the new balance, and the rAF loop never starts (0 frames measured). |
| Touch ≥ 44 px, nothing hover-only | **Mostly.** Every control is 44 px. Small shapes have a 22 px radius hit area (nearest piece wins), but in a dense cluster the nearest piece can be the wrong one. |
| Mobile-first, 360–390 px | **Fits.** No horizontal overflow at 390 px. One layout scale is shared by all months, so a heavier month really looks heavier. The worst month still fits the stage. |
| Accessible | **Partly.** The pieces are focusable buttons with "name: amount" labels (Enter opens details, Delete snips), and they have a focus ring. The list view is a real table, and its checkboxes run the same what-if. Screen-reader users get nothing from the mobile itself. |

## Measured (Chromium, 390×844, touch emulation, DPR 2)

- At rest after load: 0 frames. Idle after settling: 0 frames in 600 ms. The loop stops by itself.
- A swirl across the mobile (450 ms) settles 1.7 s after the stroke began. A snip settles 1.1 s
  after the cut (the piece falls out of the stage). A desktop mouse drag behaves the same.
- The loop pauses on `visibilitychange` and resumes only if it hadn't settled.
- No console errors and no third-party requests, in light, dark, reduced and full motion.
- Amounts are integers (grosze) from the data script. The what-if is `total − sum(removed)` in JS
  and never reads the physics.

## Risks

- **Discoverability.** Long press and swipe-to-cut are invisible gestures. The hint line and the
  sheet's "Odetnij" button carry the feature. Without them, nobody would find it.
- **Accidental cuts.** A fast swirl can cross a thread (above 1100 units/s) and snip it. That is
  reversible, but surprising. In the real app I'd drop swipe-to-cut and keep long press + button.
- **Scroll trap.** The stage uses `touch-action: none`, so a vertical swipe on the mobile doesn't
  scroll the page. At 844 px the page barely needs to scroll, but on a 640 px phone it would.
- **Performance.** About 25 SVG attribute writes per node per frame at 240 Hz substeps, with
  around 20–25 nodes. That's trivial on desktop. On a mid-range Android it should hold 60 fps,
  because the loop only runs for about 1–2 s after a touch and then stops. Untested on a real
  device.
- **Layout stability.** The tree shape depends on the amounts (prefix splits plus a drop search),
  so two adjacent months can look completely different. That's fine for art, poor for comparing
  months.
- **Subcategories** are not implemented. The fake data has none (they're user-owned in
  `Category.ParentId`). A second level would make the mobile deeper and harder still to read.
- **Sheet over the stage.** The bottom sheet can cover the piece you tapped (it is highlighted
  with a ring, but hidden behind the sheet when it hangs low).

## What shipping it in the Angular app would take

- `shared/ui/budget-mobile/`: a standalone `OnPush` component taking
  `{ name, amount, colorIndex }[]` plus a `removed` signal. The layout (~150 lines), physics
  (~150), SVG rendering (~100) and pointer handling (~120) would move over almost unchanged as
  plain TS. The shapes would become part of the insight-mark vocabulary.
- A host on the overview or category page, with the existing `CategoryBreakdown` as the list
  alternative (it already has the numbers). The what-if total would be computed in the component
  from the same amounts, using `formatMoney`.
- Transloco keys for the roughly 12 strings, the bottom sheet via `shared/ui/bottom-sheet.ts`,
  and haptics via `shared/platform.ts`.
- Tests: the layout's torque balance (`aL·W_L = aR·W_R`), what-if sums, "loop stops" (fake
  rAF), and reduced motion.
- Rough size: 2–3 days, mostly polish (hit testing in clusters, sheet placement, i18n, tests).

## What I'd change

1. Make it a secondary view, with `CategoryBreakdown` as the primary. Even better, keep only the
   what-if: checkboxes in the breakdown that recompute the total do 90% of the job.
2. Label the 2–3 largest pieces directly with name + amount, so the mobile shows numbers at rest.
3. Drop swipe-to-cut. Add an "Odetnij" mode toggle if the gesture matters.
4. Keep the tree shape stable across months (fixed order by category, not by amount), so the eye
   can compare.
