import type { MdblistUserList } from "./types";

const MDBLIST_BASE = "https://api.mdblist.com";

interface MdblistRawList {
  id: number;
  name: string;
  slug: string;
  description?: string;
  mediatype?: string;
  items?: number;
  movies?: number;
  shows?: number;
  dynamic?: boolean;
  private?: boolean;
  user_name?: string;
}

export interface MdblistModifyResult {
  added: { movies: number; shows: number };
  existing: { movies: number; shows: number };
  notFound: { movies: number; shows: number };
}

function getApiKey(): string {
  const key = process.env.MDBLIST_API_KEY;
  if (!key) {
    throw new Error("Missing MDBLIST_API_KEY environment variable");
  }
  return key;
}

function mapList(raw: MdblistRawList): MdblistUserList {
  return {
    id: raw.id,
    name: raw.name,
    slug: raw.slug,
    description: raw.description ?? "",
    mediatype: raw.mediatype ?? "movie",
    items: raw.items ?? 0,
    movies: raw.movies ?? 0,
    shows: raw.shows ?? 0,
    dynamic: Boolean(raw.dynamic),
    private: Boolean(raw.private),
    userName: raw.user_name,
  };
}

export async function getMdblistUserLists(): Promise<{
  lists: MdblistUserList[];
  staticLists: MdblistUserList[];
  dynamicLists: MdblistUserList[];
}> {
  const apiKey = getApiKey();
  const res = await fetch(
    `${MDBLIST_BASE}/lists/user?apikey=${encodeURIComponent(apiKey)}`,
    {
      headers: { Accept: "application/json" },
      signal: AbortSignal.timeout(8000),
      cache: "no-store",
    }
  );

  if (!res.ok) {
    const text = await res.text().catch(() => "");
    throw new Error(
      `MDBList lists fetch failed (${res.status}): ${text.slice(0, 180)}`
    );
  }

  const rawLists = (await res.json()) as MdblistRawList[];
  const lists = Array.isArray(rawLists) ? rawLists.map(mapList) : [];
  const staticLists = lists.filter((l) => !l.dynamic);
  const dynamicLists = lists.filter((l) => l.dynamic);

  return { lists, staticLists, dynamicLists };
}

async function modifyListEndpoint(
  path: string,
  movies: Array<{ imdbId: string; tmdbId?: number }>
): Promise<MdblistModifyResult> {
  const apiKey = getApiKey();
  const payload = {
    movies: movies
      .filter((m) => m.imdbId && m.imdbId.startsWith("tt"))
      .map((m) => ({ imdb: m.imdbId })),
  };

  if (payload.movies.length === 0) {
    return {
      added: { movies: 0, shows: 0 },
      existing: { movies: 0, shows: 0 },
      notFound: { movies: 0, shows: 0 },
    };
  }

  const res = await fetch(
    `${MDBLIST_BASE}${path}?apikey=${encodeURIComponent(apiKey)}`,
    {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Accept: "application/json",
      },
      body: JSON.stringify(payload),
      signal: AbortSignal.timeout(12000),
    }
  );

  if (!res.ok) {
    const text = await res.text().catch(() => "");
    throw new Error(
      `MDBList push failed (${res.status}): ${text.slice(0, 220)}`
    );
  }

  const data = (await res.json()) as {
    added?: { movies?: number; shows?: number };
    existing?: { movies?: number; shows?: number };
    not_found?: { movies?: number; shows?: number };
  };

  return {
    added: {
      movies: data.added?.movies ?? 0,
      shows: data.added?.shows ?? 0,
    },
    existing: {
      movies: data.existing?.movies ?? 0,
      shows: data.existing?.shows ?? 0,
    },
    notFound: {
      movies: data.not_found?.movies ?? 0,
      shows: data.not_found?.shows ?? 0,
    },
  };
}

export async function pushToMdblistStaticList(
  listId: number,
  movies: Array<{ imdbId: string; tmdbId?: number }>
): Promise<MdblistModifyResult> {
  return modifyListEndpoint(`/lists/${listId}/items/add`, movies);
}

export async function pushToMdblistWatchlist(
  movies: Array<{ imdbId: string; tmdbId?: number }>
): Promise<MdblistModifyResult> {
  return modifyListEndpoint("/watchlist/items/add", movies);
}
