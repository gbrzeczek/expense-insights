# Biurko sortowania: evaluation

A throwaway prototype of "Do sprawdzenia" as a desk: review items are paper receipts, categories
are trays around the edges, and you flick or drag a receipt into a tray. Open `index.html`
directly in a browser (no server needed). Long press a receipt (or focus it and press Enter) for
the sheet with the category list, split, reimbursement and merchant rule. "Lista" switches to a
plain list with the same numbers.

## Data: what is real and what is mocked

- Transactions come from the **fake** export `test-data/fake_ing.csv` + `fake_ing.labels.csv`,
  read by `build_data.py` (Windows-1250, `;`, preamble skipped, rows zipped with the labels) into
  `data.js`. Own transfers, investments and all income are excluded. The queue holds the 24
  newest expenses, at most two per merchant.
- **The suggestions and confidences are invented**, not produced by the classifier. The fake
  data's real review queue would be nearly empty, so the script deals a fixed mix: 8 sure
  (0.88–0.97), 6 likely with a weak runner-up (0.62–0.78), 5 ambiguous pairs (two guesses within
  0.07 of each other), 2 fairly confident wrong guesses (0.56–0.64, the right one ~0.3) and 3
  unknown local shops with no suggestion. Each suggestion is labelled tier A (rule) or C
  (similar description) at random.
- Trays: the nine most frequent expense categories in the file, most frequent first (top row,
  then sides, then bottom), plus "Więcej…" for the other five. Tray order is by frequency, not
  per user.
- All amounts, sums and counts are computed in the page from the embedded strings (integer
  grosze), formatted `1 234,56 zł` / `28.10.2026`, with a typographic minus.

## How the physics works (≈130 lines of plain JS in `index.html`)

- Sliding uses Coulomb friction (1100 px/s²) plus light drag, so a receipt decelerates like paper
  and stops dead rather than drifting. Friction never reverses the motion.
- Spin comes from where you grab: the release velocity at the grab point off the centre (r × v)
  sets the angular velocity, which friction removes quickly, very quickly once sliding stops.
- Magnets: each suggested tray pulls with `2600 · confidence² / (1 + (d/360)²)` px/s². At 0.9+
  that beats friction across the desk, so a nudge of a few pixels is enough. At ~0.7 it wins only
  within ~150 px of the tray. At 0.45 it never beats friction: it only bends a flick between the
  two candidate trays and leaves the choice to you. Magnets act only after you release a receipt.
  An untouched receipt never moves.
- A tray catches a receipt when its centre crosses the tray. The rim takes 75% of the momentum,
  then a spring (ζ = 0.8, ~1.5% overshoot) pulls it in, straightens it and shrinks it in about 0.7 s.
- The rAF loop runs only while something moves, stops when every body is still, and is cancelled
  in a hidden tab. Dragging draws on pointer events, so there are no frames while you hold a receipt.
- Reduced motion: the same simulation runs to the end synchronously and only the result is drawn,
  so outcomes don't change and nothing animates. The sheet and toast transitions are off too.

Measured with `check.mjs` (Chromium, 390×844, touch emulation, dpr 2):

| Interaction | Time until still | Frames in the following second |
| --- | --- | --- |
| Nudge (30 px) on a sure guess, carried by the magnet into the tray | ~1.45 s | 0 |
| Hard flick to a side tray | ~0.73 s | 0 |
| Undo (spring back out of the tray) | ~0.68 s | 0 |
| The same with reduced motion | < 10 ms, 0 frames drawn | 0 |

No console errors and no network requests other than local files in any of the four modes (light,
dark, each with and without reduced motion).

## Rule by rule against `docs/design-system.md`

| Rule | Verdict |
| --- | --- |
| Tokens only; light + lamp-lit dark; `prefers-color-scheme` + toggle | **Fits.** The tokens are copied verbatim from `_tokens.scss`; there are no other colours. |
| Fonts: Inter for everything, serif at most once | **Fits.** Self-hosted Fontsource files; the serif is used only for the page title. |
| Cards: 12 px radius, 1 px border, barely any shadow | **Fits.** Shadow (`--shadow-overlay`) appears only while a receipt is lifted under the finger. No desk texture. |
| "Paper, not beige decoration" / "No decorative physical texture behind financial data" | **Mostly fits.** No texture, but the whole screen is a metaphor. The dashed trays are decoration that carries a function. |
| Principle 6, "Quiet interaction… restrained motion"; transitions 120–200 ms | **Fights it.** Skidding, spinning and a 0.7–1.5 s settle are much more motion than anything else in the app (its longest is the 320 ms sheet). It stays calm (no bounce, no overshoot you can see), but it is theatre in a product that avoids theatre. |
| Principle 4, "Data comes first"; "Huge empty areas" in *What to avoid* | **Fights it.** At 390×844 about 70% of the desk is tray outlines and empty paper. You see one receipt fully, with two half-hidden behind it. The current review page shows the same item with more context (the reason line) and the alternatives in less space. |
| Transaction row: sign, not colour; no red | **Fits.** A typographic minus and neutral ink. Nothing is coloured by direction. |
| Principle 7, never colour alone | **Fits.** Every tray has its name in text, and the colour bar is secondary. With 10 trays and 6 chart hues, colours repeat (Spożywcze and Rachunki are both olive), which is acceptable only because the text carries the meaning. |
| Suggestion shown in text, not only motion | **Fits.** Each receipt reads "Pewnie: X", "Raczej: X", "X czy Y?" or "Bez podpowiedzi". Pulled trays get a solid outline while the receipt moves. |
| "Show numbers, not methodology" | **Borderline.** The sheet shows confidences ("70%") and the tier ("reguła", "podobny opis"). That helps when testing the prototype but is methodology; the app shouldn't show it. |
| Voice: calm, neutral | **Fits.** Short label/value text, no praise or scolding. |
| Touch targets ≥ 44 px, nothing hover-only | **Fits.** Trays are 64 px or more, chips and buttons 44 px. |
| Accessibility | **Partial.** Receipts are focusable buttons with a full label, Enter opens the sheet, and the sheet sorts with animation. The list view is a real alternative. But the gesture itself has no non-pointer equivalent on the desk, the counters live-update only through `aria-live` on the header, and the desk would be confusing with a screen reader (absolutely positioned buttons in no reading order). |

## Risks

- **Throughput.** The review queue is a chore to finish quickly. The existing page needs one tap
  ("Zgadza się") for a correct guess. The desk needs a flick, a ~1 s animation and attention on
  where the next receipt lands. For a sure guess the magnet makes it fast and pleasant; for the
  rest, aiming at one of ten targets is slower than tapping a chip, and a mis-flick needs undo.
- **Discoverability.** Nothing tells you that receipts can be flicked except the hint line; the
  long press is invisible. Users who don't read the hint won't find the sheet.
- **Magnets can feel like the app deciding.** A sure guess flies to its tray even after a tiny
  sideways nudge. That's the point, but a wrong sure guess (the classifier will produce some)
  sorts the receipt wrong in one careless motion. The toast's undo is the only safety net.
- **Performance.** Cheap: at most four DOM elements are transformed per frame, the loop stops at
  rest, and there is no layout work in the loop. It should hold 60 fps on a mid-range phone, but I
  only measured it in desktop Chromium with touch emulation, not on a real device.
- **Layout fragility.** The tray grid assumes a tall phone. Below ~600 px of desk height (landscape,
  small phones, keyboard open) the side trays get short and the receipt covers them. Long
  category names need hand-made short names and soft hyphens (Chromium has no Polish
  hyphenation).
- **Backend gap.** The magnet needs a confidence per suggestion. Today an item has one
  `confidence` for its own guess, and `TransactionDetail.suggestions` is a bare `string[]`.

## Fit score: 5 / 10

It looks like the app (tokens, paper cards, typography, neutral voice) and the physics is calm by
physics standards. But it argues with two core rules: restrained motion and data first. It is
a nice toy for the first ten receipts and a slower tool for the next hundred.

## What shipping it in the Angular app would take

- `features/transactions/review-desk/` (`review-desk.ts/.html/.scss`) as a second mode of the
  review page, not a replacement, plus a pure, unit-tested `desk-physics.ts` (bodies, friction,
  magnets, spring, sleep) of about 200 lines. Reuse `BottomSheet`, `CategoryPicker`,
  `CorrectionFeedback` (its announce + apply-to-all already covers the toast and undo) and the
  money/date pipes. i18n keys under `review.desk.*`.
- The API: per-suggestion confidences in `TransactionDetail` (or in the review list item, so the
  three visible receipts don't each need a detail call), and the tray order from the user's own
  category usage.
- Tests: physics unit tests (it stops, friction never reverses, the magnet threshold by
  confidence), a Playwright test that flicks a receipt at 390×844 and checks the loop stops.
- Roughly 3–5 days including the API change and polish. Most of the effort is in edge cases
  (resize mid-flight, undo while another receipt is moving, apply-to-all removing receipts that
  are on the desk).

## What I'd change

1. Don't ship the desk as the review screen. Take the one idea that works, a **confidence-scaled
   magnet**, into the existing card: swipe the card up to confirm, where a sure guess needs a
   short swipe and an ambiguous one makes you pick a chip. That brings the speed for good guesses
   without a screen of trays.
2. If the desk survives: fewer trays (the suggested two or three plus the top four, rearranged for
   each receipt so the candidates sit next to each other), no spin, and the catch spring
   shortened to ~400 ms.
3. Hide the confidences and tiers. Show "Pewnie / Raczej / X czy Y?" only.
4. Make the safety net stronger for sure guesses: a magnet-driven sort should land in a
   "do potwierdzenia" state for a moment, or at least keep the undo toast up longer.
