<div align="center">

<br />

<img src="docs/cinephind-logo-lockup.png" alt="Cinephind — Cinema Curator" width="380" />

<br />
<br />

### Start with one movie.<br />Leave with a watchlist.

<br />

AI-powered movie discovery that pulls similar titles with **IMDb, Rotten Tomatoes, and Metacritic** scores. Curate your lineup in a clean visual review grid and sync finished lists straight to **Nuvio** or **Stremio Player** — with optional **MDBList** support.

<br />

[**Open Live App →**](https://cinephind-starseed64.vercel.app)

<br />

</div>

---

<br />

## Screenshots

<br />

### Discover & Seed Selection

Start by searching any film via TMDB, or pick one of the five modern classics displayed right on the home screen.

<br />

<img src="docs/screenshots/01-home.jpg" alt="Cinephind home screen with logo, search bar, and modern classic movie posters" width="100%" />

<br />
<br />

### Seed Overview & Curation Controls

See your chosen movie's backdrop, runtime, genres, and ratings at a glance. Steer recommendations with an optional mood or decade prompt and choose between **8, 12, or 16** picks.

<br />

<img src="docs/screenshots/02-seed-and-curation.jpg" alt="Inception seed banner and Cinephind curation controls" width="100%" />

<br />
<br />

### Visual Review Grid

Every recommendation is verified with a real IMDb ID (`tt...`) so your Nuvio scrapers play every title cleanly. Remove or restore picks, drag-and-drop or use arrows to reorder, toggle including the seed film, or add extra movies manually before publishing.

<br />

<img src="docs/screenshots/03-review-grid.jpg" alt="Curated movie review grid with posters, ratings, tags, and reorder controls" width="100%" />

<br />
<br />

### Nuvio & Stremio Setup & Nvidia Shield Guide

Copy your private HTTPS addon URL, rename your addon display name, toggle **RPDB Rating Posters**, run a live manifest verification check, or manage your **Encrypted AI Key Vault** right from the setup dashboard.

<br />

<img src="docs/screenshots/04-nuvio-setup.jpg" alt="Nuvio & Stremio Setup screen with Cinephind logo badge, private addon URL, Nvidia Shield instructions, and Encrypted AI Key Vault" width="100%" />

<br />

---

<br />

## Features

<br />

- **Multi-Provider Encrypted AI Vault (Owner PIN Lock)** — Connect **Google Gemini**, **Anthropic Claude**, **OpenAI**, **OpenRouter**, **Groq**, **xAI (Grok)**, **DeepSeek**, **Mistral**, **Perplexity**, **Together AI**, **Fireworks**, **Ollama / Local**, or **any custom AI API** (with custom model IDs & base URLs) side-by-side and switch with one click. Keys are encrypted server-side with **AES-256-GCM**, gated by your **Owner PIN** (`scrypt` + signed `HttpOnly` session cookie), and never returned to the browser or exposed to visitors.
- **Guided AI Discovery Q&A** — When AI is connected, Cinephind asks focused tailoring questions (e.g. courtroom tension vs. espionage craft, pacing, tone, era) with an optional follow-up round to pinpoint exactly the style of films you want.
- **Hybrid Recommendation Engine** — Powered by your connected LLM (or **Vercel AI Gateway**) via AI SDK v7 with automatic JSON fallback for reasoning & open-weight models, plus a multi-signal **Cinephind Smart Engine** fallback combining TMDB recommendations, keywords, director filmography, and acclaimed genre matches.
- **Verified IMDb & Critic Ratings** — Every film is resolved against TMDB for a valid IMDb ID (`tt...`) and enriched with **IMDb**, **Rotten Tomatoes**, **Metacritic**, and **TMDB** scores via OMDb.
- **Full Pre-Publish & Post-Publish Studio** — Rename lists, add notes, **Refine Lineup** with natural language prompts, keep/remove/restore movies, drag-and-drop or click arrows to reorder, include or exclude the seed movie, manually add films, generate extra unique picks, or reload any saved list back into the Studio to edit.
- **Native Nuvio / Stremio Addon Protocol** — Built-in `/addon/<token>/manifest.json` and `/addon/<token>/catalog/movie/<id>.json` endpoints with CORS enabled and no login wall so your Nvidia Shield can reach them 24/7 over HTTPS.
- **Auto-Updating "Latest Curated List" Row** — Saving a new list updates the `Latest Curated List` row in Nuvio immediately without reinstalling the addon.
- **Optional RPDB Rating Posters** — Toggle posters with embedded IMDb/RT score badges via RatingPosterDB with automatic TMDB fallback.
- **MDBList Sync** — Push any approved list directly to your **MDBList Watchlist** or any existing **MDBList static list**.
- **Row-Level Secured Supabase Database** — Postgres tables (`movie_lists`, `movie_list_items`, `ai_vault`, `ai_connections`, `app_settings`) protected with RLS and a server-only secret header (`x-app-secret`) so direct anonymous reads return empty results.

<br />

---

<br />

## How to Use Cinephind

<br />

### 1. Connect Any AI API (Optional) & Pick a Seed Movie

Click **Connect AI** in the top bar to save one or more AI APIs (**Gemini, Claude, OpenAI, OpenRouter, Groq, Grok, DeepSeek, Mistral, Perplexity, Together, Fireworks, Ollama, or any custom endpoint**) inside your PIN-protected Encrypted AI Vault — or start straight away with the built-in Smart Engine. Search for any movie or click one of the five featured classic posters to begin.

<br />

### 2. Guided Discovery or Quick Curate

- With AI unlocked, click **Guided AI Discovery** (or **Connect AI for Guided Q&A** if locked/unconfigured) to let Cinephind ask quick tailoring questions (like *Argo* courtroom/political tension vs. heist pacing) and optionally refine with a follow-up round.
- Or add an optional vibe prompt (for example: *"slow-burn psychological tension, 2000s+, hidden gems"*), select **8, 12, or 16** picks, and click **Curate Similar Movies**.

<br />

### 3. Review & Refine Your Lineup

- Use **Refine Lineup** to steer the active list with a natural-language instruction (e.g. *"more courtroom tension, fewer sci-fi picks, 1990s+"*).
- Click **`×`** on any movie card to exclude it (click **Restore to List** below if you change your mind).
- Drag cards or use the **`←` / `→`** buttons to set the exact order shown in Nuvio.
- Toggle **Include "\<Seed Movie\>"** if you want the original film at `#1`.
- Use **Add Movie** to search TMDB and insert specific films manually, or **Generate More Picks** to append fresh unique recommendations.
- Edit the **Nuvio List Title** and optional note.

<br />

### 4. Publish to Nuvio & Edit Anytime

Click **Save & Publish to Nuvio**. Your list is saved to Supabase, bumped in your addon manifest, and immediately available to Nuvio or Stremio Player. Under **My Cinephind Lists**, you can manage, toggle visibility, delete, or click **Open Editor** to reopen and modify any saved list.

<br />

---

<br />

## Nuvio & Stremio Setup (Nvidia Shield)

<br />

You only need to install the Cinephind addon once:

<br />

1. Open **Cinephind** and go to the **Nuvio & Stremio Setup** tab.
2. Copy your private **Addon Manifest URL** (looks like `https://cinephind-starseed64.vercel.app/addon/<token>/manifest.json`).
3. On your **Nvidia Shield** (or any device), open **Nuvio Player** or **Stremio** *(tip: use the **Nvidia Shield TV** phone app to paste the URL quickly)*.
4. In Nuvio, go to **Settings → Addons → Add Addon** and paste the URL (in Stremio, paste it into the Addons search bar) and confirm installation.
5. Your **`Latest Curated List`** row on Home updates automatically every time you save a new list.
6. Whenever you want newly named lists to appear as **separate Home rows**, tap **Refresh / Reload Addons** once inside settings (or reinstall the manifest URL in Stremio).

<br />

---

<br />

## MDBList Sync

<br />

1. Click **Push to MDBList** from the publish banner or on any saved list in **My Cinephind Lists**.
2. Choose **MDBList Watchlist** (always writable via API and synced to Nuvio Library when MDBList is enabled) or select any of your **MDBList static lists**.
3. If you want a separate static list on MDBList, create it on [`mdblist.com/lists/`](https://mdblist.com/lists/) first, then click **Refresh** in the modal *(MDBList's API does not support creating new static lists remotely)*.

<br />

---

<br />

## Connecting Your AI Keys (Encrypted Vault or Vercel AI Gateway)

<br />

Cinephind works out of the box using its multi-signal **Smart Engine** (TMDB recommendations, keywords, director filmography, and acclaimed genre overlap enriched with OMDb ratings).

To unlock **Guided AI Discovery Q&A** and deep LLM curation:

<br />

1. Click **Connect AI** in the top navigation bar (or **Connect AI API** on the **Nuvio & Stremio Setup** tab).
2. Pick any provider (**Google Gemini**, **Anthropic Claude**, **OpenAI**, **OpenRouter**, **Groq**, **xAI (Grok)**, **DeepSeek**, **Mistral**, **Perplexity**, **Together AI**, **Fireworks AI**, **Ollama / Local**, or **Any Custom API** with selectable protocol & base URL).
3. Choose a preset model or enter any **Custom Model ID**, paste your API key, and set an **Owner PIN**.
4. Cinephind verifies your key, encrypts it with **AES-256-GCM** using `APP_DB_SECRET`, and stores only the ciphertext in Supabase — visitors cannot read your keys, unlock your vault, or spend your quota without your PIN.
5. Save as many AI APIs as you want and click **Use** anytime to switch your active model.
6. *(Optional alternative)* You can also activate **Vercel AI Gateway** credits on your team for automatic gateway fallback via `AI_GATEWAY_MODEL` (`google/gemini-2.5-flash` by default).

<br />

---

<br />

## Tech Stack

<br />

| Layer | Technology |
| --- | --- |
| **Framework** | Next.js 16 (App Router, TypeScript, Vanilla CSS) |
| **AI & Curation** | Vercel AI SDK v7 (Multi-provider BYOK: Gemini, Claude, OpenAI, OpenRouter, Groq, xAI, DeepSeek, Mistral, Perplexity, Custom + Vercel AI Gateway) + TMDB Smart Engine |
| **Security & Vault** | AES-256-GCM key encryption, `scrypt` Owner PIN hashing, HMAC-signed `HttpOnly` session cookies |
| **Metadata & Ratings** | TMDB API v3, OMDb API (IMDb, RT, Metacritic), RPDB |
| **List Sync** | Stremio / Nuvio Addon Protocol v3 + MDBList REST API |
| **Database** | Supabase Postgres (Row-Level Security + `x-app-secret` gating) |
| **Hosting** | Vercel (Production HTTPS, zero auth wall on addon endpoints) |

<br />

---

<br />

## Local Development

<br />

### 1. Install dependencies

```bash
npm install
```

<br />

### 2. Configure environment variables

Create a `.env.local` file in the project root with these variables (never commit `.env.local`):

```bash
SUPABASE_URL=https://<your-project>.supabase.co
SUPABASE_PUBLISHABLE_KEY=<your-publishable-key>
APP_DB_SECRET=<random-64-hex-secret>

TMDB_API_KEY=<your-tmdb-api-key>
TMDB_READ_ACCESS_TOKEN=<your-tmdb-v4-read-token>
OMDB_API_KEY=<your-omdb-api-key>
MDBLIST_API_KEY=<your-mdblist-api-key>
RPDB_API_KEY=<your-rpdb-api-key>

AI_GATEWAY_MODEL=google/gemini-2.5-flash
```

<br />

### 3. Run the development server

```bash
npm run dev
```

Open [http://localhost:3000](http://localhost:3000) in your browser.

<br />

### 4. Build & verify

```bash
npx tsc --noEmit && npm run lint && npm run build
```

<br />

---

<br />

## Addon & AI Vault Endpoints

<br />

| Endpoint | Description |
| --- | --- |
| `GET /addon/:token/manifest.json` | Stremio v3 manifest listing `Latest Curated List` and every active curated list |
| `GET /addon/:token/catalog/movie/latest.json` | Movies in the most recently created active list |
| `GET /addon/:token/catalog/movie/list-:slug.json` | Movies in a specific curated list (supports optional `skip` pagination) |
| `GET / POST / DELETE /api/ai/config` | Read public Vault status (never exposes keys), verify & encrypt a new API key, or remove it (PIN-protected) |
| `POST /api/ai/unlock` & `POST /api/ai/lock` | Unlock the AI Vault with your Owner PIN (sets HMAC-signed `HttpOnly` cookie) or lock the session |
| `POST /api/ai/interview` | Generate multi-round Guided AI Discovery questions tailored to your seed movie |

<br />

All addon endpoints return `Access-Control-Allow-Origin: *` and `Cache-Control: no-store, max-age=0` so Nuvio Player always receives fresh lists.

<br />
