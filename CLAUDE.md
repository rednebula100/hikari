# 衝 (shou)

Collision chess for the desktop web: FIDE moves, captures replaced by relativistic 1D collisions, pieces fall off the
board. TypeScript + three.js + Rapier + GSAP + Vite, static on GitHub Pages; ranked play on a Colyseus server.

- Repo name stays `hikari` (live: https://rednebula100.github.io/hikari/). Server: Render service `hikari-server`.
- **`SHOU-MASTER-SPEC.md` is the canonical spec.** Read the part you touch before changing rules or features, and
  update it in the same change. Release notes go in `docs/CHANGELOG.md`, design write-ups in `docs/DESIGN-v*.md`.

## Commands
- `npm run dev` (Vite, port 5179 via `.claude/launch.json`; `hikari-net` on 5180 points at a local server)
- `npm test` (engine, puzzles, codex, lessons, bots); `npm run build` (tsc + Vite)
- Server: `cd server && npm test && npx tsc --noEmit -p .`; local run `PORT=2598 BOT_AFTER_MS=3000 node --import tsx src/index.ts`,
  end-to-end `npx tsx test/guest-bot.ts http://127.0.0.1:2598`
- Problem book (v1.6, `tools/puzzlelab/`): `generate.ts <seed> <minutes> <archive.json>` (MAP-Elites on all cores, run in
  background), `select.ts <archive> <old-book> <out>` (economy, held-out measures, absolute tiers), `audit.ts <book> <out>`
  (structure, model effort, held-out effort B and portfolio, Spearman of stars). Old generator: `tools/gen-book.ts`
- Notebook check: `npx tsx tools/puzzlelab/notebook-eval.ts <old-lessons.ts>`; lesson positions: `lessonsearch.ts <lesson>`
- Balance probe: `WALLS=1 npx tsx tools/fun-stats.ts <games> <levelW> <levelB>` (bot self-play: results, lengths, mechanics)
- Lift machine: `node tools/assets/machine.mjs` (gears from @rulecad/gears, throws on interference)
- Steam engine: `blender -b --python tools/assets/export-steam.py -- <stl> tools/assets/out/steam.glb`, then seal

## Map
- `src/engine/` rules (`rules.ts`: FEN incl. `~n` collapse and `#…` home walls, `make`, check = "king can be pushed off"),
  `collide.ts` (event-driven line simulation), `ai.ts` (alpha-beta, `skillFor(rating)`, `deep()` = 매우 어려움), `lessons.ts`
  (the tutorial: legend, chess, physics, fate of the board, a scripted game)
- `src/content/` puzzles (+ `puzzle.ts` solver), `hardness.ts` (exact solver, model person, strategy portfolio, solution
  shape), `works.ts` (문제 공방 checks, C+), `catalog.ts` (shop items), codex, OST
- `src/render/` `stage.ts` (scene, animation, input), `lift.ts` (machine hall), `turntable.ts` (record players),
  `worlds.ts`, `sealed.ts` (AES-GCM model loader), `props.ts` (phone, steam engine slider-crank), `chalk.ts` + `ink.ts`
  (the chalk grammar: one meaning per colour and shape, spec §8), `skins.ts` (what a set or board does: entrance, dust,
  sparks, walls), `showcase.ts` (the 3D display case of the shop and 꾸미기, its own overlay canvas)
- `src/ui/` `app.ts` (the controller: screens, play, puzzles, online, listening room), `dev.ts` (developer mode:
  click the phone, dial 3757), `workshop.ts` (문제 공방 rooms), `credits.ts` (rolling credits, studio cards), `feats.ts`
  (업적, each pays p), `wallet.ts` (운동량 p, the currency), `cradle.ts`
  (matchmaking), `music.ts`, `audio.ts` (all synthesized), `style.css`
- `src/online/` net, Firebase account, `works.ts` (workshop API); `server/src/` lobby, match (server-authoritative), bot
  (피아놀라), firebase, `workshop.ts` (`/works`, Firestore `works`, admin marks via `ADMIN_UIDS`), `bookstats.ts`
  (anonymous solve and fail counters per book problem, for calibrating the difficulty model)
- `tools/assets/` Blender scripts and the sealing tools; plain third-party models stay in git-ignored `tools/assets/out`

## The owner's standing rules
- Reports to the owner in Korean, polite plain style (합니다체). Never write the middle dot (U+00B7) or the em dash (U+2014) in
  anything the owner or a player reads: UI text, docs, reports, commit messages.
- Desktop only. Do not spend time on mobile layouts.
- Do not model 3D objects by hand. Use imported models (sealed if third-party) or validated generators.
- Quality first: gather references (web research) before designing; nothing ordinary. Fun and balance are measured
  (`tools/fun-stats.ts`), not assumed. Chess terms must be the real ones (잡기, 메이트, 프로모션, 앙파상…).
- One music source at a time. Ask before downloading anything.
- Third-party models never enter the repo unencrypted: `node tools/assets/seal.mjs in.glb public/models/x.bin`.

## Gotchas
- Files mix CRLF and LF. Edit with the Edit tool or a Python script that normalizes and restores line endings.
  Long Bash heredocs containing quotes can break: write the script to a file first.
- After any change to the 衝 rules, regenerate the problem book and run `npm test` (it re-proves every problem).
- The browser pane throttles or pauses frames when hidden: animations (lift, moves) may not finish while testing.
  Dev hooks live on `window.shou` in dev builds (`load(fen)`, `openShelf()`, `setVariant()`, `stage`…).
- GitHub Pages gzips binary files: never trust `content-length` when streaming (see `sealed.ts`).
- A light that appears or disappears (visible toggled, added late) changes the light count and recompiles every material
  in view: keep lights present and dark (intensity 0). Warm new models with `stage.warm` (draws off screen too).
- Move keys: `ukey` names a cushion's bend (`e1b4@a5`); `uci` alone is ambiguous for bishops.
- Ratings for Google accounts need Firestore write permission for the server's service account (Cloud Datastore User).
- A finished version is committed, pushed and deployed (GitHub Pages, Render) with a Korean report; never force-push.
