"use client";

import { useState } from "react";
import { Check, Loader2, MessageSquarePlus, Sparkles, X } from "lucide-react";
import {
  ERA_PRESETS,
  MAX_ALLOWED_YEAR,
  MIN_ALLOWED_YEAR,
  formatYearBoundsLabel,
  matchEraPresetId,
} from "@/lib/year-bounds";
import type {
  InterviewQAEntry,
  InterviewQuestion,
  InterviewResponse,
} from "@/lib/types";

interface GuidedInterviewPanelProps {
  seedTitle: string;
  seedKind?: "movie" | "documentary" | "docuseries";
  interview: InterviewResponse;
  priorQA: InterviewQAEntry[];
  count: 8 | 12 | 16;
  onCountChange: (count: 8 | 12 | 16) => void;
  minReleaseYear: number | null;
  maxReleaseYear: number | null;
  onYearBoundsChange: (min: number | null, max: number | null) => void;
  loadingFollowUp: boolean;
  curating: boolean;
  onAskFollowUp: (currentAnswers: InterviewQAEntry[]) => void;
  onFinishAndCurate: (allAnswers: InterviewQAEntry[]) => void;
  onCancel: () => void;
}

export function GuidedInterviewPanel({
  seedTitle,
  seedKind = "movie",
  interview,
  priorQA,
  count,
  onCountChange,
  minReleaseYear,
  maxReleaseYear,
  onYearBoundsChange,
  loadingFollowUp,
  curating,
  onAskFollowUp,
  onFinishAndCurate,
  onCancel,
}: GuidedInterviewPanelProps) {
  const [selections, setSelections] = useState<Record<string, string[]>>({});
  const [customNotes, setCustomNotes] = useState<Record<string, string>>({});

  function toggleOption(q: InterviewQuestion, label: string) {
    setSelections((prev) => {
      const current = prev[q.id] ?? [];
      const exists = current.includes(label);
      return {
        ...prev,
        [q.id]: exists
          ? current.filter((item) => item !== label)
          : [...current, label],
      };
    });
  }

  function parseYearInput(raw: string): number | null {
    const trimmed = raw.trim();
    if (!trimmed) return null;
    const num = Number(trimmed);
    if (!Number.isFinite(num)) return null;
    return Math.trunc(num);
  }

  const activeEraPresetId = matchEraPresetId(minReleaseYear, maxReleaseYear);
  const yearBoundsLabel = formatYearBoundsLabel({
    minReleaseYear,
    maxReleaseYear,
  });

  function buildCurrentEntries(): InterviewQAEntry[] {
    return interview.questions.map((q) => ({
      question: q.question,
      selectedOptions: selections[q.id] ?? [],
      customNote: customNotes[q.id]?.trim() || undefined,
    }));
  }

  const combinedEntries = [...priorQA, ...buildCurrentEntries()];
  const isDoc = seedKind === "documentary" || seedKind === "docuseries";

  return (
    <section
      className="interview-panel"
      aria-label={
        seedKind === "docuseries"
          ? "Guided AI docuseries discovery"
          : isDoc
            ? "Guided AI documentary discovery"
            : "Guided AI movie discovery"
      }
    >
      <div className="interview-header">
        <div>
          <div className="interview-eyebrow">
            <Sparkles size={13} />
            <span>
              Guided Discovery · Round {interview.round} · {interview.model}
            </span>
          </div>
          <h3 className="interview-title">
            Narrowing down your &ldquo;{seedTitle}&rdquo; watchlist
          </h3>
          <p className="interview-intro">{interview.introMessage}</p>
        </div>
        <button
          type="button"
          className="search-clear-btn"
          onClick={onCancel}
          aria-label="Close guided questions"
        >
          <X size={16} />
        </button>
      </div>

      {priorQA.length > 0 || yearBoundsLabel ? (
        <div className="prior-qa-bar">
          <span className="control-label">Locked-in preferences from earlier:</span>
          <div className="prior-qa-chips">
            {yearBoundsLabel ? (
              <span className="status-pill live">Era: {yearBoundsLabel}</span>
            ) : null}
            {priorQA.flatMap((entry, i) => [
              ...entry.selectedOptions.map((opt, j) => (
                <span key={`p-${i}-${j}`} className="status-pill synced">
                  {opt}
                </span>
              )),
              ...(entry.customNote
                ? [
                    <span key={`n-${i}`} className="status-pill live">
                      &ldquo;{entry.customNote}&rdquo;
                    </span>,
                  ]
                : []),
            ])}
          </div>
        </div>
      ) : null}

      <div className="interview-questions">
        {interview.round === 1 ? (
          <div className="interview-q-card">
            <div className="interview-q-head">
              <span className="step-num">1</span>
              <div>
                <div className="interview-q-text">
                  {isDoc
                    ? "How old can the documentaries be?"
                    : "How old can the movies be?"}
                </div>
                <div className="interview-q-helper">
                  Hard release-year boundary — skip older decades like the 50s or 60s
                  {yearBoundsLabel ? ` · Active: ${yearBoundsLabel}` : " · Any era"}
                </div>
              </div>
            </div>

            <div className="era-presets-grid">
              {ERA_PRESETS.map((preset) => {
                const active = activeEraPresetId === preset.id;
                return (
                  <button
                    key={preset.id}
                    type="button"
                    className={`interview-opt-btn ${active ? "selected" : ""}`}
                    onClick={() => onYearBoundsChange(preset.min, preset.max)}
                  >
                    <div className="interview-opt-top">
                      <span className="interview-opt-label">{preset.label}</span>
                      {active ? <Check size={14} color="#e5a93b" /> : null}
                    </div>
                    <span className="interview-opt-desc">{preset.description}</span>
                  </button>
                );
              })}
            </div>

            <div className="year-range-inputs">
              <label className="year-range-field">
                <span className="control-label">From year</span>
                <input
                  type="number"
                  className="text-input"
                  min={MIN_ALLOWED_YEAR}
                  max={MAX_ALLOWED_YEAR}
                  value={minReleaseYear ?? ""}
                  onChange={(e) =>
                    onYearBoundsChange(parseYearInput(e.target.value), maxReleaseYear)
                  }
                  placeholder="e.g. 1990"
                />
              </label>
              <label className="year-range-field">
                <span className="control-label">To year</span>
                <input
                  type="number"
                  className="text-input"
                  min={MIN_ALLOWED_YEAR}
                  max={MAX_ALLOWED_YEAR}
                  value={maxReleaseYear ?? ""}
                  onChange={(e) =>
                    onYearBoundsChange(minReleaseYear, parseYearInput(e.target.value))
                  }
                  placeholder="Any (latest)"
                />
              </label>
            </div>
          </div>
        ) : null}

        {interview.questions.map((q, qIdx) => {
          const picked = selections[q.id] ?? [];
          const displayNum = interview.round === 1 ? qIdx + 2 : qIdx + 1;
          return (
            <div key={q.id} className="interview-q-card">
              <div className="interview-q-head">
                <span className="step-num">{displayNum}</span>
                <div>
                  <div className="interview-q-text">{q.question}</div>
                  <div className="interview-q-helper">
                    {q.helperText} · Pick one or more
                    {picked.length > 0 ? ` (${picked.length} selected)` : ""}
                  </div>
                </div>
              </div>

              <div className="interview-options-grid">
                {q.options.map((opt) => {
                  const active = picked.includes(opt.label);
                  return (
                    <button
                      key={opt.id}
                      type="button"
                      className={`interview-opt-btn ${active ? "selected" : ""}`}
                      onClick={() => toggleOption(q, opt.label)}
                    >
                      <div className="interview-opt-top">
                        <span className="interview-opt-label">{opt.label}</span>
                        {active ? (
                          <Check size={14} color="#e5a93b" />
                        ) : null}
                      </div>
                      {opt.description ? (
                        <span className="interview-opt-desc">
                          {opt.description}
                        </span>
                      ) : null}
                    </button>
                  );
                })}
              </div>

              <input
                type="text"
                className="text-input"
                style={{ marginTop: 4 }}
                value={customNotes[q.id] ?? ""}
                onChange={(e) =>
                  setCustomNotes((prev) => ({
                    ...prev,
                    [q.id]: e.target.value,
                  }))
                }
                placeholder={
                  isDoc
                    ? "Or describe it in your own words (e.g. investigative, nature, true crime)…"
                    : "Or describe it in your own words (e.g. courtroom thriller, whistleblower drama)…"
                }
              />
            </div>
          );
        })}
      </div>

      <div className="interview-footer">
        <div className="control-group" style={{ flexDirection: "row", alignItems: "center", gap: 10 }}>
          <span className="control-label">List size</span>
          <div
            className="segmented"
            role="group"
            aria-label={isDoc ? "Documentary count" : "Movie count"}
          >
            {([8, 12, 16] as const).map((n) => (
              <button
                key={n}
                type="button"
                className={`seg-btn ${count === n ? "active" : ""}`}
                onClick={() => onCountChange(n)}
              >
                {n}
              </button>
            ))}
          </div>
        </div>

        <div className="interview-footer-actions">
          {interview.round < 3 ? (
            <button
              type="button"
              className="btn btn-secondary"
              disabled={loadingFollowUp || curating}
              onClick={() => onAskFollowUp(combinedEntries)}
            >
              {loadingFollowUp ? (
                <>
                  <Loader2 size={14} className="spin" /> Thinking…
                </>
              ) : (
                <>
                  <MessageSquarePlus size={15} /> Ask Follow-Up Questions
                </>
              )}
            </button>
          ) : null}

          <button
            type="button"
            className="btn btn-primary btn-lg"
            disabled={curating || loadingFollowUp}
            onClick={() => onFinishAndCurate(combinedEntries)}
          >
            {curating ? (
              <>
                <Loader2 size={16} className="spin" />{" "}
                {isDoc ? "Curating Documentaries…" : "Curating Your Movies…"}
              </>
            ) : (
              <>
                <Sparkles size={16} />{" "}
                {isDoc ? "Find Documentaries" : "Find My Movies"}
              </>
            )}
          </button>
        </div>
      </div>
    </section>
  );
}
