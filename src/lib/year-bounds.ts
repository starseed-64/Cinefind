export interface ReleaseYearBounds {
  minReleaseYear?: number | null;
  maxReleaseYear?: number | null;
}

export interface EraPreset {
  id: string;
  label: string;
  description: string;
  min: number | null;
  max: number | null;
}

export const MIN_ALLOWED_YEAR = 1900;
export const MAX_ALLOWED_YEAR = 2030;

export const ERA_PRESETS: EraPreset[] = [
  { id: "any", label: "Any era", description: "Classics to today", min: null, max: null },
  { id: "2015+", label: "2015+", description: "Modern & recent", min: 2015, max: null },
  { id: "2000+", label: "2000+", description: "2000s and newer", min: 2000, max: null },
  { id: "1990+", label: "1990+", description: "90s to today", min: 1990, max: null },
  { id: "1980+", label: "1980+", description: "80s and newer", min: 1980, max: null },
  { id: "1970+", label: "1970+", description: "No 50s or 60s", min: 1970, max: null },
];

function sanitizeYear(value: number | null | undefined): number | null {
  if (typeof value !== "number" || !Number.isFinite(value)) return null;
  const rounded = Math.trunc(value);
  if (rounded < MIN_ALLOWED_YEAR || rounded > MAX_ALLOWED_YEAR) return null;
  return rounded;
}

export function normalizeYearBounds(bounds?: ReleaseYearBounds): {
  minYear: number | null;
  maxYear: number | null;
} {
  let minYear = sanitizeYear(bounds?.minReleaseYear);
  let maxYear = sanitizeYear(bounds?.maxReleaseYear);
  if (minYear !== null && maxYear !== null && minYear > maxYear) {
    const tmp = minYear;
    minYear = maxYear;
    maxYear = tmp;
  }
  return { minYear, maxYear };
}

export function isYearWithinBounds(
  releaseYear: string | number | null | undefined,
  bounds?: ReleaseYearBounds
): boolean {
  const { minYear, maxYear } = normalizeYearBounds(bounds);
  if (minYear === null && maxYear === null) return true;

  const yearNum =
    typeof releaseYear === "number"
      ? releaseYear
      : Number(String(releaseYear ?? "").match(/\b(19|20)\d{2}\b/)?.[0] ?? NaN);

  if (!Number.isFinite(yearNum) || yearNum <= 0) return false;
  if (minYear !== null && yearNum < minYear) return false;
  if (maxYear !== null && yearNum > maxYear) return false;
  return true;
}

export function formatYearBoundsLabel(bounds?: ReleaseYearBounds): string | null {
  const { minYear, maxYear } = normalizeYearBounds(bounds);
  if (minYear !== null && maxYear !== null) return `${minYear}–${maxYear}`;
  if (minYear !== null) return `${minYear} or newer`;
  if (maxYear !== null) return `Up to ${maxYear}`;
  return null;
}

export function matchEraPresetId(
  minYear: number | null,
  maxYear: number | null
): string {
  const match = ERA_PRESETS.find((p) => p.min === minYear && p.max === maxYear);
  return match ? match.id : "custom";
}
