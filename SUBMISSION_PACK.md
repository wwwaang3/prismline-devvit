# PRISMLINE — Devpost Submission Pack (Reddit's Game of the Day Hackathon)

## 1. Copy-Paste Devpost Fields

- **Project Name / Title:**
  `PRISMLINE`

- **Tagline (Short Pitch):**
  `90-second daily optical prism puzzle for Reddit — route Cyan, Amber & Magenta lasers, fuse beams in combiners, and share spoiler-free scores in the comments.`

- **Public GitHub Repository URL:**
  `https://github.com/wwwaang3/prismline-devvit`

- **Live Playable Preview URL (GitHub Pages Standalone Mode):**
  `https://wwwaang3.github.io/prismline-devvit/`

- **Built With:**
  `devvit`, `devvit-web`, `typescript`, `react`, `tailwindcss`, `vite`, `hono`, `redis`, `svg`, `web-audio-api`

---

## 2. Project Story (Copy-Paste into Devpost Description)

### Inspiration
Daily puzzle threads thrive on Reddit when every player gets the exact same compact challenge, can finish in ~90 seconds without reading a manual, and can immediately compare spoiler-free results in the comments. We built **PRISMLINE** natively on **Devvit Web** to capture the tactile clarity of tabletop laser-mirror kits inside an obsidian-glass Reddit Interactive Post.

### What it does
- **3-Stage Daily Optical Ladder:** Each UTC day delivers three calibrated stages — **Warmup (5×5)**, **Core (6×6)**, and **Master (6×6)** — plus a **365-Day Archive** picker (`Day #1` to `Day #365`) so players and judges can sample multiple daily seeds immediately.
- **Additive Chromatic Optics:** Rotate **Mirrors** (`/` `\`), **Dichroic Splitters** (`+`), **Directional Prism Bends** (`└`), and **Chromatic Combiners** (`▷`) by tapping or using `WASD`/Arrow keys + `Space` (`U` undo, `R` reset). Combine primary **Cyan**, **Amber**, and **Magenta** lasers into **Emerald**, **Violet**, **Coral**, and **Prism White** crystal targets.
- **Native Reddit Ecosystem Loop:**
  - **Custom Inline Splash (`splash.html`):** Lightweight Reddit feed card displaying today's Day #, puzzle title, Par, and active streak before expanding seamlessly into `game.html`.
  - **Server-Verified Scores & Redis Leaderboards:** `POST /api/complete` re-simulates the player's submitted tile rotations server-side using the shared optical engine, validates legality & minimum moves, updates daily streaks, increments the community move histogram, and records rankings via Redis sorted sets (`zAdd` / `zRange`).
  - **1-Click Spoiler-Free Comment Sharing:** `POST /api/share-comment` posts an emoji-grid summary (`PRISMLINE Day #... | ★★★ | 19/19 moves | 🟩🟩🟩`) directly onto the Interactive Post comments with a Redis 1-comment-per-user-per-day guard.
  - **Moderator Menu & Install Trigger:** Includes `Create Daily PRISMLINE Post`, `Create Archive Day PRISMLINE Post` (with modal form), and `onAppInstall` trigger.
- **Transparent Web Preview Fallback:** Outside Reddit's Devvit runtime (e.g. GitHub Pages preview), PRISMLINE smoothly falls back to `localStorage` persistence and clearly labeled simulated community stats.

### How we built it
- **Shared Deterministic Ray-Tracer & BFS Generator (`src/shared/`):** Implemented fixed-point bitwise beam propagation over `(row, col, dir)` so intersecting beams merge order-independently and closed mirror/splitter loops terminate in bounded steps. A constructive puzzle generator paired with an exact minimum-tap BFS solver validates every puzzle in our 365-day calendar (`1,095` total puzzles).
- **Devvit Web Backend (`src/server/`):** Built with Hono on Node 22 and `@devvit/web/server` (`redis`, `reddit`, `context`) with dependency-injected unit tests verifying server re-simulation, anti-cheat move clamping, streak continuity, and comment sharing guards.
- **Obsidian-Glass SVG Client (`src/client/`):** React 19 + Tailwind CSS v4 + crisp vector SVG laser rendering with Web Audio tactile chimes and colorblind-accessible crystal channel indicators (`C`, `A`, `M`, `C+A`, `C+M`, `A+M`, `ALL`).

### Challenges we ran into
Ensuring generated puzzles never contain unused rotatable tiles or shorter unintended shortcuts required running exact BFS verification directly inside the generator and rejecting any candidate whose optimal BFS path leaves any rotatable component un-traversed.

### Accomplishments that we're proud of
- **1,095 verified daily puzzles (`365 × 3`)** tested in ~0.5 seconds via exact BFS solver (`optimalMoves <= par`).
- Zero-dependency crisp SVG laser optics and full keyboard + touch support fitting comfortably in both desktop and mobile viewports.

---

## 3. Minimal 3-Command Reddit Launch Guide (To Generate Required Devpost URLs)

Hackathon requires two Reddit URLs on Devpost (**no demo video is required**):
1. Your Devvit App URL (`https://developers.reddit.com/apps/<your-app-slug>`)
2. A live Demo Post URL on your test subreddit (`https://www.reddit.com/r/<your_test_subreddit>/comments/...`)

From the repository root (with Node >= 22):

```bash
# 1. Authenticate with your Reddit developer account (opens browser OAuth once)
npx devvit login

# 2. Build & upload the app bundle to Reddit's App Directory (update "name" in devvit.json if slug is taken)
npm run build && npx devvit upload

# 3. Install & launch an interactive playtest post in your test subreddit (<200 members)
npx devvit playtest r/<your_test_subreddit>
```

Once `devvit playtest` prints your app URL and installs into `r/<your_test_subreddit>`, use the subreddit's **Create Daily PRISMLINE Post** menu item (or open the auto-created `onAppInstall` post), copy the Reddit post URL and `developers.reddit.com/apps/...` URL, and paste them into Devpost before **Dec 8, 6:00 PM PST**.
