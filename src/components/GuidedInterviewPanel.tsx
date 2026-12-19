"use client";

import { useState } from "react";
import { Check, Loader2, MessageSquarePlus, Sparkles, X } from "lucide-react";
import type {
  InterviewQAEntry,
  InterviewQuestion,
  InterviewResponse,
} from "@/lib/types";

interface GuidedInterviewPanelProps {
  seedTitle: string;
  interview: InterviewResponse;
  priorQA: InterviewQAEntry[];
  count: 8 | 12 | 16;
  onCountChange: (count: 8 | 12 | 16) => void;
  loadingFollowUp: boolean;
  curating: boolean;
  onAskFollowUp: (currentAnswers: InterviewQAEntry[]) => void;
  onFinishAndCurate: (allAnswers: InterviewQAEntry[]) => void;
  onCancel: () => void;
}

export function GuidedInterviewPanel({
  seedTitle,
  interview,
  priorQA,
  count,
  onCountChange,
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
      if (q.allowMultiple) {
        const exists = current.includes(label);
        return {
          ...prev,
          [q.id]: exists
            ? current.filter((item) => item !== label)
            : [...current, label],
        };
      }
      return {
        ...prev,
        [q.id]: current.includes(label) ? [] : [label],
      };
    });
  }

  function buildCurrentEntries(): InterviewQAEntry[] {
    return interview.questions.map((q) => ({
      question: q.question,
      selectedOptions: selections[q.id] ?? [],
      customNote: customNotes[q.id]?.trim() || undefined,
    }));
  }

  const combinedEntries = [...priorQA, ...buildCurrentEntries()];

  return (
    <section className="interview-panel" aria-label="Guided AI movie discovery">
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

      {priorQA.length > 0 ? (
        <div className="prior-qa-bar">
          <span className="control-label">Locked-in preferences from earlier:</span>
          <div className="prior-qa-chips">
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
        {interview.questions.map((q, qIdx) => {
          const picked = selections[q.id] ?? [];
          return (
            <div key={q.id} className="interview-q-card">
              <div className="interview-q-head">
                <span className="step-num">{qIdx + 1}</span>
                <div>
                  <div className="interview-q-text">{q.question}</div>
                  <div className="interview-q-helper">
                    {q.helperText} ·{" "}
                    {q.allowMultiple ? "Pick one or more" : "Pick one"}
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
                placeholder="Or describe it in your own words (e.g. courtroom thriller, whistleblower drama)…"
              />
            </div>
          );
        })}
      </div>

      <div className="interview-footer">
        <div className="control-group" style={{ flexDirection: "row", alignItems: "center", gap: 10 }}>
          <span className="control-label">List size</span>
          <div className="segmented" role="group" aria-label="Movie count">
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

        <div style={{ display: "flex", flexWrap: "wrap", gap: 10 }}>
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
                <Loader2 size={16} className="spin" /> Curating Your Movies…
              </>
            ) : (
              <>
                <Sparkles size={16} /> Find My Movies
              </>
            )}
          </button>
        </div>
      </div>
    </section>
  );
}
