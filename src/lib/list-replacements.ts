import { isYearWithinBounds, type ReleaseYearBounds } from "./year-bounds";
import { mediaKey, type CuratedMovie } from "./types";

export interface RemovalRecord {
  id: string;
  removedMovie: CuratedMovie;
  originalActiveIndex: number;
  replacementKey: string | null;
  replacementTitle: string | null;
  status: "replacing" | "replaced" | "none";
}

export interface ReplacementState {
  recommendations: CuratedMovie[];
  removedKeys: Set<string>;
  removalHistory: RemovalRecord[];
  replacementQueue: CuratedMovie[];
}

export function pickReplacementFromQueue(
  queue: CuratedMovie[],
  excludedKeys: Set<string>,
  bounds: ReleaseYearBounds
): { picked: CuratedMovie | null; remainingQueue: CuratedMovie[] } {
  const remainingQueue: CuratedMovie[] = [];
  let picked: CuratedMovie | null = null;

  for (const candidate of queue) {
    const key = mediaKey(candidate);
    if (
      !picked &&
      !excludedKeys.has(key) &&
      isYearWithinBounds(candidate.releaseYear, bounds)
    ) {
      picked = candidate;
      continue;
    }
    if (!excludedKeys.has(key)) {
      remainingQueue.push(candidate);
    }
  }

  return { picked, remainingQueue };
}

export function insertReplacementAtRemovedMovie(
  recommendations: CuratedMovie[],
  removedKey: string,
  replacement: CuratedMovie
): CuratedMovie[] {
  const replacementKey = mediaKey(replacement);
  if (recommendations.some((m) => mediaKey(m) === replacementKey)) {
    return recommendations;
  }

  const idx = recommendations.findIndex((m) => mediaKey(m) === removedKey);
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
  target: { swapId?: string; removedKey?: string }
): ReplacementState & { revertedRecord: RemovalRecord | null } {
  let recordIdx = -1;
  if (target.swapId) {
    recordIdx = state.removalHistory.findIndex((r) => r.id === target.swapId);
  } else if (typeof target.removedKey === "string") {
    for (let i = state.removalHistory.length - 1; i >= 0; i--) {
      if (mediaKey(state.removalHistory[i].removedMovie) === target.removedKey) {
        recordIdx = i;
        break;
      }
    }
  }

  if (recordIdx < 0) {
    if (
      typeof target.removedKey === "string" &&
      state.removedKeys.has(target.removedKey)
    ) {
      const nextRemoved = new Set(state.removedKeys);
      nextRemoved.delete(target.removedKey);
      return {
        recommendations: state.recommendations,
        removedKeys: nextRemoved,
        removalHistory: state.removalHistory,
        replacementQueue: state.replacementQueue,
        revertedRecord: null,
      };
    }
    return { ...state, revertedRecord: null };
  }

  const record = state.removalHistory[recordIdx];
  const origKey = mediaKey(record.removedMovie);
  const nextRemoved = new Set(state.removedKeys);
  nextRemoved.delete(origKey);

  let nextRecs = [...state.recommendations];
  let nextQueue = [...state.replacementQueue];

  const replacementKey = record.replacementKey;
  const replacementIdx =
    replacementKey !== null && !nextRemoved.has(replacementKey)
      ? nextRecs.findIndex((m) => mediaKey(m) === replacementKey)
      : -1;

  if (replacementIdx >= 0) {
    const replacementMovie = nextRecs[replacementIdx];
    const originalMovie =
      nextRecs.find((m) => mediaKey(m) === origKey) ?? record.removedMovie;

    // Place the original item into the replacement's current slot, then drop the old removed duplicate.
    nextRecs[replacementIdx] = originalMovie;
    nextRecs = nextRecs.filter(
      (m, i) => i === replacementIdx || mediaKey(m) !== origKey
    );

    const replKey = mediaKey(replacementMovie);
    if (!nextQueue.some((m) => mediaKey(m) === replKey)) {
      nextQueue = [replacementMovie, ...nextQueue];
    }
  } else if (!nextRecs.some((m) => mediaKey(m) === origKey)) {
    const insertIdx = Math.max(
      0,
      Math.min(record.originalActiveIndex, nextRecs.length)
    );
    nextRecs.splice(insertIdx, 0, record.removedMovie);
  }

  const nextHistory = state.removalHistory.filter((_, i) => i !== recordIdx);

  return {
    recommendations: nextRecs,
    removedKeys: nextRemoved,
    removalHistory: nextHistory,
    replacementQueue: nextQueue,
    revertedRecord: record,
  };
}
