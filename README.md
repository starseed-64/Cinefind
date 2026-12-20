<div align="center">

<br />

<img src="docs/cinefind-logo-lockup.png" alt="Cinefind" width="280" />

<br />
<br />

### Start with one - leave with a list.

AI-powered curated lists for **Movies & Documentaries** with **IMDb, Rotten Tomatoes, and Metacritic** scores — synced straight to **Nuvio** or **Stremio Player**, with optional **MDBList** export.

<br />

[**Open Live App →**](https://cinefind-starseed64.vercel.app)

<br />

</div>

---

## Screenshots

### Launcher

An atmospheric 3D-tilted filmstrip backdrop of **64 unique movie & documentary covers** frames a focused, centered search bar.

<img src="docs/screenshots/01-home.jpg" alt="Cinefind launcher with 3D movie and documentary filmstrip background and centered search bar" width="100%" />

### Instant Search (Movies, Documentaries & Docuseries)

Search any film, documentary, or documentary series via TMDB with instant poster previews, ratings, and release years.

<img src="docs/screenshots/02-search.jpg" alt="Cinefind instant TMDB search results for Dune" width="100%" />

### Seed Overview & Curation Controls

Inspect your seed title's backdrop, overview, and rating at a glance. Add an optional vibe prompt, set **release-era boundaries**, pick **8, 12, or 16** titles, and toggle **Include Docuseries** before curating.

<img src="docs/screenshots/03-seed-and-curation.jpg" alt="Dune: Part Two seed banner and Cinefind curation controls" width="100%" />

### Mobile Experience

Responsive layout with a dedicated mobile keyboard-aware search mode that lifts the input and keeps suggested titles visible and scrollable above the on-screen keyboard.

<p align="center">
  <img src="docs/screenshots/04-mobile-home.jpg" alt="Cinefind mobile home screen" width="320" />
</p>

---

## Features

- **Movies, Documentaries & Docuseries** — Discover feature films, standalone documentaries, and serialized docuseries in one place. Documentary lists keep movies and series combined in a single ordered Nuvio row rather than splitting them apart.
- **Guided AI Discovery Q&A** — Multi-select tailoring questions (tone, pacing, narrative depth, and release-era boundaries) with optional follow-up rounds to dial in exactly what you want to watch.
- **Multi-Provider Encrypted AI Vault** — Bring your own API key for **Google Gemini**, **Anthropic Claude**, **OpenAI**, **OpenRouter**, **Groq**, **xAI (Grok)**, **DeepSeek**, **Mistral**, **Perplexity**, **Together AI**, **Fireworks**, **Ollama / Local**, or any custom endpoint. Keys are encrypted server-side with **AES-256-GCM** and scoped per user account via Supabase Auth.
- **Hybrid Smart Engine Fallback** — Works right out of the box using TMDB recommendations, keywords, director filmography, and acclaimed genre overlap, enriched with **IMDb**, **Rotten Tomatoes**, and **Metacritic** ratings via OMDb.
- **Interactive Review & Auto-Replacement Grid** — Remove titles you don't want and Cinefind automatically proposes a replacement, with one-click **undo/revert** if you remove something by accident. Reorder via drag-and-drop or arrows, toggle including the seed title, add titles manually, or refine the lineup with natural language.
- **Single-Row Live Nuvio / Stremio Addon** — Built-in `/addon/<token>/manifest.json` and `/addon/<token>/catalog/<type>/<id>.json` endpoints with CORS enabled and no login wall. Every active saved list appears once as its own clean catalog row in Nuvio (no redundant duplicate rows).
- **Optional RPDB Rating Posters & MDBList Sync** — Toggle posters with embedded rating badges via RatingPosterDB (with TMDB fallback) and push any approved list to **MDBList Watchlist** or static lists.
- **Supabase Auth & Row-Level Security** — Per-user authentication with Postgres RLS protecting `user_settings`, `movie_lists`, `movie_list_items`, `ai_vault`, and `ai_connections`.

---

## How to Use Cinefind

1. **Search a Seed Title** — Start with any movie, documentary, or docuseries from the centered launcher search bar.
2. **Tailor Your Lineup** — Set an optional vibe prompt, **release-era range**, list size (**8, 12, or 16**), and whether to include **docuseries** — or run **Guided AI Discovery** (with multi-select answers and follow-up rounds) after signing in and connecting an AI key.
3. **Curate & Refine** — Swap unwanted titles for automatic replacements (undo anytime), drag or nudge cards to set the exact order, add titles manually, or refine with a prompt.
4. **Publish & Sync** — Click **Save & Publish to Nuvio**. Your list saves to Supabase, bumps your addon manifest version, and syncs live to Nuvio or Stremio Player. Manage or edit any saved list anytime under **My Lists**.

---

## Nuvio & Stremio Setup (Nvidia Shield)

Install the Cinefind addon once:

1. Open **Cinefind** and go to **Nuvio Setup**.
2. Copy your private **Addon Manifest URL** (`https://cinefind-starseed64.vercel.app/addon/<token>/manifest.json`).
3. On your **Nvidia Shield** (or any device), open **Nuvio Player** or **Stremio** *(tip: use the **Nvidia Shield TV** phone app to paste the URL quickly)*.
4. Go to **Settings → Addons → Add Addon**, paste the URL, and confirm installation.
5. Whenever you publish or update a list, each active list appears once in its own catalog row (movies and docuseries combined in your curated order).

---

## MDBList Sync

1. Click **Push to MDBList** from the publish banner or on any saved list in **My Lists**.
2. Choose **MDBList Watchlist** or any existing **MDBList static list**.
3. To create a new static list, create it on [mdblist.com/lists/](https://mdblist.com/lists/) first and click **Refresh**.

---

## Tech Stack

| Layer | Technology |
| --- | --- |
| **Framework** | Next.js 16 (App Router, Turbopack, React 19, TypeScript, Vanilla CSS) |
| **AI & Curation** | Vercel AI SDK v7 (Multi-provider BYOK + optional Vercel AI Gateway) + TMDB Smart Engine |
| **Auth & Security** | Supabase Auth (`@supabase/ssr`), Postgres RLS, AES-256-GCM key encryption |
| **Metadata & Ratings** | TMDB API v3, OMDb API (IMDb, RT, Metacritic), RPDB |
| **List Sync** | Stremio / Nuvio Addon Protocol v3 + MDBList REST API |
| **Hosting** | Vercel (Production HTTPS, public addon endpoints with zero auth wall) |

---

## Local Development

### 1. Install dependencies

```bash
npm install
```

### 2. Configure environment variables

Create `.env.local` in the project root (never commit `.env.local`):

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

### 3. Run the development server

```bash
npm run dev
```

Open [http://localhost:3000](http://localhost:3000).

### 4. Build & verify

```bash
npx tsc --noEmit && npm run lint && npm run build
```

---

## Key Endpoints

| Endpoint | Description |
| --- | --- |
| `GET /addon/:token/manifest.json` | Stremio v3 manifest exposing one combined catalog per active curated list |
| `GET /addon/:token/catalog/:type/list-:slug.json` | Curated items (movies + docuseries combined in order, supports `skip`) |
| `GET /api/movies/search?q=...` | TMDB search for movies, documentaries, and docuseries |
| `POST /api/ai/interview` | Generate multi-round Guided AI Discovery questions |
| `POST /api/recommend` | Curate recommendations, replacements, and refinements |
| `GET / POST / DELETE /api/ai/config` | Read public AI Vault status (never exposes keys), verify & encrypt keys, or remove them |
| `GET / POST /api/lists` & `/api/lists/:id` | Create, read, update, toggle, and delete saved lists |

All addon endpoints return `Access-Control-Allow-Origin: *` and `Cache-Control: no-store, max-age=0` so Nuvio Player always receives fresh lists.
