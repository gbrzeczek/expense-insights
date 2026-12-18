# Atlas v2 ("Atlas nocą"): evaluation

The immersive follow-up to `prototypes/atlas/` (v1 is unchanged, for comparison). For this one
screen the owner relaxed *quiet interaction*, *restrained motion*, *data first* and *no
decorative texture*. Fake data only.

| Score | /10 | In one line |
|---|---|---|
| Wow | 7 | The intro (a year of payments flying in as sparks, comets for big purchases, clusters condensing while the camera pulls back) is the strongest moment. Lit globes on night paper look like their own world, not a dashboard. Short of 8+ because it's Canvas 2D: no real bloom, depth of field or 3D camera. |
| Interactivity | 7 | A lot to touch: fling with momentum and capture, long-press echo, long-press-and-drag wells, inertial pan, pinch from the whole galaxy to one merchant, double-tap zoom, time scrubber with playback, a suspects tour, undo. Gestures are invisible until someone shows you them. |
| Usefulness | 4 | What it shows that the list can't: the year *playing out* (who appears when, who goes dormant), recurring payments as orbits that pulse when due, and suspects pulled visibly out of their category. All of these are thin with 38 merchants, and the suspect pull is **simulated** (see *Similarity*). |
| Performance | 7 | 60 fps (16.7 ms average and p95) in the intro and in playback at 390×844, DPR 2. With the CPU throttled 4×, 48–58 fps (p95 33–50 ms) across runs. Sleeps fully when idle. Adaptive resolution drops DPR if frames run long. Not measured on a real phone. |
| Fit in the Angular app | 6 | Self-contained (one canvas, no library, ~1 400 lines). It would be a separate full-screen route with no bundle cost beyond its own code, but it brings its own gesture, audio and focus handling that the rest of the app doesn't share. |

**Overall: 6/10.** It's an experience, and it looks like this app at night rather than a crypto
dashboard. But with this data it delights more than it informs, and its best idea depends on
embeddings I wasn't allowed to run here.

Private artifact (only the owner can open it until it's shared):
https://claude.ai/artifact/YMmTJJe8shiXZMnyZs6dzc. v1 stays at
https://claude.ai/artifact/6pc18TudpWdhYpCrQwgTjR.

## Similarity: what was used, and why

**Trigram, plus a simulated "suspects" signal.** The real e5 path is built and waiting for a
decision:

- `huggingface.co` (the only host the app's `E5Model.Url` uses) is refused by the proxy
  (`[agent-proxy] huggingface.co:443 connect_rejected, HTTP 403`).
- npm has `dsh-plugin-discover-model@0.1.0`: third-party (maintainer `apeiria-network`), MIT, no
  install scripts. It bundles Xenova's int8 ONNX export of `intfloat/multilingual-e5-small`.
  - `tokenizer.json`: sha256 `0b44a9d7…4c39`, **identical** to the app's pin in `E5Model.cs`.
  - `model_quantized.onnx`: sha256 `f80102d3f2a1229f387d3c81909990d8945513e347b0eab049f7de3c6f98c193`,
    118 308 185 bytes. **Not** the app's pinned `model_qint8_avx512_vnni.onnx` (`dd476dd0…2d88`,
    118 346 824 bytes): the same weights, a different int8 export.
- Auto mode blocked running that model because it isn't the hash-pinned file. I didn't route
  around the block. The owner can either approve that exact file or allow `huggingface.co`.
- `build_data.py --model <dir>` implements the app's recipe: `query: <merchant key>`; anchors
  `query: <folded text>` for each description and example in `global-rules.json`; mean over
  real tokens; L2 norm. It checks both hashes before embedding and writes top-6 neighbour cosines
  plus per-category anchor scores. The page then switches automatically: springs and echo use the
  cosines, and suspects are merchants whose best anchor beats their own category by ≥ 0,03.
- Without the model (as shipped now), springs are v1's blend (`0.55 × trigram + 0.45 × same
  category`). The suspect pull uses the **test labels** instead (merchants whose seeded category
  differs from `fake_ing_history.labels.csv`: Orlen and Doci). The card says so in plain words
  (*Symulacja: …*). So **the experience of the reveal is real; the evidence behind it is not, yet.**

## What's in it

- **Intro (8 s, tap or *Pomiń* to skip).** The scrubber runs from 29.10.2025 to 28.10.2026. Each of
  the 638 payments flies in as a spark from off-screen. Payments of 400 zł or more (not recurring)
  arrive as comets with a burst. Each merchant is born at its first payment, orbiting outside its
  well, and spirals in as gravity ramps up. The camera starts close on the biggest category and
  pulls back to the whole galaxy. The readout counts the year up live, computed from prefix sums.
- **The world.** Night paper (the dark tokens pushed deeper), a warm lamp pool, faint paper
  fibres, three parallax dust layers, a breathing nebula per category, gold constellation lines
  between similar merchants. Merchants are lit globes; size = spend so far, brightness = spend in
  the last 45 days (dormant ones dim). 14 categories have 14 distinct hues.
- **Recurring payments** (detected in code: monthly rhythm, ≥ 80 % steady gaps, ≥ 6 payments;
  found: Czynsz, Tauron, Netflix, YouTube Premium, Spotify) carry a tilted orbit with a moon at the
  current phase of their period. They pulse when paid or due within two days. The card shows
  *co ok. 31 dni · następna ok. 28.11.2026*.
- **Time scrubber + playback** (a year in ~13 s): merchants grow, appear and dim; sparks and
  comets replay; orbits pulse monthly.
- **Camera:** inertial pan, pinch, wheel, double-tap zoom. Tapping a merchant flies to it
  (log-space zoom with a slight pull-back mid-flight). From about 2.2× its transactions orbit it,
  one mote each: newer closer, size ∝ √amount. The five largest are labelled with date and amount.
- **Fling to reclassify:** drag a merchant and release fast; it glides with momentum. A well
  captures it when it's deep inside or slowed down inside the rim, so you can throw past nearer
  wells. Dropping it inside a highlighted well also works. Capture = burst, ring, the well
  flashes, the merchant swirls in, haptic `[10, 30, 18]`, a chime if sound is on, a toast with
  *Cofnij*, and an entry in *Poprawki*.
- **Long-press a merchant (echo):** a shockwave travels out. Similar merchants light up and are
  drawn in; others nearby are pushed away; the card lists the three most similar.
  **Long-press a well** to pick it up and drag the category apart from the others.
- **Do sprawdzenia:** after the intro a callout says *2 kupców nie pasuje do swojej kategorii*.
  *Pokaż* turns on the reveal: each suspect's springs go slack, it is pulled 85 % towards the
  suggested well, a dashed tether ties it to its current well, and a pulsing arrow points where it
  wants to go. The camera tours them; the card offers *Przenieś do: Transport* / *Następny*.
- **Sound** (off by default): a WebAudio drone and pentatonic chimes, no audio files.
- **Calm version** (`prefers-reduced-motion`): no intro, a still settled map; camera moves are
  160 ms cross-fades; no sparks, comets, bursts, fling or dust drift; physics is solved instantly.
  Playback jumps to the end.
- **List fallback:** the *Lista* button shows every category and merchant with totals, shares,
  payment counts, *co ok. 31 dni* and *do sprawdzenia* flags. *Poprawki* lists corrections with
  undo.

## Measurements (Chromium via Playwright, 390×844, DPR 2, touch emulation)

| Check | Result |
|---|---|
| Intro, normal CPU | 60 fps (16.7 ms average, p95 16.7–16.8 ms) |
| Intro, CPU throttled 4× | 48–58 fps across runs (average 17–21 ms, p95 17–50 ms) |
| Playback, normal CPU | 60 fps (16.7 ms average and p95) |
| Idle → sleep | Loop stops after the 12 s ambient window: `raf = 0`, **0 frames** in the following second |
| Hidden tab | rAF cancelled, playback paused, drone stopped |
| Reduced motion | 1 frame on load, 2 after opening the reveal; no intro |
| Fling Doci towards *Zdrowie* | captured in *Zdrowie*, correction recorded |
| *Przenieś do: Transport* in the tour | Orlen moved; 1 suspect left |
| Console errors | none |

Headless Chromium renders the canvas on the CPU (no GPU), so these numbers are a rough proxy. A
real mid-range phone has a GPU-backed canvas (faster `drawImage`), but also less CPU for the
physics and gradient-heavy globes. A bug the measurement caught: `wake()` called inside a frame
started a second rAF chain (doubling the work during playback). Fixed and re-measured.

Screenshots (`screenshots/`, DPR 2): `intro-900`, `intro-2600`, `intro-5000`, `map`, `reveal`,
`capture`, `fling`, `closeup`, `scrub-march`, `playback`, `list`, `reduced`, `reduced-reveal`.

## Against the design system (what was relaxed, what still holds)

| Rule | v2 |
|---|---|
| Quiet interaction / restrained motion | **Relaxed by request.** Motion is big but tied to meaning: a spark = a payment, a comet = a large one, a pulse = a due bill, a swirl = a correction. Idle ambient stops after 12 s. |
| Data first | **Relaxed.** The total and payment counts stay on screen; everything else is in the card or the list. Area still encodes spend, which is imprecise. |
| No decorative texture | **Relaxed:** paper fibres and dust. |
| Numbers from code, Polish formatting | Holds: every amount, share, count, date and period is computed from integer grosze (`1 234,56 zł`, `28.10.2026`, Polish plurals). |
| No red for expenses | Holds. Category hues are warm but never mean good or bad; there's no "expense" colour at all. |
| Colour never alone | Mostly holds. Every well is labelled; merchants are named on tap, when big enough or when flagged. Suspects use a tether, an arrow and text, not only colour. |
| Fonts | Inter for all UI and amounts; Source Serif 4 once (the intro title). |
| Touch ≥ 44 px, no hover-only | Holds. Merchants hit-test at ≥ 22 px radius; all buttons are 44 px. Long-press has visible alternatives (*Pokaż podobnych*; the category select in the card). |
| Accessibility | Weak spot. The canvas is a single `role="img"`; screen-reader and keyboard users get the list, the card, the select and the HUD buttons, but not the map's spatial story. |

## Risks

- **Discoverability.** Fling, long-press echo and long-press-drag wells have no visible cue apart
  from the card's *Pokaż podobnych* button. An onboarding hint or a gesture legend would be needed.
- **Gesture conflicts** with the app shell (pull-to-refresh, swipe-back, bottom nav). This is why
  it should be a separate full-screen route with those turned off.
- **Scale.** 38 merchants look grand; 300 would crowd the wells. The labels already need
  collision nudging at 14 categories.
- **Performance on real phones** is unmeasured. The big gradient globes at close zoom and the
  per-frame `createRadialGradient` per merchant are the first things to cache.
- **Battery:** the ambient window (dust, breathing, orbiting motes) costs a full-rate loop for
  12 s after each touch.
- **Honesty of the reveal:** until the e5 data is in, the suspects come from test labels. Shipped
  as is, it would be theatre.

## How it would live in the Angular app

- A separate full-screen route, e.g. `/atlas`, lazy-loaded
  (`src/frontend/src/app/features/atlas/`). It is outside the shell: no top bar, bottom nav,
  pull-to-refresh or swipe-back. It has an explicit close button back to the overview.
- Engine as framework-free TypeScript modules (`world.ts`, `physics.ts`, `render.ts`,
  `gestures.ts`, `audio.ts`), driven by a thin standalone `OnPush` component. The HUD (readout,
  card, toast, list) as Angular components reusing `bottom-sheet`, `category-picker`, the money
  and date pipes, `shared/platform.ts` haptics, and i18n keys for every string.
- **Bundle cost:** the prototype's `atlas.js` is 18,7 kB gzipped before minification, so roughly
  15–25 kB gzip for the engine plus HUD components. No library. The fonts are already in
  the app. If it moved to WebGL for real bloom, three.js would add about 150 kB gzip
  (or regl ~25 kB), in the lazy chunk only.
- Backend: `GET /api/atlas` (merchants, per-transaction day and amount, recurring periods,
  top-k neighbour cosines and anchor scores from pgvector; user-scoped with a query-filter test).
  Reclassification goes through the existing correction path so the memory tier learns from it.
- Rough size: 2–3 weeks, most of it on gestures, accessibility and real-device performance, not
  the visuals.

## What I'd change next

1. Get the real e5 data in (owner decision above), then re-judge usefulness. The reveal only
   matters if the evidence is real.
2. Add a gesture legend that appears once, plus a long-press ring that fills before the echo or
   well pick-up fires.
3. Cache globe gradients per merchant and size, and try a WebGL pass for real bloom if a phone
   test shows headroom.
4. Make playback narrate: pause briefly on the month's biggest change with one line of text
   ("Wrzesień: Media Expert 2 332,00 zł"), computed in code.
5. Fewer, larger wells on small screens: merge the smallest categories into *Pozostałe* below a
   share threshold.
