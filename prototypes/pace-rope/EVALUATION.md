# Lina tempa (pace rope): evaluation

A throwaway prototype of the day-of-month pace profile (D26, plan 06) as a physical object: this
month's cumulative spending is a rope pinned along the actual line up to "today" (15.10.2026 in the
fake history); the usual month (median cumulative spending by day over up to six previous complete
months) is a row of pegs every three days. Pull the rope's loose end to the right: it reels out and
drapes over the pegs after today, which rise to "the usual rest of the month, hung from today's
point". The end sits at the projection for the day under the finger. Let go and it reels back
into a short loose tail. The arrows switch to past months, where the rope is pinned along the whole
month.

- `index.html`: the page (plain JS, about 620 lines of script, of which about 270 are the physics with comments).
- `build_data.py`: reads `test-data/fake_ing_history.labels.csv` (FAKE), writes `data.js`.
- `fonts/`: the Inter and Source Serif 4 woff2 files from the same `@fontsource-variable`
  packages the frontend bundles (latin + latin-ext), with their licences. No CDN or third-party
  requests.
- `screenshots/`: 390×844 at 2×, light/dark, reduced motion on/off, at rest/pulled/released,
  a past month and the list view.

## How the numbers are computed

All in JS from the embedded daily sums (in grosze, as integers):

- **Spent so far**: the cumulative sum to today.
- **Usual by day d**: the median, across the baseline months, of each month's cumulative spending
  by day d (a shorter month counts as complete at its last day). Needs ≥ 3 months, as in the
  backend's `InsightStatistics.Baseline`.
- **Projection to day d**: spent so far + (usual by d − usual by today). The brief asked for this
  "current spending + usual remaining" form. **It differs from the backend's `PaceRule`**, which
  divides by the usual *share* spent by today (`soFar / share`). For October: this gives
  5 029,41 zł; the share form scales the remaining spending down with this month's lower pace.
  Pick one before shipping; the additive form is the one the rope can actually show (the rope's
  shape *is* the additive usual remainder).
- The rope's position is decoration only: the shown amounts come from the formulas above, never
  from particle coordinates.

## Physics

Verlet chain of 3 particles per day; particles up to today are pinned on the actual line, the rest
are free. Gravity, heavy damping (0.93 per step), 40 constraint iterations, and pegs that act as
posts the rope always lies on top of (pushed up gradually, so a rising peg lifts the rope rather
than snapping it). Every contact keeps only 10% of the velocity: paper friction. The free part's
segment length eases (exponentially, no overshoot) between "reeled out to the finger" and "a 24 px
tail".

Measured in Chromium (Playwright, 390×844, touch emulation):

| Check | Result |
| --- | --- |
| Frames before any touch | 0 (the initial state is settled synchronously) |
| Loop after release | stops by itself after ~1.9–2.0 s (threshold: < 0.08 px per step for 12 steps); 0 frames in the following second. A 4 s hard cap is a safety net and is not hit. |
| Held still | the loop sleeps too; the finger wakes it |
| Hidden tab | rAF cancelled; only an interrupted animation resumes |
| Reduced motion | 0 frames; each drag event solves to equilibrium synchronously; release jumps to the rest state |
| Cost | ~0.6 ms per physics step + SVG update with 4× CPU throttling |
| Horizontal overflow at 390 px | none |

Visually the release settles in about a second; the remaining second is sub-pixel creep before the
threshold is met. The motion is a reel-in, not a spring: there is no visible overshoot.

## Rule by rule against `docs/design-system.md`

| Rule | Verdict |
| --- | --- |
| Paper, not decoration; cards subtly lighter | Fits. One card on the canvas, thin border, no shadow. |
| Editorial serif only for rare headings | Fits. The month name is the only serif. |
| Amounts in Inter with tabular numerals | Fits. Figures, list and the drag tag are Inter `tabular-nums`. |
| Data comes first; scannable | **Partly.** The three figures above the chart carry the numbers; the rope adds nothing you can read faster than the existing month bars' dashed "usual" line and projection outline. The pegs are a sparse sample (every 3 days), so the usual line is coarser than a line would be. |
| Neutral relationship with money; no red | Fits. Charcoal ink and gray pegs only; comparison worded "↓ O 10% mniej niż zwykle", with an arrow, not colour. |
| Quiet interaction, restrained motion (120–200 ms) | **Fights it.** A rope that swings and reels for ~1 s is more motion than anything in the app (sheets are 320 ms). It is damped and stops dead, but it is still the loudest thing on the screen while it moves. At rest it is very quiet. |
| Never colour alone | Fits. Rope vs pegs differ in shape (solid line vs dots), and both are labelled directly ("ten miesiąc", "zwykle", "dziś"). |
| Charts: thin lines, faint grid, minimal axes, zero baseline | Fits. Grid in `--chart-grid`, zero line is the "desk", day ticks 1/10/20/end. |
| Show numbers, not methodology | Fits in the card (label/value pairs). The footnote explaining the median is prototype-only and would go. |
| Touch targets ≥ 44 px, nothing hover-only | Fits. The handle's hit circle is 48 px; buttons are 44 px. |
| Tokens only | Fits, with one exception: chart text is 11 px (between `--text-meta` 12 px and nothing smaller), same as a dense chart would need; would be `--text-meta` in the app. |
| Dark ("lamp-lit paper") | Fits; same tokens, rope turns to `--color-ink` (cream). |
| Usage proportions (≤ 5% accent) | Fits; no accent colour used at all. |
| Category colours `--chart-1..6` | Only `--chart-6` (the gray the month bars use) for the pegs: the pace view has one series and categories would add noise. |

## Risks

- **Discoverability.** Nothing about a short tail hanging under today's point says "pull me". It
  needs the hint sentence, which the design system would rather not have ("a sentence is for
  something the user must act on"). Most people will never find the gesture; the numbers it
  reveals (the projection) are already in the header without it.
- **Gesture conflict.** The handle uses `touch-action: none`; the rest of the chart pans
  vertically. A horizontal drag near the handle inside a scrolling page, or next to the iOS
  swipe-back edge (plan 10), may fight the page.
- **Accessibility.** The handle is a keyboard slider (arrows, Home/End, Esc) with an
  `aria-valuetext` of the projection; the chart has a text description and a list toggle with the
  same numbers. Screen-reader users get the numbers, not the metaphor, which is fine.
- **Honesty.** A rope suggests a continuous physical forecast, but the projection is a single
  median-based estimate with no spread. The sag between pegs is pure decoration and could be read
  as "spending dips here".
- **Performance.** Cheap (well under 1 ms per frame on a throttled CPU, ~100 particles, one SVG
  path). Battery is not a concern because the loop stops.
- **Edge cases.** Months without 3 baseline months have no pegs and no handle. A month far ahead of
  usual would put the pegs below the pinned point; the rope then hangs down onto them, which still
  reads correctly.

## Fit score: 5/10

It looks like the app at rest (ink on paper, one quiet line), and the physics is well behaved. But
the interaction is a toy on top of numbers the header already shows, it needs instructional text to
be found, and while it moves it is the loudest motion in an app whose motion rules are 120–200 ms.

## What shipping it would take

- A `PaceRope` standalone component in `src/frontend/src/app/shared/ui/pace-rope.ts` (~400 lines:
  SVG template, signals for the model, the physics as a plain TS class in
  `shared/ui/pace-rope.physics.ts` with Vitest tests for settling and the sleep threshold), shown
  on the month detail under the month bars.
- An endpoint or an extension of the overview response with the usual cumulative curve
  (`usual[d]` for every day): the backend has `ShareByDay` for one day only. Plus a decision on the
  projection formula (see above) and a decision-log entry.
- i18n keys for every string, `pl-PL` formatting through the existing money/date pipes,
  `prefersReducedMotion()` and `haptic.tick()` from `shared/platform.ts` on grab, and an e2e check
  that the loop stops.
- Rough size: 2–3 days including tests.

## What I'd change

- Drop the gesture and keep the **static** picture: the actual line, the pegs, and the usual
  remainder drawn from today's point as a faint dashed continuation ending at the projection.
  That is most of the insight with none of the discoverability or motion cost, and it extends the
  month bars' "usual" line naturally.
- If the gesture stays: start with the rope already reeled out to the month's end (so the
  projection is visible), let the user pull it back to "today", and drop the hint text.
- Replace 3-day pegs with a thin usual line plus pegs only where the usual curve jumps (rent,
  bills), so they carry meaning instead of sampling.
