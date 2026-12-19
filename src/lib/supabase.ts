import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import type {
  AppSettings,
  CuratedMovie,
  MovieListDetail,
  MovieListItemRecord,
  MovieListSummary,
} from "./types";

let cachedClient: SupabaseClient | null = null;

export function getSupabaseServerClient(): SupabaseClient {
  if (cachedClient) return cachedClient;

  const url = process.env.SUPABASE_URL;
  const publishableKey = process.env.SUPABASE_PUBLISHABLE_KEY;
  const appSecret = process.env.APP_DB_SECRET;

  if (!url || !publishableKey || !appSecret) {
    throw new Error(
      "Missing Supabase server environment variables (SUPABASE_URL, SUPABASE_PUBLISHABLE_KEY, APP_DB_SECRET)"
    );
  }

  cachedClient = createClient(url, publishableKey, {
    auth: {
      persistSession: false,
      autoRefreshToken: false,
    },
    global: {
      headers: {
        "x-app-secret": appSecret,
      },
    },
  });

  return cachedClient;
}

interface RawSettingsRow {
  id: number;
  addon_token: string;
  addon_name: string;
  use_rpdb_posters: boolean;
  manifest_version: number;
  updated_at: string;
}

interface RawListRow {
  id: string;
  slug: string;
  title: string;
  description: string;
  seed_tmdb_id: number | null;
  seed_title: string | null;
  seed_year: string | null;
  seed_poster_url: string | null;
  vibe_prompt: string | null;
  is_active: boolean;
  mdblist_list_id: number | null;
  mdblist_list_name: string | null;
  mdblist_synced_at: string | null;
  created_at: string;
  updated_at: string;
}

interface RawItemRow {
  id: string;
  list_id: string;
  position: number;
  tmdb_id: number;
  imdb_id: string;
  title: string;
  release_year: string | null;
  poster_url: string | null;
  backdrop_url: string | null;
  overview: string | null;
  genres: string[] | null;
  runtime_minutes: number | null;
  tmdb_rating: number | string | null;
  imdb_rating: string | null;
  rt_score: string | null;
  metacritic_score: string | null;
  curator_reason: string | null;
  match_tag: string | null;
  is_seed: boolean;
  created_at: string;
}

function mapSettings(row: RawSettingsRow): AppSettings {
  return {
    addonToken: row.addon_token,
    addonName: row.addon_name,
    useRpdbPosters: row.use_rpdb_posters,
    manifestVersion: row.manifest_version,
    updatedAt: row.updated_at,
  };
}

function mapItem(row: RawItemRow): MovieListItemRecord {
  return {
    id: row.id,
    listId: row.list_id,
    position: row.position,
    tmdbId: row.tmdb_id,
    imdbId: row.imdb_id,
    title: row.title,
    releaseYear: row.release_year ?? "",
    posterUrl: row.poster_url,
    backdropUrl: row.backdrop_url,
    overview: row.overview ?? "",
    genres: Array.isArray(row.genres) ? row.genres : [],
    runtimeMinutes: row.runtime_minutes,
    tmdbRating:
      row.tmdb_rating !== null && row.tmdb_rating !== undefined
        ? Number(row.tmdb_rating)
        : null,
    imdbRating: row.imdb_rating,
    rtScore: row.rt_score,
    metacriticScore: row.metacritic_score,
    curatorReason: row.curator_reason ?? "",
    matchTag: row.match_tag ?? "",
    isSeed: row.is_seed,
    createdAt: row.created_at,
  };
}

function slugify(title: string): string {
  const base = title
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 48);
  return base || "curated-list";
}

export async function getAppSettings(): Promise<AppSettings> {
  const sb = getSupabaseServerClient();
  const { data, error } = await sb
    .from("app_settings")
    .select("*")
    .eq("id", 1)
    .single();

  if (error || !data) {
    throw new Error(`Failed to fetch app settings: ${error?.message ?? "not found"}`);
  }

  return mapSettings(data as RawSettingsRow);
}

export async function bumpManifestVersion(): Promise<void> {
  const sb = getSupabaseServerClient();
  const current = await getAppSettings();
  await sb
    .from("app_settings")
    .update({
      manifest_version: current.manifestVersion + 1,
      updated_at: new Date().toISOString(),
    })
    .eq("id", 1);
}

export async function updateAppSettings(patch: {
  addonName?: string;
  useRpdbPosters?: boolean;
}): Promise<AppSettings> {
  const sb = getSupabaseServerClient();
  const current = await getAppSettings();

  const updatePayload: Record<string, unknown> = {
    manifest_version: current.manifestVersion + 1,
    updated_at: new Date().toISOString(),
  };

  if (typeof patch.addonName === "string" && patch.addonName.trim()) {
    updatePayload.addon_name = patch.addonName.trim().slice(0, 64);
  }
  if (typeof patch.useRpdbPosters === "boolean") {
    updatePayload.use_rpdb_posters = patch.useRpdbPosters;
  }

  const { data, error } = await sb
    .from("app_settings")
    .update(updatePayload)
    .eq("id", 1)
    .select("*")
    .single();

  if (error || !data) {
    throw new Error(`Failed to update settings: ${error?.message ?? "unknown"}`);
  }

  return mapSettings(data as RawSettingsRow);
}

export async function listMovieLists(options?: {
  activeOnly?: boolean;
}): Promise<MovieListSummary[]> {
  const sb = getSupabaseServerClient();
  let query = sb
    .from("movie_lists")
    .select("*")
    .order("created_at", { ascending: false });

  if (options?.activeOnly) {
    query = query.eq("is_active", true);
  }

  const { data: lists, error } = await query;
  if (error) {
    throw new Error(`Failed to list movie lists: ${error.message}`);
  }

  const rows = (lists ?? []) as RawListRow[];
  if (rows.length === 0) return [];

  const listIds = rows.map((l) => l.id);
  const { data: itemsData, error: itemsError } = await sb
    .from("movie_list_items")
    .select("list_id, poster_url, position")
    .in("list_id", listIds)
    .order("position", { ascending: true });

  if (itemsError) {
    throw new Error(`Failed to fetch list item previews: ${itemsError.message}`);
  }

  const counts = new Map<string, number>();
  const posters = new Map<string, string[]>();

  for (const item of itemsData ?? []) {
    const listId = item.list_id as string;
    counts.set(listId, (counts.get(listId) ?? 0) + 1);
    const listPosters = posters.get(listId) ?? [];
    if (listPosters.length < 4 && item.poster_url) {
      listPosters.push(item.poster_url as string);
      posters.set(listId, listPosters);
    }
  }

  return rows.map((row) => ({
    id: row.id,
    slug: row.slug,
    title: row.title,
    description: row.description,
    seedTmdbId: row.seed_tmdb_id,
    seedTitle: row.seed_title,
    seedYear: row.seed_year,
    seedPosterUrl: row.seed_poster_url,
    vibePrompt: row.vibe_prompt,
    isActive: row.is_active,
    mdblistListId: row.mdblist_list_id,
    mdblistListName: row.mdblist_list_name,
    mdblistSyncedAt: row.mdblist_synced_at,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
    itemCount: counts.get(row.id) ?? 0,
    previewPosters: posters.get(row.id) ?? [],
  }));
}

async function hydrateListDetail(row: RawListRow): Promise<MovieListDetail> {
  const sb = getSupabaseServerClient();
  const { data: itemsData, error } = await sb
    .from("movie_list_items")
    .select("*")
    .eq("list_id", row.id)
    .order("position", { ascending: true });

  if (error) {
    throw new Error(`Failed to load list items: ${error.message}`);
  }

  return {
    id: row.id,
    slug: row.slug,
    title: row.title,
    description: row.description,
    seedTmdbId: row.seed_tmdb_id,
    seedTitle: row.seed_title,
    seedYear: row.seed_year,
    seedPosterUrl: row.seed_poster_url,
    vibePrompt: row.vibe_prompt,
    isActive: row.is_active,
    mdblistListId: row.mdblist_list_id,
    mdblistListName: row.mdblist_list_name,
    mdblistSyncedAt: row.mdblist_synced_at,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
    items: ((itemsData ?? []) as RawItemRow[]).map(mapItem),
  };
}

export async function getMovieListById(
  id: string
): Promise<MovieListDetail | null> {
  const sb = getSupabaseServerClient();
  const { data, error } = await sb
    .from("movie_lists")
    .select("*")
    .eq("id", id)
    .maybeSingle();

  if (error || !data) return null;
  return hydrateListDetail(data as RawListRow);
}

export async function getMovieListBySlug(
  slug: string
): Promise<MovieListDetail | null> {
  const sb = getSupabaseServerClient();
  const { data, error } = await sb
    .from("movie_lists")
    .select("*")
    .eq("slug", slug)
    .eq("is_active", true)
    .maybeSingle();

  if (error || !data) return null;
  return hydrateListDetail(data as RawListRow);
}

export async function getLatestActiveList(): Promise<MovieListDetail | null> {
  const sb = getSupabaseServerClient();
  const { data, error } = await sb
    .from("movie_lists")
    .select("*")
    .eq("is_active", true)
    .order("created_at", { ascending: false })
    .limit(1)
    .maybeSingle();

  if (error || !data) return null;
  return hydrateListDetail(data as RawListRow);
}

async function generateUniqueSlug(title: string): Promise<string> {
  const sb = getSupabaseServerClient();
  const base = slugify(title);
  const { data } = await sb
    .from("movie_lists")
    .select("slug")
    .like("slug", `${base}%`);

  const existing = new Set((data ?? []).map((r) => r.slug as string));
  if (!existing.has(base)) return base;

  for (let i = 2; i < 100; i++) {
    const candidate = `${base}-${i}`;
    if (!existing.has(candidate)) return candidate;
  }
  return `${base}-${Date.now().toString(36)}`;
}

function toInsertItemRows(listId: string, items: CuratedMovie[]) {
  const seen = new Set<number>();
  const rows: Array<Record<string, unknown>> = [];
  for (const item of items) {
    if (!item.tmdbId || seen.has(item.tmdbId)) continue;
    if (!item.imdbId || !item.imdbId.startsWith("tt")) continue;
    seen.add(item.tmdbId);
    rows.push({
      list_id: listId,
      position: rows.length,
      tmdb_id: item.tmdbId,
      imdb_id: item.imdbId,
      title: item.title,
      release_year: item.releaseYear || null,
      poster_url: item.posterUrl,
      backdrop_url: item.backdropUrl,
      overview: item.overview || null,
      genres: item.genres ?? [],
      runtime_minutes: item.runtimeMinutes,
      tmdb_rating: item.tmdbRating,
      imdb_rating: item.imdbRating,
      rt_score: item.rtScore,
      metacritic_score: item.metacriticScore,
      curator_reason: item.curatorReason || null,
      match_tag: item.matchTag || null,
      is_seed: Boolean(item.isSeed),
    });
  }
  return rows;
}

export async function createMovieList(payload: {
  title: string;
  description?: string;
  seedTmdbId?: number | null;
  seedTitle?: string | null;
  seedYear?: string | null;
  seedPosterUrl?: string | null;
  vibePrompt?: string | null;
  items: CuratedMovie[];
}): Promise<MovieListDetail> {
  const sb = getSupabaseServerClient();
  const slug = await generateUniqueSlug(payload.title);

  const { data: created, error } = await sb
    .from("movie_lists")
    .insert({
      slug,
      title: payload.title.trim().slice(0, 120),
      description: (payload.description ?? "").trim().slice(0, 500),
      seed_tmdb_id: payload.seedTmdbId ?? null,
      seed_title: payload.seedTitle ?? null,
      seed_year: payload.seedYear ?? null,
      seed_poster_url: payload.seedPosterUrl ?? null,
      vibe_prompt: payload.vibePrompt?.trim() || null,
      is_active: true,
    })
    .select("*")
    .single();

  if (error || !created) {
    throw new Error(`Failed to create list: ${error?.message ?? "unknown"}`);
  }

  const listRow = created as RawListRow;
  const itemRows = toInsertItemRows(listRow.id, payload.items);

  if (itemRows.length > 0) {
    const { error: itemsError } = await sb
      .from("movie_list_items")
      .insert(itemRows);

    if (itemsError) {
      await sb.from("movie_lists").delete().eq("id", listRow.id);
      throw new Error(`Failed to save list movies: ${itemsError.message}`);
    }
  }

  await bumpManifestVersion();
  return hydrateListDetail(listRow);
}

export async function updateMovieList(
  id: string,
  patch: {
    title?: string;
    description?: string;
    isActive?: boolean;
    items?: CuratedMovie[];
  }
): Promise<MovieListDetail | null> {
  const sb = getSupabaseServerClient();
  const updatePayload: Record<string, unknown> = {
    updated_at: new Date().toISOString(),
  };

  if (typeof patch.title === "string" && patch.title.trim()) {
    updatePayload.title = patch.title.trim().slice(0, 120);
  }
  if (typeof patch.description === "string") {
    updatePayload.description = patch.description.trim().slice(0, 500);
  }
  if (typeof patch.isActive === "boolean") {
    updatePayload.is_active = patch.isActive;
  }

  const { data, error } = await sb
    .from("movie_lists")
    .update(updatePayload)
    .eq("id", id)
    .select("*")
    .maybeSingle();

  if (error) {
    throw new Error(`Failed to update list: ${error.message}`);
  }
  if (!data) return null;

  if (Array.isArray(patch.items)) {
    const { error: delErr } = await sb
      .from("movie_list_items")
      .delete()
      .eq("list_id", id);
    if (delErr) {
      throw new Error(`Failed to replace list items: ${delErr.message}`);
    }

    const itemRows = toInsertItemRows(id, patch.items);
    if (itemRows.length > 0) {
      const { error: insErr } = await sb
        .from("movie_list_items")
        .insert(itemRows);
      if (insErr) {
        throw new Error(`Failed to insert updated list items: ${insErr.message}`);
      }
    }
  }

  await bumpManifestVersion();
  return hydrateListDetail(data as RawListRow);
}

export async function deleteMovieList(id: string): Promise<boolean> {
  const sb = getSupabaseServerClient();
  const { error, count } = await sb
    .from("movie_lists")
    .delete({ count: "exact" })
    .eq("id", id);

  if (error) {
    throw new Error(`Failed to delete list: ${error.message}`);
  }

  await bumpManifestVersion();
  return (count ?? 0) > 0;
}

export async function markListSyncedToMdblist(
  id: string,
  mdblistListId: number | null,
  mdblistListName: string
): Promise<void> {
  const sb = getSupabaseServerClient();
  await sb
    .from("movie_lists")
    .update({
      mdblist_list_id: mdblistListId,
      mdblist_list_name: mdblistListName,
      mdblist_synced_at: new Date().toISOString(),
      updated_at: new Date().toISOString(),
    })
    .eq("id", id);
}
