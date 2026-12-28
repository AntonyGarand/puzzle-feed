# puzzle feed

An endless, scroll-snapping feed of short puzzles: 83 games in English and Québec French. It's a static site with no backend; your profile, stats, preferences and unfinished games live in `localStorage`.

**Play:** https://puzzle.garand.dev — installable, and works fully offline once loaded (it's a PWA; a banner offers new versions).

## Development

The toolchain is pinned in [`mise.toml`](mise.toml) (Node 26).

```sh
mise install          # once: installs the pinned Node
npm ci
npm run dev           # dev server on http://localhost:5180 (also on your LAN)
npm run check         # everything CI runs: fmt:check, lint, typecheck, knip, test
```

| Command                             | What it does                                                                                                                                   |
| ----------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------- |
| `npm run dev` / `build` / `preview` | Vite dev server, production build into `dist/`, preview of the build                                                                           |
| `npm run fmt` / `fmt:check`         | Format with [oxfmt](https://oxc.rs)                                                                                                            |
| `npm run lint` / `lint:fix`         | Lint with [oxlint](https://oxc.rs), including type-aware rules (warnings fail)                                                                 |
| `npm run typecheck`                 | Type-check with [tsrs](https://github.com/oxc-project/tsrs), a Rust port of the TypeScript 7 compiler                                          |
| `npm run knip`                      | Unused files, exports and dependencies                                                                                                         |
| `npm test` / `test:watch`           | Vitest: generation speed, resume round-trip, i18n, auto-levelling, consistency rules; then the hint-button suites (`test/hints*`) on their own |
| `npm run test:coverage`             | The same suites minus the hint buttons, with v8 coverage of `src/` (HTML report in `coverage/`)                                                |
| `npm run golden`                    | Updates `test/golden/boards.txt` after a deliberate change to a game's generator (see docs/ADDING_GAMES.md)                                    |
| `npm run e2e:audit`                 | Plays games in Chrome against the running dev server                                                                                           |
| `npm run e2e:fit`                   | Checks that every game fits small phones, 390×844 down to 375×553, in both languages (`IDS=`, `LEVELS=`, `SIZES=`, `LOCALES=`, `SHOTS=dir`)    |
| `npm run e2e:shots`                 | Screenshots every game into `shots/` (`IDS=`, `LEVELS=`, `LOCALE=fr`, `HELP=1`, `VP=mobile,desktop`)                                           |
| `npm run dict`                      | Rebuilds the word dictionaries from the npm word lists                                                                                         |
| `node scripts/unblock-bank.mjs`     | Regenerates the bank of deep Unblock boards (Expert and Master), about 10 minutes                                                              |
| `node scripts/og-image.mjs`         | Re-renders `public/og.png`, the link-preview image (needs Chrome installed)                                                                    |

The same commands are available as mise tasks (`mise run check`, `mise run fix`, …).

**CI and deploy:** pull requests run `npm run check` and a build (`.github/workflows/ci.yml`), plus a coverage report on the run summary. Pushes to `main` run the same check, then deploy `dist/` to GitHub Pages (`deploy.yml`). The custom domain is set by `public/CNAME`. `puzzles.garand.dev` redirects here from the separate [puzzles-redirect](https://github.com/AntonyGarand/puzzles-redirect) repo.

## Layout

```
src/
  main.ts            app shell: tabs, path routing (/, /daily, /daily/<level>/<n>, /games, /packs, /packs/<id>/<level>/<n>, /game/<id>, /play/<id>, /s/<share code>, /stats, /settings; old #/ links redirect)
  core/              logic and storage, no rendering: types, rng, i18n, store (profile/stats/auto-levelling), skill (level of unplayed games), days (day and streak rules), saves, daily, packs, xp, share codes
  ui/                DOM building blocks: h/s/btn/pad (dom.ts), sheets, help dialog, win/lost panels, confetti, hint overlay, share widget and solve picture (board, result, QR code)
  app/               the shell: feed, path routing (nav.ts), update banner, and card/ (one puzzle card: clock, undo history, hint popup, settings sheet, result)
  pages/             Games, single-game view, Daily, Packs, Profile, Settings
  games/<id>/        one game per folder: index.ts (auto-registered, see docs/ADDING_GAMES.md), style.css, and its own pure logic (gen.ts, rules.ts…)
  kits/<name>/       engines shared by two or more games (sudoku, latin, logic, grid, path, move, push, card, chess, word, sweep, …)
  styles/            design tokens and shared components (neo-brutalist), imported in cascade order by index.css
test/                vitest suites (happy-dom); test/support/ has the shared game mount, board view and resume check
scripts/             Playwright audit + screenshot tools (use your installed Chrome)
```

Lint enforces the layers: `core` never imports `ui`, `app`, `games` or `kits`; `ui` never imports `app`, `games` or `kits`; kits never import games or the app; a game never imports another game or the app. Files stay under 600 lines of code.

## Games

There are 83 games in seven categories (`src/core/categories.ts`). The 20 marked _(opt-in)_ start switched off in the mixed feed; turn them on in Settings, or play them from the Games tab.

- **Logic:** Sudoku, Jigsaw Sudoku, Killer Sudoku, Cross Sums, Unequal, Skyscrapers, Math Cages, Eclipse, Stars, Tents, Tiles, Mines, Bridges, Nonogram, Mosaic, Light Up, Singles, Dominoes, Lights, Code Breaker, Galaxies, Fill, Sightlines, Haunted, Black Box, Logic Grid, Seats; _(opt-in)_ Busy Week, Hidden Rule, Minefield Mower, Queens, Shape Mines, Tetrominoes
- **Paths & links:** Pipes, Connect, Beehive, Tracks, Trail, Loop, Pearls, Untangle, Maze; _(opt-in)_ Mow, Zigzag
- **Numbers:** Target, Merge, Factory; _(opt-in)_ Guess
- **Words:** Anagram, Word Guess, Hunt, Tower; _(opt-in)_ Word Cover
- **Moves:** Slide, Unblock, Push, Gems, Arrange, Arrows, Blocks, Flood, Pegs, Collapse, Swap, Tilt, Echo; _(opt-in)_ Copy Paste, Counted Push, Ice Push, Rings, Tether, Wall Rush, Worms, Wrap Push
- **Cards & chess:** Solitaire, FreeCell, Spider, Pyramid, Chess (mate in 1 or 2); _(opt-in)_ Capture Chess, Ladders
- **Memory & eyes:** Pairs, Gradient

Every game is generated from a seed, has five levels (Easy to Master), a how-to-play tutorial behind its "?" button and an in-game hint button. All games share the same controls, penalties and rewards (see [docs/ADDING_GAMES.md](docs/ADDING_GAMES.md#consistency-rules-actions-punishments-rewards)).

### Which feed?

Puzzle feed has a sister app, [arcade feed](https://github.com/AntonyGarand/arcade-feed), for real-time games. A game belongs in **arcade feed** if any of these is true:

1. **Clock:** a timer or countdown can end the level or set the score.
2. **Things move on their own:** the state changes without player input (falling, flowing, enemies, scrolling).
3. **Timing or reflexes:** when you act matters (a timed reveal, sequence playback, tap windows).
4. **Physical skill:** the result comes from continuous aim or power through a physics simulation.

Otherwise it's a **puzzle** and belongs here: turn-based, discrete moves, and the board waits forever. Move limits, lives, random refills and hidden information are fine. Tie-break: if every animation were instant and the player took an hour per move, would the game play the same? If yes, it's a puzzle. The same genre may exist in both feeds only if the arcade version adds a real-time element (Swap here is turn-based match-3; Memory, which flashes tiles for a moment, lives in arcade feed).

**Word data:**

- **English:** SCOWL, via `wordlist-english`.
- **French:** validation from `an-array-of-french-words`, frequencies from `@zxcvbn-ts/language-fr` (OpenSubtitles, ODC-BY), filtered with `french-badwords-list`.

Each language's dictionary is a lazily loaded chunk.

## Daily challenges

The **Daily** tab has one list of 5 puzzles per difficulty, new every day at 4 am local time, together with the day streak (so a session past midnight still counts for the day before). Lists come from a preset seed mixed with the date, level and game (`src/core/daily.ts`), so everyone gets the same puzzles on the same day.

- Every game has its own rank for the day and the best five make the list, so categories show up in proportion to their size: at most two games per category, and at most one opt-in game per list.
- A new game only takes the slots it wins (about 1 list in 20 changes). Give it a `dailyFrom` date a few days after its release, so players who haven't updated yet get the same lists.
- The first time a player opens a list it's stored in their profile, so it stays put even if a new version adds games.

Each puzzle can be retried until it's solved. Daily results count in the regular stats but never in auto-levelling. A day counts toward the daily streak when at least one list is complete; the Profile tab shows streaks and completed lists per difficulty.

**Streaks** (daily and day streak, `src/core/days.ts`) forgive one missed day a week: a missed day doesn't end the streak if no other day was missed in the 6 days before or after it. It isn't counted either.

## Packs

Every game has a **pack**: 12 set puzzles per difficulty, the same for everyone (seeds from a preset seed mixed with the game, level and number, `src/core/packs.ts`). A solve earns ★, ★★ under par, or ★★★ under par with no mistakes or hints; the best result of each puzzle is kept. Levels up to the player's current level in that game are open (Easy always is), and solving 9 of a level's 12 unlocks the next one. A level with a solve in it stays open if the player's level drops. Pack puzzles have their own save slot and count in the regular stats and XP, but never in auto-levelling. They live at `/packs` (every game's progress), `/packs/<id>` and `/packs/<id>/<level>/<n>`, reached from the Games tab.

## Rush

**Rush** (on the Games tab, `/rush`) is a timed run: solve as many puzzles as you can in 1, 3 or 5 minutes. Only games short enough for the run are dealt (the longest par time depends on its length and on the level), never one of the last three, and rarely two from the same category in a row (`src/core/rush.ts`).

- **Classic** deals each game at your level, capped at Hard and lowered until its par time fits the run. A solve is worth its level: 1 point on Easy, 2 on Medium, 3 on Hard. Par times grow in about the same proportion, so scores compare across levels and getting better at a game never costs points. Classic used to count puzzles solved: those records are kept, and shown apart on the Rush page.
- **Race** starts on Easy and goes up a level every two solves, up to Master. A solve scores one.

A solve deals the next puzzle; a lost puzzle moves on with no point; Skip costs 5 seconds. There are no hints, and the clock pauses while the help sheet is open or the app is hidden. Leaving the run abandons it. Rush puzzles never touch per-game stats, auto-levelling, XP or saves: only the best score per mode and duration is kept.

## Difficulty

Each game starts on **Auto**:

- **Up a level** after 3 clean solves within par time, or 2 flawless solves in under half of par.
- **Down a level** after 2 misses in a row, where a miss is a failure, a skip, or leaving.

Only results at the game's current level count: a Master game tried from the Games tab doesn't move a game that is on Easy.

**Skipping and leaving.** Skip is free before the first move: no miss, and the solve streak goes on. Scrolling away from a started feed puzzle is a miss after a real try: a quarter of its par time, 15 seconds at least and 1 minute at most. That miss is provisional. Coming back to finish the same puzzle (scrolling back, or resuming it from the Games tab) replaces it with the result, and a solve takes back a level drop the leave had caused. Leaving never ends the solve streak.

**Games without results of their own** (`src/core/skill.ts`) start at the highest of:

- the **starting level** in Settings. Changing it applies at once to every one of them, and results from before the change no longer raise them above it;
- the level **proven in the same category**: 3 clean solves among the last 12 results, at that level or very fast one level below, and at least 70% of the results there clean;
- one level below what is proven over **every game**.

A game's first result settles it at the level it was dealt at. From then on, only its own results (or the player) move it.

If you pick a level yourself (on the card or in Settings), it's locked and auto-levelling stops for that game. Choose _Auto_ to turn it back on.

An opt-in game follows its default until the player touches its frequency. If a game becomes opt-in later, it stays on for players who already play it; if it stops being opt-in, it comes on for everyone who never touched it.

## Storage

Everything is in `localStorage`. Tabs open side by side pick up each other's changes. A profile that can't be read is moved to a `puzzle-feed:backup:<time>` key before starting a new one. Unfinished games remember the version of the generator that dealt them (`genVersion`), and are dropped when it changed.

## Telemetry

The live site sends anonymous events (`src/core/analytics.ts`), in batches: puzzles shown, finished and left (game, level, seed, times, mistakes, hints), help and hints opened, levels picked by hand, daily lists opened and completed, Rush scores, and uncaught errors (type and place in the code, never the message). They carry a random id per browser, never the player's name or anything they typed. Page visits go to Google Analytics, ad features off (`index.html`). Settings → _Anonymous stats_ turns it all off.

## Adding a game

See [docs/ADDING_GAMES.md](docs/ADDING_GAMES.md). Any `src/games/<id>/index.ts` that exports a `PuzzleDef` is registered automatically. Generate everything from `ctx.rng`, implement `snapshot()`/`ctx.saved` for resume, use the shared UI building blocks, and write every string with `L(en, fr)`.
