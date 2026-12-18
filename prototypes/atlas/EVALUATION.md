# Atlas kupców: evaluation

A throwaway prototype. Every merchant is a charcoal ink dot on the paper canvas, sized by
spending; springs tie it to its five most similar merchants; each category is a soft, labelled
well. Drag a dot into another well to correct its category.

**Fit score: 5/10.** It looks like the app and behaves calmly, but the map mostly redraws the
classification the user already has, and its most interesting promise (mislabelled merchants
showing themselves) doesn't hold with the similarity we can compute today.

## What was built

Private artifact (only the owner can open it until it's shared):
https://claude.ai/artifact/6pc18TudpWdhYpCrQwgTjR

| | |
|---|---|
| Page | `index.html` (inline CSS + JS, ~930 lines; physics ~130 of them), `data.js`, `fonts/` (Inter + Source Serif 4 woff2 from the same `@fontsource-variable` packages the frontend bundles, Latin + Latin Extended, OFL licences included) |
| Data | `build_data.py` reads `test-data/fake_ing_history.csv` + labels, keeps the last 12 months (29.10.2025 – 28.10.2026) of spending, excludes own transfers, investments and income categories, groups rows by a Python port of `MerchantNormalizer.ForCounterparty` (plus the BLIK shop-domain hint). 38 merchants, 14 categories, 64 528,82 zł. Amounts are integer grosze; all sums, shares and averages are computed in JS. |
| Seeded mistakes | Orlen is put in *Spożywcze* (label: *Transport*) and Doci in *Subskrypcje* (label: *Zdrowie*). |
| Similarity | **Character trigrams** (pg_trgm style: words padded with two spaces in front and one behind, Jaccard on the trigram sets) on the merchant keys, blended `0.55 × trigram + 0.45 × same category`. The embedding model couldn't be used: there is no .NET SDK in this environment and `huggingface.co` is blocked by the network policy, so neither the Eval tool nor the embedder could run. |
| Physics | Own code, no libraries: semi-implicit Euler at a fixed 60 Hz step, springs (rest length and stiffness from similarity), weak 1/d repulsion on a uniform grid, a stiff contact force, a linear well pull, viscous damping just under critical, and **dry friction** (150 px/s²) so crowded clusters stop instead of creeping. Mass grows with spending. |
| Rest | The rAF loop stops when no dot moves faster than 6 px/s for 8 frames (with a 2.5 s safety cap that was never hit in the final runs). Paused while the tab is hidden, resumed on return. Under `prefers-reduced-motion` there is no loop at all: the layout is solved synchronously and drawn once. The initial layout is solved before the first paint, so nothing moves until the user touches something. |
| Interaction | Tap a dot → bottom sheet (name, category, total, count, average, share, period, merchant key, and a category `<select>`, the non-gesture way to reclassify). Drag a dot → its springs stretch and its neighbours follow; drop it in another well → the well highlights while hovering, the dot locks in, `navigator.vibrate(10)`, a row in *Poprawki* (with *Cofnij*). Pan on empty paper, pinch or wheel to zoom, *Wyśrodkuj* to reset. Threshold slider snaps weak springs with a short recoil of both ends and a vibrate. *Mapa / Lista* toggle shows the same numbers as a plain list. Light, dark and a manual theme toggle. |

### Measured (Chromium, Playwright, 390×844, touch emulation)

| Check | Result |
|---|---|
| Frames rendered on load (both motion settings) | 0 |
| Loop running 3 s after dropping Orlen in *Transport* | no; at rest **~1.65 s** after release (this includes the dot gliding from the drop point to the well centre and the 350 ms snap cue) |
| Threshold 0,20 → 0,50 | at rest after **~1.0 s** |
| Frames while idle (500 ms window after rest) | 0 |
| Reduced motion: rAF frames during drag, drop and threshold | 0 (solved synchronously) |
| Tab hidden mid-settle → shown | paused, then resumed and came to rest |
| Console errors | none |
| Cost at 4× CPU throttle, 38 dots | 0.13 ms per physics step, 1.1 ms per full redraw (DPR 2) |

Screenshots (`screenshots/`, deviceScaleFactor 2): `map-*`, `drag-*` (mid-drag of Orlen into
*Transport*), `threshold-snap-*` (150 ms after raising the threshold), `threshold-*` and
`threshold-*-reduced` (settled), `sheet-*`, `fixes-*`, `list-*`, each in `light` and `dark`.

## Rule by rule against `docs/design-system.md`

| Rule | Verdict |
|---|---|
| **Paper, not beige decoration** | Fits. One paper canvas; wells are `--chart-grid` at 55 % with a dashed `--color-border` rim; no texture, no glow, no shadow except the sheet's `--shadow-overlay`. |
| **Editorial hierarchy, functional details** | Fits. One serif heading (*Atlas kupców*); everything else, including every amount, is Inter with tabular numerals. |
| **Space is structural** | Mostly fits. The 3-column well grid is regular and calm. Long category names wrap to three lines (*Restauracje i jedzenie na wynos*) and crowd the well above them. |
| **Data comes first** | **Fights it.** The map's main encoding is dot *area*, which can't be read as an amount and can't be compared precisely across wells; the one number on screen is the total. Every useful number lives in the sheet or the list. The category breakdown already answers "where does my money go" better. |
| **A neutral relationship with money** | Fits. No red, no judgement; amounts are plain spending totals. |
| **Quiet interaction** | Partly. Motion happens only under the finger and stops within about a second, and dry friction makes it feel like paper sliding on a desk rather than balls floating. But a whole cluster tugging after a dragged dot is more motion than the spec's 120–200 ms transitions anticipate. |
| **Accessible by default / never colour alone** | Partly. A category is identified by position in a labelled well, the well label, and the sheet text, not only by the mark colour. But 14 categories share 6 chart colours (Spożywcze, Elektronika and Inne are all `--chart-1`), so the colour mark is decoration rather than an identity cue. The mark is 3–7 px and is told apart from the dot mostly by its paper-coloured ring (dark theme: 1.7–2.0:1 against the cream dot). The canvas is one `role="img"`; screen-reader and keyboard users get the list view and the sheet's `<select>`, not the map. |
| **Charts: honest comparisons, direct labels** | Partly. Wells are directly labelled; dots are labelled only when tapped or when big enough at the current zoom. Area-encoded amounts are the weakest honest comparison there is. |
| **Additions: "show numbers, not methodology"** | **Fights it.** *Próg podobieństwa* with a 0–0,80 value is pure methodology. Users can't know what 0,35 means. |
| **Touch: ≥ 44 px, no hover-only, `[data-pressed]`** | Fits. Dots hit-test at max(radius, 22 px); buttons and the select are 44 px; press state uses `[data-pressed]`. The trade-off: on a dense cluster the 44 px reach makes "pan from near a dot" grab the dot. |
| **Motion under reduced motion** | Fits. No animation; the settled state is shown immediately; the sheet doesn't slide. |
| **Polish formatting** | Fits. `1 234,56 zł` (grouping forced, since `pl-PL` doesn't group four-digit numbers by default), `28.10.2026`, Polish plurals (*1 transakcja, 74 transakcje, 41 transakcji*). |

## What the data showed

- **Trigram similarity can't reveal a mislabelled merchant.** Merchant keys of the same category
  rarely share trigrams (*biedronka*, *lidl*, *zabka*, *kaufland* share none), so in practice
  the springs come from the "same category" term, and that term uses the *current* (possibly
  wrong) category. Orlen sits happily inside *Spożywcze*, tied to Biedronka and Lidl; the user
  only notices it by reading the label. The whole idea depends on a similarity that is
  independent of the category: the e5 embeddings (plan 07). With embeddings, an outlier would
  pull away from its well, which is the one thing this view could show that no list can.
- **Raising the threshold mostly just loosens wells.** Above 0,45 almost every same-category
  spring snaps, and what remains are name look-alikes (*zielone sklepy* ↔ *zielony parapet*,
  the two Lidl keys). It doesn't produce meaningful sub-groups with this data.
- **The normalizer port shows key quirks worth checking in the C# code:** `jmp biedronka` (the
  JMP S.A. prefix survives), two keys for Lidl (`lidl kamienskiego` and `lidl dienstleistung`,
  shown as two "Lidl" rows), an unknown shop keyed as `krakow zakopian` (store number first, then
  city), and `P.H.U. ANNA NOWAK` vs the person Anna Nowak collapsing to the same key `anna nowak`
  (the prototype keeps them apart by grouping on key + labelled merchant; that row falls outside
  the 12-month window anyway). The port is not the backend's code, so confirm before acting.

## Risks

- **Mid-range phone performance:** fine for this size (0.13 ms/step, 1.1 ms/redraw at 4×
  throttle). A real year might have 150–400 merchants: repulsion is grid-based and springs are
  5 per merchant, so physics stays linear; drawing and per-frame `measureText` for labels grow
  linearly too. The real cost is legibility, not CPU: 300 dots in 14 wells won't fit at 360 px.
- **Battery:** the loop stops and stays stopped; verified.
- **Discoverability:** drag-to-reclassify and pinch are invisible without the hint line, and the
  hint is easy to stop reading. Long-press or "edit mode" would make dragging less accidental.
- **Gesture conflicts:** dot drag vs map pan near dense clusters; inside the real app, also vs
  pull-to-refresh, swipe-back and the bottom navigation.
- **Accessibility:** the map itself is opaque to assistive tech; the list and the select carry
  everything, so the map is optional rather than the primary view.

## What shipping it in the Angular app would take

- Frontend (`src/frontend/src/app/features/merchants/atlas/`): a standalone `OnPush` component
  with a canvas, a framework-free `atlas-physics.ts` (~300 lines with the grid and rest
  detection, unit-tested in Vitest), reuse of `shared/ui/bottom-sheet.ts`,
  `shared/ui/category-picker.ts`, the `money`/`displayDate` pipes and `shared/platform.ts`
  haptics; i18n keys for every string; the list alternative as the existing category breakdown
  with merchant rows. Roughly 1 200–1 800 lines including tests and styles.
- Backend: `GET /api/merchants/map` returning merchants with totals and their top-k neighbours
  from pgvector (plan 07), user-scoped with a query-filter test; reclassification through the
  existing correction path so the memory tier learns from it. ~300 lines plus tests.
- Rough size: 1–2 weeks, most of it on gestures and accessibility rather than physics.

## What I'd change

1. Make it a **"Do sprawdzenia" (to review) view, not an atlas**: only merchants whose
   embedding neighbours disagree with their category, each pulled between its current well and
   the one its neighbours suggest. That uses the physics for the one thing a list can't show.
2. Drop the similarity slider; if grouping control is needed, offer two named states
   (*Kategorie* / *Podobni kupcy*) instead of a number.
3. Fewer wells: show only the top 5–6 categories plus *Pozostałe*, so each has its own chart
   colour and the map fits at 360 px.
4. Use long-press to pick up a dot, and keep the sheet's category picker as the primary way to
   reclassify.
5. Always label the 5 largest dots; area alone isn't readable.
