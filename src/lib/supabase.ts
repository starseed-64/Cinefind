import crypto from "node:crypto";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { decryptSecret, encryptSecret, makeSecretHint } from "./crypto-utils";
import {
  mediaKey,
  type AppSettings,
  type CuratedMovie,
  type MediaType,
  type MovieListDetail,
  type MovieListItemRecord,
  type MovieListSummary,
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

interface RawLegacySettingsRow {
  id: number;
  addon_token: string;
  addon_name: string;
  use_rpdb_posters: boolean;
  manifest_version: number;
  updated_at: string;
}

interface RawUserSettingsRow {
  user_id: string;
  addon_token: string;
  addon_name: string;
  use_rpdb_posters: boolean;
  manifest_version: number;
  encrypted_mdblist_key: string | null;
  mdblist_key_hint: string | null;
  encrypted_rpdb_key: string | null;
  rpdb_key_hint: string | null;
  is_owner: boolean;
  created_at: string;
  updated_at: string;
}

interface RawListRow {
  id: string;
  user_id: string | null;
  slug: string;
  title: string;
  description: string;
  seed_tmdb_id: number | null;
  seed_media_type: MediaType | null;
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
  media_type: MediaType | null;
  season_count: number | null;
  episode_count: number | null;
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

function mapUserSettings(row: RawUserSettingsRow): AppSettings {
  const ownerFallbackMdblist =
    row.is_owner && Boolean(process.env.MDBLIST_API_KEY?.trim());
  const ownerFallbackRpdb =
    row.is_owner && Boolean(process.env.RPDB_API_KEY?.trim());

  return {
    addonToken: row.addon_token,
    addonName: row.addon_name,
    useRpdbPosters: row.use_rpdb_posters,
    manifestVersion: row.manifest_version,
    hasMdblistKey: Boolean(row.encrypted_mdblist_key) || ownerFallbackMdblist,
    mdblistKeyHint:
      row.mdblist_key_hint ?? (ownerFallbackMdblist ? "server key" : null),
    hasRpdbKey: Boolean(row.encrypted_rpdb_key) || ownerFallbackRpdb,
    rpdbKeyHint: row.rpdb_key_hint ?? (ownerFallbackRpdb ? "server key" : null),
    isOwner: row.is_owner,
    updatedAt: row.updated_at,
  };
}

function mapItem(row: RawItemRow): MovieListItemRecord {
  return {
    id: row.id,
    listId: row.list_id,
    position: row.position,
    tmdbId: row.tmdb_id,
    mediaType: row.media_type === "tv" ? "tv" : "movie",
    seasonCount: row.season_count ?? null,
    episodeCount: row.episode_count ?? null,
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

function isOwnerEmail(email: string | null | undefined): boolean {
  const configured = process.env.OWNER_EMAIL?.trim().toLowerCase();
  if (!configured || !email) return false;
  return email.trim().toLowerCase() === configured;
}

export async function ensureUserSettings(
  userId: string,
  email?: string | null
): Promise<AppSettings> {
  const sb = getSupabaseServerClient();

  const { data: existing, error: fetchErr } = await sb
    .from("user_settings")
    .select("*")
    .eq("user_id", userId)
    .maybeSingle();

  if (fetchErr) {
    throw new Error(`Failed to fetch user settings: ${fetchErr.message}`);
  }
  if (existing) {
    return mapUserSettings(existing as RawUserSettingsRow);
  }

  let shouldBeOwner = false;
  let addonToken = crypto.randomBytes(16).toString("hex");
  let addonName = "Cinephind Lists";
  let useRpdbPosters = false;
  let manifestVersion = 1;

  if (isOwnerEmail(email)) {
    const { data: existingOwner } = await sb
      .from("user_settings")
      .select("user_id")
      .eq("is_owner", true)
      .limit(1)
      .maybeSingle();

    if (!existingOwner) {
      shouldBeOwner = true;
      const { data: legacy } = await sb
        .from("app_settings")
        .select("*")
        .eq("id", 1)
        .maybeSingle();

      if (legacy) {
        const legacyRow = legacy as RawLegacySettingsRow;
        addonToken = legacyRow.addon_token;
        addonName = legacyRow.addon_name || "Cinephind Lists";
        useRpdbPosters = Boolean(legacyRow.use_rpdb_posters);
        manifestVersion = legacyRow.manifest_version || 1;
      }
    }
  }

  const nowIso = new Date().toISOString();
  const { data: created, error: insertErr } = await sb
    .from("user_settings")
    .insert({
      user_id: userId,
      addon_token: addonToken,
      addon_name: addonName,
      use_rpdb_posters: useRpdbPosters,
      manifest_version: manifestVersion,
      is_owner: shouldBeOwner,
      created_at: nowIso,
      updated_at: nowIso,
    })
    .select("*")
    .single();

  if (insertErr || !created) {
    // Handle concurrent insert race gracefully
    const { data: retry } = await sb
      .from("user_settings")
      .select("*")
      .eq("user_id", userId)
      .maybeSingle();
    if (retry) {
      return mapUserSettings(retry as RawUserSettingsRow);
    }
    throw new Error(
      `Failed to initialize user settings: ${insertErr?.message ?? "unknown"}`
    );
  }

  if (shouldBeOwner) {
    // Seamlessly adopt pre-multi-user lists and AI connections for the owner
    await Promise.all([
      sb.from("movie_lists").update({ user_id: userId }).is("user_id", null),
      sb.from("ai_connections").update({ user_id: userId }).is("user_id", null),
    ]);
  }

  return mapUserSettings(created as RawUserSettingsRow);
}

async function getRawUserSettings(
  userId: string
): Promise<RawUserSettingsRow | null> {
  const sb = getSupabaseServerClient();
  const { data, error } = await sb
    .from("user_settings")
    .select("*")
    .eq("user_id", userId)
    .maybeSingle();
  if (error) {
    throw new Error(`Failed to read user settings: ${error.message}`);
  }
  return (data as RawUserSettingsRow | null) ?? null;
}

export async function getUserSettings(
  userId: string,
  email?: string | null
): Promise<AppSettings> {
  return ensureUserSettings(userId, email);
}

export async function getUserMdblistApiKey(userId: string): Promise<string | null> {
  const row = await getRawUserSettings(userId);
  if (!row) return null;
  if (row.encrypted_mdblist_key) {
    return decryptSecret(row.encrypted_mdblist_key);
  }
  if (row.is_owner && process.env.MDBLIST_API_KEY?.trim()) {
    return process.env.MDBLIST_API_KEY.trim();
  }
  return null;
}

export async function bumpManifestVersionForUser(userId: string): Promise<void> {
  const sb = getSupabaseServerClient();
  const row = await getRawUserSettings(userId);
  if (!row) return;
  await sb
    .from("user_settings")
    .update({
      manifest_version: (row.manifest_version || 1) + 1,
      updated_at: new Date().toISOString(),
    })
    .eq("user_id", userId);
}

export async function updateUserSettings(
  userId: string,
  patch: {
    addonName?: string;
    useRpdbPosters?: boolean;
    mdblistApiKey?: string | null;
    rpdbApiKey?: string | null;
  },
  email?: string | null
): Promise<AppSettings> {
  await ensureUserSettings(userId, email);
  const current = await getRawUserSettings(userId);
  if (!current) {
    throw new Error("Failed to load user settings");
  }

  const updatePayload: Record<string, unknown> = {
    manifest_version: (current.manifest_version || 1) + 1,
    updated_at: new Date().toISOString(),
  };

  if (typeof patch.addonName === "string" && patch.addonName.trim()) {
    updatePayload.addon_name = patch.addonName.trim().slice(0, 64);
  }
  if (typeof patch.useRpdbPosters === "boolean") {
    updatePayload.use_rpdb_posters = patch.useRpdbPosters;
  }
  if (patch.mdblistApiKey === null) {
    updatePayload.encrypted_mdblist_key = null;
    updatePayload.mdblist_key_hint = null;
  } else if (typeof patch.mdblistApiKey === "string" && patch.mdblistApiKey.trim()) {
    const clean = patch.mdblistApiKey.trim();
    updatePayload.encrypted_mdblist_key = encryptSecret(clean);
    updatePayload.mdblist_key_hint = makeSecretHint(clean);
  }
  if (patch.rpdbApiKey === null) {
    updatePayload.encrypted_rpdb_key = null;
    updatePayload.rpdb_key_hint = null;
  } else if (typeof patch.rpdbApiKey === "string" && patch.rpdbApiKey.trim()) {
    const clean = patch.rpdbApiKey.trim();
    updatePayload.encrypted_rpdb_key = encryptSecret(clean);
    updatePayload.rpdb_key_hint = makeSecretHint(clean);
  }

  const sb = getSupabaseServerClient();
  const { data, error } = await sb
    .from("user_settings")
    .update(updatePayload)
    .eq("user_id", userId)
    .select("*")
    .single();

  if (error || !data) {
    throw new Error(`Failed to update settings: ${error?.message ?? "unknown"}`);
  }

  return mapUserSettings(data as RawUserSettingsRow);
}

export interface AddonContext {
  userId: string | null;
  addonToken: string;
  addonName: string;
  useRpdbPosters: boolean;
  manifestVersion: number;
  rpdbApiKey: string | null;
}

export async function resolveAddonContextByToken(
  token: string
): Promise<AddonContext | null> {
  const sb = getSupabaseServerClient();

  const { data: userRow } = await sb
    .from("user_settings")
    .select("*")
    .eq("addon_token", token)
    .maybeSingle();

  if (userRow) {
    const row = userRow as RawUserSettingsRow;
    let rpdbApiKey: string | null = null;
    if (row.encrypted_rpdb_key) {
      rpdbApiKey = decryptSecret(row.encrypted_rpdb_key);
    } else if (row.is_owner && process.env.RPDB_API_KEY?.trim()) {
      rpdbApiKey = process.env.RPDB_API_KEY.trim();
    }
    return {
      userId: row.user_id,
      addonToken: row.addon_token,
      addonName: row.addon_name || "Cinephind Lists",
      useRpdbPosters: Boolean(row.use_rpdb_posters),
      manifestVersion: row.manifest_version || 1,
      rpdbApiKey,
    };
  }

  // Fallback for legacy owner addon token before owner signs up for the first time
  const { data: legacy } = await sb
    .from("app_settings")
    .select("*")
    .eq("id", 1)
    .maybeSingle();

  if (legacy && (legacy as RawLegacySettingsRow).addon_token === token) {
    const { data: existingOwner } = await sb
      .from("user_settings")
      .select("user_id")
      .eq("is_owner", true)
      .limit(1)
      .maybeSingle();
    if (!existingOwner) {
      const legacyRow = legacy as RawLegacySettingsRow;
      return {
        userId: null,
        addonToken: legacyRow.addon_token,
        addonName: legacyRow.addon_name || "Cinephind Lists",
        useRpdbPosters: Boolean(legacyRow.use_rpdb_posters),
        manifestVersion: legacyRow.manifest_version || 1,
        rpdbApiKey: process.env.RPDB_API_KEY?.trim() || null,
      };
    }
  }

  return null;
}

async function hydrateSummaries(rows: RawListRow[]): Promise<MovieListSummary[]> {
  if (rows.length === 0) return [];
  const sb = getSupabaseServerClient();
  const listIds = rows.map((l) => l.id);
  const { data: itemsData, error: itemsError } = await sb
    .from("movie_list_items")
    .select("list_id, poster_url, position, media_type")
    .in("list_id", listIds)
    .order("position", { ascending: true });

  if (itemsError) {
    throw new Error(`Failed to fetch list item previews: ${itemsError.message}`);
  }

  const counts = new Map<string, number>();
  const movieCounts = new Map<string, number>();
  const seriesCounts = new Map<string, number>();
  const posters = new Map<string, string[]>();

  for (const item of itemsData ?? []) {
    const listId = item.list_id as string;
    counts.set(listId, (counts.get(listId) ?? 0) + 1);
    if (item.media_type === "tv") {
      seriesCounts.set(listId, (seriesCounts.get(listId) ?? 0) + 1);
    } else {
      movieCounts.set(listId, (movieCounts.get(listId) ?? 0) + 1);
    }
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
    seedMediaType: row.seed_media_type === "tv" ? "tv" : "movie",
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
    movieCount: movieCounts.get(row.id) ?? 0,
    seriesCount: seriesCounts.get(row.id) ?? 0,
    previewPosters: posters.get(row.id) ?? [],
  }));
}

export async function listMovieLists(
  userId: string,
  options?: { activeOnly?: boolean }
): Promise<MovieListSummary[]> {
  const sb = getSupabaseServerClient();
  let query = sb
    .from("movie_lists")
    .select("*")
    .eq("user_id", userId)
    .order("created_at", { ascending: false });

  if (options?.activeOnly) {
    query = query.eq("is_active", true);
  }

  const { data: lists, error } = await query;
  if (error) {
    throw new Error(`Failed to list movie lists: ${error.message}`);
  }
  return hydrateSummaries((lists ?? []) as RawListRow[]);
}

export async function listActiveListsForAddon(
  userId: string | null
): Promise<MovieListSummary[]> {
  const sb = getSupabaseServerClient();
  let query = sb
    .from("movie_lists")
    .select("*")
    .eq("is_active", true)
    .order("created_at", { ascending: false });

  query = userId === null ? query.is("user_id", null) : query.eq("user_id", userId);

  const { data: lists, error } = await query;
  if (error) {
    throw new Error(`Failed to list addon catalogs: ${error.message}`);
  }
  return hydrateSummaries((lists ?? []) as RawListRow[]);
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
    seedMediaType: row.seed_media_type === "tv" ? "tv" : "movie",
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
  userId: string,
  id: string
): Promise<MovieListDetail | null> {
  const sb = getSupabaseServerClient();
  const { data, error } = await sb
    .from("movie_lists")
    .select("*")
    .eq("id", id)
    .eq("user_id", userId)
    .maybeSingle();

  if (error || !data) return null;
  return hydrateListDetail(data as RawListRow);
}

export async function getMovieListBySlugForAddon(
  userId: string | null,
  slug: string
): Promise<MovieListDetail | null> {
  const sb = getSupabaseServerClient();
  let query = sb
    .from("movie_lists")
    .select("*")
    .eq("slug", slug)
    .eq("is_active", true);

  query = userId === null ? query.is("user_id", null) : query.eq("user_id", userId);

  const { data, error } = await query.maybeSingle();
  if (error || !data) return null;
  return hydrateListDetail(data as RawListRow);
}

export async function getLatestActiveListForAddon(
  userId: string | null
): Promise<MovieListDetail | null> {
  const sb = getSupabaseServerClient();
  let query = sb
    .from("movie_lists")
    .select("*")
    .eq("is_active", true)
    .order("created_at", { ascending: false })
    .limit(1);

  query = userId === null ? query.is("user_id", null) : query.eq("user_id", userId);

  const { data, error } = await query.maybeSingle();
  if (error || !data) return null;
  return hydrateListDetail(data as RawListRow);
}

async function generateUniqueSlug(
  userId: string,
  title: string
): Promise<string> {
  const sb = getSupabaseServerClient();
  const base = slugify(title);
  const { data } = await sb
    .from("movie_lists")
    .select("slug")
    .eq("user_id", userId)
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
  const seen = new Set<string>();
  const rows: Array<Record<string, unknown>> = [];
  for (const item of items) {
    const key = mediaKey(item);
    if (!item.tmdbId || seen.has(key)) continue;
    if (!item.imdbId || !item.imdbId.startsWith("tt")) continue;
    seen.add(key);
    rows.push({
      list_id: listId,
      position: rows.length,
      tmdb_id: item.tmdbId,
      media_type: item.mediaType === "tv" ? "tv" : "movie",
      season_count: item.seasonCount ?? null,
      episode_count: item.episodeCount ?? null,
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

export async function createMovieList(
  userId: string,
  payload: {
    title: string;
    description?: string;
    seedTmdbId?: number | null;
    seedMediaType?: MediaType;
    seedTitle?: string | null;
    seedYear?: string | null;
    seedPosterUrl?: string | null;
    vibePrompt?: string | null;
    items: CuratedMovie[];
  }
): Promise<MovieListDetail> {
  const sb = getSupabaseServerClient();
  const slug = await generateUniqueSlug(userId, payload.title);

  const { data: created, error } = await sb
    .from("movie_lists")
    .insert({
      user_id: userId,
      slug,
      title: payload.title.trim().slice(0, 120),
      description: (payload.description ?? "").trim().slice(0, 500),
      seed_tmdb_id: payload.seedTmdbId ?? null,
      seed_media_type: payload.seedMediaType === "tv" ? "tv" : "movie",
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
      await sb.from("movie_lists").delete().eq("id", listRow.id).eq("user_id", userId);
      throw new Error(`Failed to save list movies: ${itemsError.message}`);
    }
  }

  await bumpManifestVersionForUser(userId);
  return hydrateListDetail(listRow);
}

export async function updateMovieList(
  userId: string,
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
    .eq("user_id", userId)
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

  await bumpManifestVersionForUser(userId);
  return hydrateListDetail(data as RawListRow);
}

export async function deleteMovieList(
  userId: string,
  id: string
): Promise<boolean> {
  const sb = getSupabaseServerClient();
  const { error, count } = await sb
    .from("movie_lists")
    .delete({ count: "exact" })
    .eq("id", id)
    .eq("user_id", userId);

  if (error) {
    throw new Error(`Failed to delete list: ${error.message}`);
  }

  await bumpManifestVersionForUser(userId);
  return (count ?? 0) > 0;
}

export async function markListSyncedToMdblist(
  userId: string,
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
    .eq("id", id)
    .eq("user_id", userId);
}
