import { isYearWithinBounds, type ReleaseYearBounds } from "./year-bounds";
import type { CuratedMovie } from "./types";

export interface RemovalRecord {
  id: string;
  removedMovie: CuratedMovie;
  originalActiveIndex: number;
  replacementTmdbId: number | null;
  replacementTitle: string | null;
  status: "replacing" | "replaced" | "none";
}

export interface ReplacementState {
  recommendations: CuratedMovie[];
  removedIds: Set<number>;
  removalHistory: RemovalRecord[];
  replacementQueue: CuratedMovie[];
}

export function pickReplacementFromQueue(
  queue: CuratedMovie[],
  excludedTmdbIds: Set<number>,
  bounds: ReleaseYearBounds
): { picked: CuratedMovie | null; remainingQueue: CuratedMovie[] } {
  const remainingQueue: CuratedMovie[] = [];
  let picked: CuratedMovie | null = null;

  for (const candidate of queue) {
    if (
      !picked &&
      !excludedTmdbIds.has(candidate.tmdbId) &&
      isYearWithinBounds(candidate.releaseYear, bounds)
    ) {
      picked = candidate;
      continue;
    }
    if (!excludedTmdbIds.has(candidate.tmdbId)) {
      remainingQueue.push(candidate);
    }
  }

  return { picked, remainingQueue };
}

export function insertReplacementAtRemovedMovie(
  recommendations: CuratedMovie[],
  removedTmdbId: number,
  replacement: CuratedMovie
): CuratedMovie[] {
  if (recommendations.some((m) => m.tmdbId === replacement.tmdbId)) {
    return recommendations;
  }

  const idx = recommendations.findIndex((m) => m.tmdbId === removedTmdbId);
  if (idx < 0) {
    return [...recommendations, replacement];
  }

  return [
    ...recommendations.slice(0, idx + 1),
    replacement,
    ...recommendations.slice(idx + 1),
  ];
}

export function revertRemovalTransition(
  state: ReplacementState,
  target: { swapId?: string; removedTmdbId?: number }
): ReplacementState & { revertedRecord: RemovalRecord | null } {
  let recordIdx = -1;
  if (target.swapId) {
    recordIdx = state.removalHistory.findIndex((r) => r.id === target.swapId);
  } else if (typeof target.removedTmdbId === "number") {
    for (let i = state.removalHistory.length - 1; i >= 0; i--) {
      if (state.removalHistory[i].removedMovie.tmdbId === target.removedTmdbId) {
        recordIdx = i;
        break;
      }
    }
  }

  if (recordIdx < 0) {
    if (
      typeof target.removedTmdbId === "number" &&
      state.removedIds.has(target.removedTmdbId)
    ) {
      const nextRemoved = new Set(state.removedIds);
      nextRemoved.delete(target.removedTmdbId);
      return {
        recommendations: state.recommendations,
        removedIds: nextRemoved,
        removalHistory: state.removalHistory,
        replacementQueue: state.replacementQueue,
        revertedRecord: null,
      };
    }
    return { ...state, revertedRecord: null };
  }

  const record = state.removalHistory[recordIdx];
  const nextRemoved = new Set(state.removedIds);
  nextRemoved.delete(record.removedMovie.tmdbId);

  let nextRecs = [...state.recommendations];
  let nextQueue = [...state.replacementQueue];

  const replacementId = record.replacementTmdbId;
  const replacementIdx =
    replacementId !== null && !nextRemoved.has(replacementId)
      ? nextRecs.findIndex((m) => m.tmdbId === replacementId)
      : -1;

  if (replacementIdx >= 0) {
    const replacementMovie = nextRecs[replacementIdx];
    const originalMovie =
      nextRecs.find((m) => m.tmdbId === record.removedMovie.tmdbId) ??
      record.removedMovie;

    // Place the original movie into the replacement's current slot, then drop the old removed duplicate.
    nextRecs[replacementIdx] = originalMovie;
    nextRecs = nextRecs.filter(
      (m, i) => i === replacementIdx || m.tmdbId !== originalMovie.tmdbId
    );

    if (!nextQueue.some((m) => m.tmdbId === replacementMovie.tmdbId)) {
      nextQueue = [replacementMovie, ...nextQueue];
    }
  } else if (!nextRecs.some((m) => m.tmdbId === record.removedMovie.tmdbId)) {
    const insertIdx = Math.max(
      0,
      Math.min(record.originalActiveIndex, nextRecs.length)
    );
    nextRecs.splice(insertIdx, 0, record.removedMovie);
  }

  const nextHistory = state.removalHistory.filter((_, i) => i !== recordIdx);

  return {
    recommendations: nextRecs,
    removedIds: nextRemoved,
    removalHistory: nextHistory,
    replacementQueue: nextQueue,
    revertedRecord: record,
  };
}
