# PRISMLINE — 90-Second Daily Optical Prism & Beam-Routing Puzzle

[![Live Play Preview](https://img.shields.io/badge/Live%20Preview-GitHub%20Pages-22d3ee?style=for-the-badge)](https://wwwaang3.github.io/prismline-devvit/)
[![Built for Reddit Devvit Web](https://img.shields.io/badge/Reddit-Devvit%20Web%200.15.6-ff4500?style=for-the-badge)](https://developers.reddit.com/)
[![License: MIT](https://img.shields.io/badge/License-MIT-34d399?style=for-the-badge)](./LICENSE)

**PRISMLINE** is a native **Reddit Devvit Web** daily puzzle game where players rotate mirrors, chromatic beam splitters, directional prism bends, and beam combiners on an obsidian-glass optical bench to route **Cyan**, **Amber**, and **Magenta** lasers into crystal targets.

Every UTC day drops a calibrated 3-stage optical ladder (**Warmup 5×5 → Core 6×6 → Master 6×6**) with additive color mixing (`Cyan + Amber → Emerald`, `Cyan + Magenta → Violet`, `Amber + Magenta → Coral`, `C + A + M → Prism White`), server-verified scoring, daily streaks, community move histograms, and one-click spoiler-free Reddit comment sharing.

---

## Live Interactive Preview

- **Standalone Web Playtest:** https://wwwaang3.github.io/prismline-devvit/
- **Inline Splash Card Preview:** https://wwwaang3.github.io/prismline-devvit/?splash=1

*(Outside a Reddit Interactive Post host, PRISMLINE seamlessly falls back to `localStorage` persistence and transparently labeled simulated community stats so anyone can sample all 365 daily triplets right in the browser.)*

---

## Visual Tour

| Reddit Inline Splash | Active Combiner & Beam Routing |
| :---: | :---: |
| ![PRISMLINE Reddit Splash](screenshots/01-splash-onboarding.png) | ![PRISMLINE Active Laser Grid](screenshots/02-active-laser-grid.png) |

| Master 6×6 Prism Stage | Victory, Share Card & Community Leaderboard |
| :---: | :---: |
| ![PRISMLINE Master Stage](screenshots/03-master-prism-stage.png) | ![PRISMLINE Victory Modal](screenshots/04-victory-share-leaderboard.png) |

---

## Architecture

```mermaid
flowchart LR
  subgraph RedditClient ["Reddit Interactive Post (React 19 + Tailwind v4 + SVG)"]
    Splash["splash.html (Inline Feed Card)"] -->|requestExpandedMode| Game["game.html (3-Stage Optical Bench)"]
    Game --> EngineClient["src/shared/engine.ts (Deterministic Ray Tracer)"]
    Game -->|Devvit Host| ApiFetch["/api/* REST Client"]
    Game -->|Standalone Web| LocalFallback["localStorage + Simulated Telemetry"]
  end

  subgraph DevvitServer ["Devvit Serverless Backend (Hono + Node 22)"]
    ApiFetch --> DailyRoute["GET /api/daily"]
    ApiFetch --> CompleteRoute["POST /api/complete (Server Re-Simulation)"]
    ApiFetch --> ShareRoute["POST /api/share-comment (1/User/Day Guard)"]
    Menu["Subreddit Mod Menu & Archive Form"] --> CreatePost["reddit.submitCustomPost"]
    Trigger["onAppInstall Trigger"] --> CreatePost
  end

  subgraph RedditInfra ["Reddit Platform & Persistence"]
    CompleteRoute --> Redis[("Devvit Redis (Streaks, Histograms, zRange Leaderboard)")]
    DailyRoute --> Redis
    ShareRoute --> RedditAPI["reddit.submitComment"]
  end
```

---

## Game Mechanics & Native Devvit Features

1. **<3-Second Onboarding & Tactile Controls:**
   - Single tap/click (or keyboard `Arrows`/`WASD` + `Space`/`Enter`) rotates tiles clockwise (`1` move per rotation), with `Undo (U)`, `Reset (R)`, and optional Web Audio chimes (`Mute` toggle).
   - Colorblind-friendly channel pips (`C`, `A`, `M`, `C+A`, `C+M`, `A+M`, `ALL`) accompany every target crystal.
2. **Deterministic Fixed-Point Ray Tracer (`src/shared/engine.ts`):**
   - Bitwise propagation over `(row, col, dir)` guarantees bounded termination even on closed mirror/splitter loops and order-independent additive color mixing.
3. **365-Day Calibrated Archive (`src/shared/generator.ts`):**
   - Constructive optical circuit generator + exact minimum-move BFS solver verifies all **365 daily triplets (1,095 puzzles)** satisfy `optimalMoves <= par` with zero pre-solved starts and zero unused rotatable tiles.
4. **Native Reddit Ecosystem Integration:**
   - **Server-Side Anti-Cheat Verification (`POST /api/complete`):** Server re-generates the UTC day triplet, re-simulates submitted rotations, and clamps forged sub-minimum move counts before updating Redis sorted sets (`zAdd` / `zRange`) and consecutive-day streaks.
   - **Spoiler-Free Comment Sharing (`POST /api/share-comment`):** Posts `PRISMLINE Day #... | ★★★ | moves | 🟩🟩🟩` directly to the Interactive Post comments with a Redis 1-share-per-user-per-day guard.
   - **Subreddit Mod Actions (`devvit.json`):** Moderator menu entries for publishing today's puzzle or any Archive Day (`#1–#365`), plus `onAppInstall` automatic welcome post creation.

---

## Local Development & Verification

```bash
npm install
npm run lint        # ESLint across client, server, and shared code
npm test            # Optical conservation tests + all 1,095 daily puzzles BFS verification + Hono API tests
npm run build       # TypeScript composite build + Vite Devvit client/server bundle
npm run build:pages # Static standalone bundle for GitHub Pages preview
```

### Deploy to Reddit Devvit

```bash
npx devvit login
npx devvit upload
npx devvit playtest r/<your_test_subreddit>
```
