# Changelog

## 1.5.0. the workshop, a machine for walls, one chalk grammar, a new notebook (2026-11-30)
- **Fixed: Black stopped moving.** The captured-piece trays in the corners carried `data-l`, and the difficulty buttons
  were wired with `[data-l]`: a click on a tray set the level to NaN and the AI worker threw. The selector is scoped and
  the stored level validated. (This was also the "invisible button in the bottom right".)
- **Fixed: the record players did not respond.** The listening room's overlay caught every pointer event (a stronger
  rule from another screen). It lets them through now; the camera can orbit there; knobs turn about their own shafts
  and glow under the hand; V and L are ignored there; the main theme plays during the lift ride.
- **Walls as a machine:** hidden in the frame; when a body is about to go over that edge, a hatch the size of the wall
  unlatches, slides in under the frame, and the wall is wound up on a ratchet; it holds, then winds down. Their state is a
  number in the outer corner of each first-rank square (2, 1, 0). A rule option plays without walls.
- **One chalk grammar** (spec §8): one meaning per colour, one per shape. Gauges drawn outside the piece's base from
  12 o'clock as the player sits, spikes for pieces that fall, hover drawn at once with the momentum beside it, chalk
  writing moved off the pieces, the chalk layer lifted off the marble. Problem targets are a turning reticle.
- **매우 어려움:** iterative deepening, transposition table, killer moves, quiescence search (depth 5 in 3.2 s).
- **The notebook, renewed:** 18 experiments in five chapters, a legend drawn by the game itself, chess from the
  pieces' moves to castling, en passant and promotion, and a scripted game that teaches the walls.
- **문제 공방 (the workshop):** players compose, test-solve, publish (three each) and solve problems; the server checks
  every work again and grants C+ when the solution is unique; 입상 and 추천 from the developer; search, filters, sorting.
- **Credits that roll**, in the window and on the left of the ending (no close-ups there any more), with an easter egg
  (click a line: it turns; ten turns: it burns) and feats.
- **The mill engine:** the steam engine regrouped into crank, connecting rod, crosshead, camshaft and governor, run as a
  real slider-crank, giant, beside the table, without its base board.
- Worlds: the sea opens on the whole ship far out and sweeps in; the aurora floor is a frozen lake mirroring the sky.
- Other games (강화대전); coordinates can be hidden; long option rows scroll by dragging; backgrounds no longer restart
  on re-render; heavy models are compiled behind the loader; the brass ring is back; the gramophone is smaller.

## 1.4.0. walls, one principle, a book ranked by difficulty, a player in your hands (2026-11-29)
- **Home walls** (docs/DESIGN-v1.4.md): a 衝 game starts with a wall behind each first rank, one segment per file. A
  body driven into it comes back at the same speed; a blow of momentum 8 cracks a segment, 30 breaks it outright, a
  broken segment is a cliff again. Sides stay open; the walls fall with the outer ring. Measured: after 1.e4 the
  black replies that allow an immediate queen check fell from 19 of 20 to 0; bot games went from 8:2 for White to 7:7.
- **One principle for winning**: a king that leaves the board loses; check, mate and 궁지 (every move lets the king
  fall: it loses) all follow from it, and the lessons and the codex now say so (the codex used to call it a draw).
- **The problem book, rewritten** after an audit: stars are now the rank of a measured difficulty (indirect and quiet
  keys, plausible tries, moves that only work together, sacrifices, defenders), economy is strict (no decoys), seals are
  the same for every kind of problem. Declared bishop moves show and keep their cushion route.
- **The listening room in your hands**: drag the record onto the player; platter with inertia, hold or spin the record
  and hear it follow; power, volume, pitch and speed knobs turned by dragging; the gramophone's crank winds a spring
  that runs down; the camera leans to the part in your hand; the player's case takes the white pieces' colour.
- **Developer mode**: click the telephone, dial 3757.
- A valve steam engine on the lab table (flywheel turning); the telephone stands on its base; board coordinates;
  stomp heat fades; no browser drag, context menu or Tab; codex keeps its scroll; leaderboard wider; Esc ignored while
  the lift runs; the title board rebuilds with dust and a fresh drop; the pieces crumble when the listening room opens.
- Slogan: 「모든 수에는 무게가 있다.」 CLAUDE.md for the project.

## 1.3.0. the machine hall, ranked for everyone, the automaton, alkkagi (2026-11-29)
- **Fixed: the record players did not load on the live site.** GitHub Pages gzips the sealed files, so content-length was
  the compressed size and the buffer kept trailing zeros; the seal check failed. The chunks are now collected as they
  arrive. The crate front's texture path is absolute.
- **The machine hall.** A round opening in the lab table, closed by two leaves that slide away under the top; below,
  a hall (34 wide, 48 deep) instead of a shaft. The platform rides four lead screws (the worm's own thread swept along
  its lead) down 30 units into the dark. The screw pinions mesh one 168-tooth internal ring that keeps them together;
  four more pinions in the ring; a motor and a 1:1 bevel pair under the far one; on the far wall a cascade of compound
  gears that slows at every stage. All teeth and phases from @rulecad/gears; `tools/assets/machine.mjs` checks every
  meshing pair for interference at five angles and throws on a clash. Sixteen veils of black darken it by depth.
- **Ranked for everyone**: guests play without signing in (a device id; ratings kept in the server's memory).
- **Matchmaking screen**: a Newton's cradle of pieces; the swing is the search window, a wind-up key counts down to the
  automaton; the far piece lights up (a person) or shows its gear (the automaton) and flies off its thread.
- **피아놀라, the automaton**: sits down after 20 s alone (40 s if others are searching), rated near you, strength from
  `skillFor(rating)` (depth, noise and slips all continuous in rating), thinks on a worker thread, spends its clock like
  a person, always marked as a machine.
- **彈 알까기 as a rule**: flick one of your pieces per turn; the side whose king leaves the board loses.
- Board coordinates engraved on the frame, upright for the side you play. Problem goals in chess terms: 잡으세요,
  n수 메이트; 짓밟기 for the knight's landing, 프로모션 for promotion.
- Design for custom problems (문제 공방): docs/DESIGN-v1.3.md.

## 1.2.0. the clockwork lift, two record players, ranked sign-in (2026-11-29)
- **The listening room rises out of the lab table.** A square of the table is the top of a platform: it unbolts and
  sinks into an iron-lined shaft on a roller chain while the drive on the far wall turns (a chain sprocket and a
  54-tooth wheel on one shaft, an 18/36 compound, a 17-tooth motor pinion). Involute teeth drawn and checked by
  @rulecad/gears (`tools/assets/gears.mjs`); every gear's angle follows from the platform's height by its exact ratio,
  so they stay in mesh at every frame. Shaft lamps, gear ticks, brake and bolts. The board goes down, the record
  player comes up; the reverse on the way out.
- **Two imported record players** (Blender pipeline in `tools/assets/`): a 1960s portable player (default; power lamp,
  speed knob, front knobs for speed, cue and stop) and Stewart's antique gramophone (a crank that winds before the
  record plays, and the sound through a horn: mono, narrow band, horn resonance, saturation, wow and flutter).
  Licensed models are encrypted (AES-GCM) and opened in memory (`src/render/sealed.ts`).
- Listening room: the player stands in the 3D room between the crate and the side panel; drag through the crate; the
  disc leaves the sleeve and lies down on the platter exactly where the 3D record appears.
- **Ranked sign-in fixed**: the server could not read Firestore (permission denied) and silently treated every
  signed-in player as a guest, so 「무대에 오르기」 stayed disabled. A verified token now always plays; the reason is
  shown in the lobby and on /healthz; the lobby rejoins when the sign-in lands late.
- Problem card: the name first and large, the goal under it. The title's flicking game keeps its pieces. A Victorian
  telephone on the lab table.

## 1.2.0 part 1. the theatre, the listening room, cushion routes (2026-11-29)
- **Bishop cushion shots** are drawn along their real route (to the rim, a rebound mark, on to the target), in the
  quiet preview, the collision sketch and on hover. When two routes reach the same square both are drawn: click the
  faint route's bend, press Tab or turn the wheel to switch; clicking the target again plays the bright one. Several
  moves to one square no longer open the promotion picker unless it is a promotion.
- **The ranked stage is a real theatre**: Poly Haven 「Theater 01/02」 photographed HDRIs (curtain down while waiting,
  curtain up for the game) as backdrop and lighting, the board on black painted stage planks. The modelled piano,
  bass, microphone, candles and shader curtain are gone. (The curtain-opening animation waits for the model.)
- **청음실 (the listening room)** replaces the record shelf: flip through a crate of fourteen records, take one out
  (the disc slides half out of the sleeve), turn it over for the liner notes, carry the disc to the turntable. The
  covers are photographs taken inside the game, printed in two colours with grain, in the manner of 1950s jazz
  sleeves; Archivo for the type. (The turntable model is to be replaced by an imported one.)

## 1.1.0. the way to the stage, the record shelf (2026-11-29)
- **Online renewed** as 「무대로 가는 길」: the jazz club seen from the tables instead of one window. Your card (big
  rating, rank name, last five results), one button 「무대에 오르기」, a folded leaderboard that shows your place;
  while searching the button shrinks to a bar, the camera strolls and the set is laid out piece by piece. A face-off
  when the opponent is found; the result screen runs a rating bar and marks a new rank. Ping, server version, player
  counts and the time-control choice are gone (5+3 for everyone).
- **Ranks**: 무대 뒤 (<1200), 첫 무대, 단골 연주자, 세션 리더, 헤드라이너 (1800+).
- **Record shelf and turntable** (`src/render/turntable.ts`, `src/ui/records.ts`): a record player built in code
  (walnut plinth, brass platter, S-shaped tonearm, cue lever, 33/45 knob, acrylic lid), anisotropic vinyl grooves,
  a label and a sleeve drawn for each of the 14 records. The arm follows the real play position; drag it anywhere
  on the record to play from there; the side runs out and the arm returns by itself. Needle, lid and motor sounds and
  an optional surface crackle, all synthesized. Locked records are plain black sleeves with a hint. Open it from the
  title menu or by clicking the record player on the lab table.

## 1.0.0. music, a composed problem book, the club, the ending (2026-11-29)
- **Original soundtrack** (14 tracks, Red Nebula): streamed per scene with crossfades and seamless loops, separate
  music and effects volume, crisis music, records unlocked by play and kept forever.
- **Problem book recomposed** (`tools/gen-book.ts`): every problem sound (one solution, nothing shorter), economical
  (no piece that can be removed), with tries, built on one idea of 衝; seals follow the idea; every problem is named.
  Difficulty colours on the numbers; finishing a tier sends you back to the book.
- **Ranked stage「심야의 재즈 클럽」**, the **ending** after the hundredth problem (replay from the credits).
- Staging: pieces rain onto the board, resting captured pieces crumble to dust, open-air worlds drop pieces off the
  edge, spectator view (V), lamp mood (click the lamp or L) with rare flicker, ink-in-water ★10 tab, loading icons
  and chess quotes, typewriter notebook lines.
- UI: 꾸미기 split into two layers with the detail editor folded, custom tooltips, speaker icon, polite plain
  Korean everywhere, no middle dots or em dashes on screen, one ranked time control (5+3), sign-in race fixed.

## 0.9.0 — ranked play (2026-11-28)
- **랭킹전** in the 온라인 panel: pick 3+2 · 5+3 · 10+5, find a match, play 衝 against a person, see your new rating.
  Researched from lichess (Glicko-2, 1500/350 start, "?" while RD > 110, lag compensation, abort on no first move,
  abandonment wins) and Chess.com (matchmaking from a narrow window widening with wait).
- Server (`server/src/`): matchmaking queue with widening rating windows (`lobby.ts`, tested); `MatchRoom` validates
  every move with the shared engine, runs a Fischer clock with lag compensation and an **animation grace** (the next
  clock starts only after the collision has played), first-move abort, draw offers, resignation, 40 s reconnection,
  abandonment, flag fall; Glicko-2 (`glicko2.ts`, checked against Glickman's worked example); results written to
  Firestore in one transaction (`users` ratings + `matches` record). End-to-end script and a sparring bot in `server/test/`.
- Client: two live clocks, abort/draw/resign bar (resign asks twice), opponent-disconnect countdown, Black plays from
  Black's side of the table, result card with the rating change, leaderboard (Google accounts), and **refresh-to-rejoin**.
  Ranked games only use worlds that are already loaded (no loading screen while the clock runs).

## 0.8.1 — shou, accounts groundwork (2026-11-28)
- Project renamed **shou** (衝): spec `SHOU-MASTER-SPEC.md`, packages, save keys `shou:*` (old `chung:*` saves are
  carried over automatically). The GitHub repository keeps the name `hikari` (submitted link).
- Opening the server URL in a browser now redirects to the game instead of showing a bare text line.
- **Firebase Auth + Firestore groundwork:** Google / guest sign-in in the 온라인 panel, `users/{uid}` profiles,
  `firestore.rules` (clients can only set their own name; ratings are server-only), server verifies ID tokens with
  firebase-admin (`FIREBASE_SERVICE_ACCOUNT`). CI passes `FIREBASE_*` repository variables to the build.

## 0.8.0 — collapse & online groundwork (2026-11-28)
- **Fun review (bot self-play):** draws were 80–90%. New 衝 rules — **collapse** (rings fall at moves 30 · 44 · 58 with
  everything on them) and **stalemate = loss** — bring decisive games to 90–100% at ~45 moves. Taught in the tutorial
  (experiment 9) and the problem book.
- **Ground ripple:** knight only, one circular wave, ends exactly flat. **Impulse** is the drawn arc of the target ring.
- **Title camera** fixed; **Alt** frees it. **World loading screen**; cloud quality follows the quality tiers.
  Random matches only visit lab · sea · clouds. Locked book tiers hide names and stars. Lattice drifts diagonally.
- **Sea:** a real wooden ship (Poly Haven "Ship Pinnace", CC0), much bigger; the board stands on a hatch cover in the
  mast-free waist; per-world camera limits keep the view out of the deckhouses.
- **꾸미기 detail editor:** six parts (white/black pieces, light/dark squares, frame, table) × colour, opacity,
  roughness, metal, glass, coat; own colour picker (hue ring + SV diamond, RGB/alpha sliders with ± steppers, hex,
  before/after); presets (3 built-in + 12 of your own). Board tiles now sample UVs per square (fixes offset squares).
- **Online groundwork:** `server/` (Colyseus 0.18 on Render — `/healthz`, lobby presence, ping and clock offset,
  server-authoritative Fischer chess clock with tests), `render.yaml` Blueprint, title menu 「온라인」 panel with wake-up.
  Ranked play itself is not implemented yet.
- Fixes: promotion dialog robustness (worker timeout + main-thread fallback, Esc cancels), preview equations kept until
  contact, lab lamp bulb and light made coaxial, compact captured-piece cases restored.

## 0.7.0 — abilities, worlds rebuilt, ateliers (2026-11-28)
- **Piece abilities (衝/光):** knight stomps only mass ≤ 3 and every landing sends a shockwave (adjacent enemies ≤ 5
  shift one square, off the edge they fall); bishop cushion shot (one reflection off the rim); pawn phalanx (+1 mass per
  pawn beside). Researched from Atomic chess, Betza's Billiards Chess / reflecting bishop, Chess 2. Tutorial 9 experiments.
- **Sea rebuilt** from dli/waves (MIT): GPU FFT wind-wave spectrum on three.js render targets.
- **Clouds rebuilt** from takram three-geospatial (MIT): volumetric clouds, physical sky, star catalogue, moonlit grade.
- Board marks carry information (dot = arrival speed, ring = impact momentum, colour = engine outcome, ticks = falls).
- Ground ripple on 64 board tiles; knight crushes exactly under its base; strobe exposures are fading light shells.
- ★1 is now 「기물 그림」: ten pictures drawn in pieces with playful goals.
- 꾸미기: lathe-turned piece sets (glass, brass & ebony, porcelain), table finishes, board themes.
- Title easter egg: flick the queens (알까기). Lattice drifts in panels only; one-piece brass rule frame; orbit plate fits.
- Master spec rewritten; v0.1 material archived.

## 0.6.0 — worlds, nocturne UI (2026-11-27)
- **Worlds** (`src/render/worlds.ts`): the problem tiers move the board — ★1–2 night lab, ★3–4 a little boat on the
  sunset sea (three.js Sky + own ocean shader), ★5–6 a marble plinth above a moonlit cloud sea, ★7–8 an ice slab under
  the aurora, ★9 orbit above a blue planet, ★10 under the pinwheel of WR 104. Matches pick a world at random; tutorial
  and title stay in the lab. Transition: fade to dark, swap, an establishing shot from the horizon down onto the board,
  and a name card. Hand-written shaders, no reflection passes.
- **UI v4 「야상곡」**: night glass panels with one brass hairline and a slowly drifting chess lattice; a slim brass bar
  slides along menus; square vermilion seals and the v2 problem cells are back. Notebook tutorial unchanged.
- **Board chalk**: hovering a target grows its dot into a ring (nothing else redraws); the click preview grows out of
  the selection and target rings. Fixed instant chalk strokes drawing only part of a circle (divide by zero).

## 0.5.1 — the lamp's UI, real tumbling, click-to-preview (2026-11-27)
- **UI v3 「램프 아래의 실험대」** (replaces v2): derived from the scene's own materials — walnut cases with brass inlay and
  corner guards, engraved brass nameplates, an ivory optical-bench ruler with a brass **rider** that glides to the item
  (lists, tiers, segmented settings), wax seals, chalk formulas on slate, a graph-paper lab notebook for the tutorial,
  glass microscope slides for problems, matted photographs for the codex. Warm = matter, cool strobe white = measured values.
  Hahmlet is the one typeface (Nanum Pen for chalk/ink). No mono, no all-caps labels, no fake numbering.
- **Loading**: six lathe-profile silhouettes are pushed onto a brass rail as the set loads, then a cradle ripple.
- **Physics**: pieces leaving the board become Rapier rigid bodies (convex hulls of the real meshes) — over the frame,
  onto the table, tumbling and rolling, wood-on-wood thuds; they stay until the next game. On the board: inertial lean
  and impact rocking (damped spring), friction settle to the rounded square, push-shaped slides.
- **Moves**: click a piece, click a target to preview (sketch 2.4× faster, no hover lag), click again to play.
- Tutorial Esc menu cannot leave the notebook (unless it was finished before).
- 衝 spin: mashing spins faster; every ten turns toggles the gradient; nothing persists.

## 0.5.0 — problem book, codex, UI v2 (2026-11-27)
- **당구 문제** — 100 problems in ten tiers (★1 프록시마 M … ★10 WR 104), mined by `tools/gen-puzzles.ts` from random
  billiard layouts and endgames and solved exhaustively by the engine (★10 up to 77,256 sequences, one answer).
  Seals accumulate with difficulty: 半 first-contact sketch · 速 Newtonian (lying) sketch · 盲 no sketch · 二/三 several
  moves · 宣 declare the whole sequence first, then run it · 敵 Black defends (mate in 1/2) · 一 one try, failure tears the
  sheet until tomorrow. The lamp colour temperature and the hum pitch rise with the tier. Solving shows the honest rarity.
  `tests/puzzles.test.ts` re-verifies every problem (solution, counts, no shorter solution, Newton traps, mate defence).
- **현상 도감** — 48 phenomena in six groups detected by a pure function (`src/content/codex.ts`, tested); each discovery
  is photographed from the live view, with formula, explanation, first sighting and count.
- **UI v2 「실험 기록지」** — after researching Zachtronics, Into the Breach, Balatro and Obra Dinn: square corners,
  hairlines and crop marks, IBM Plex Sans KR / Plex Mono / Noto Serif KR, one vermilion seal colour, numbered index menus
  with instant inversion, GSAP motion (short, firm; only seals slam). Chalk stays on the 3D board.
- Red Nebula studio intro (skippable; settings: every launch / first only).
- Settings: quality presets 자동(default)/최고/높음/중간/낮음, FPS line (off by default), sound, volume, aim, intro, reset.
- Tutorial step 00 「조작」: live checklist (click, drag, wheel, right-click) and the key map.
- Easter egg: click 衝 — it turns over in 3D; ten turns and it burns with a flowing gradient.

## 0.4.2 — performance pass (2026-11-27)
Measured at 1024×768 on the dev machine (synchronous render + GPU flush, 30-frame average):
idle 40 ms → 24 ms (and rendered at half rate while nothing moves), moving 40+ ms → 30 ms; triangles/frame 3M+ → 0.97M.
- Chess set geometry simplified offline to ~30 % (normal maps keep the detail; `?hipoly` loads the original).
- Shadow map re-rendered only when pieces move (the lamp is fixed).
- Glass pawn tops: transmission pass at half resolution (visually identical — it samples a roughness-blurred copy).
- Idle pacing: half frame rate when nothing moves and there is no input.
- Chalk: static tiled grain texture instead of a full-canvas erosion pass per redraw; redraw capped ~45 Hz.
- AI search moved to a Web Worker (hard AI no longer freezes the main thread for ~185 ms).
- Quality governor (last resort): only if frames stay above 33 ms while active — steps dpr 1.5 → glass ¼ → dpr 1.25 → shadow 1024 → dpr 1.
- `?perf` overlay: fps, frame time, draw calls, triangles, governor level.

## 0.4.1 — 光 pyramid (2026-11-27)
- 光 mode: Space / triangle button opens the light pyramid — the board dissolves into glass tiles that sink by
  their light delay from the King; enemy afterimages hang at the depth their light left them, with stalks to the present.

## 0.4.0 — 衝 (2026-11-27)
- Collision chess: captures replaced by exact 1D relativistic elastic collisions (c = 4 squares/turn,
  hyperbolic run-up), ring-outs, Newton's-cradle chains, knight stomp, physical check/mate.
- Full FIDE rules engine (castling, en passant, promotion, check, mate, stalemate, 50-move, threefold),
  verified by perft and a chess.js oracle.
- Khronos "A Beautiful Game" PBR set; night physics lab direction: lamp + dust cone, chalk aiming sketches,
  stroboscopic multi-exposure, rail camera slow motion, pitched clacks, heat glow, blackboard match log.
- Title sequence, POE "실험 노트" tutorial (7 engine-verified experiments), 光 advanced mode (light-delayed sight).

## 0.3.0 — 빛의 체스 (2026-11-27)
- Redesign as relativistic chess: standard chess + light at one square per move seen from the King.
- Blind shots (sliders stop at the first real piece), pawn miss/blocked, contact sightings, King capture wins.
- Afterimage view (what the enemy sees of you) and the light pyramid (board sinks into time).
- Fog-aware AI (3 levels) on its own belief board.
- New minimal UI, procedural chess pieces, 6-step forced tutorial.
- Master spec rewritten to v0.3; v0.2 game code removed (in git history).

## 0.2.1 — balance pass (2026-11-27)
- New courier action SKEW (rhythm delay) as counterplay to phase ambushes.
- AI L3: reactive + pre-emptive skews, ambush re-planning when the rhythm changes.
- Random per-match AI seed; in-game playtest log export (JSON) on the result screen.
- `tools/balance.ts` seeded harness; findings in `docs/PLAYTEST-LOG.md`.

## 0.2.0 — CAUSAL MATCH (2026-11-27)
- Playable 48 s / 24-round WEGO skirmish vs three AI levels; four engine-verified Causal Trials.
- Deterministic event engine: null intercepts on moving worldlines, proper-time calibration,
  majority/shared NEXUS, direct/relay/redundant routes, phase-pulse pilot interference.
- Fog = past light cone of the ORIGIN (one rule, one function, tested).
- Temporal prism with light-cone surface, worldlines, null lines, 0.8c possibility cones,
  CAUSAL LOCK markers; wave field for all observed pulses; post-match truth reveal.
- PHASE ECLIPSE designer with live phasor and predicted pilot ratio.
- Synthesized audio cues tied to events entering the light cone.

## 0.1.0 — M0 visual slice (previous session)
- Single arrival scenario, board/pieces sculpture, wave demo.
