"use client";

import { useState, useRef, useEffect, useCallback } from "react";

interface Frame {
  index: number;
  timestamp: string;
  success: boolean;
  error?: string;
}

interface Alternative {
  timestamp: string;
  original: string;
  statuscode: string;
  digest: string;
}

interface FramePreviewProps {
  jobId: string;
  frames: Frame[];
  stage: string;
  onFrameEdited?: () => void;
}

function formatTimestamp(ts: string) {
  if (!ts || ts.length < 8) return "";
  return `${ts.slice(0, 4)}-${ts.slice(4, 6)}-${ts.slice(6, 8)}`;
}

function formatTimestampFull(ts: string) {
  if (!ts || ts.length < 14) return formatTimestamp(ts);
  return `${ts.slice(0, 4)}-${ts.slice(4, 6)}-${ts.slice(6, 8)} ${ts.slice(8, 10)}:${ts.slice(10, 12)}`;
}

export function FramePreview({ jobId, frames, stage, onFrameEdited }: FramePreviewProps) {
  const [selectedFrame, setSelectedFrame] = useState<Frame | null>(null);
  const [alternatives, setAlternatives] = useState<Alternative[]>([]);
  const [loadingAlts, setLoadingAlts] = useState(false);
  const [actionLoading, setActionLoading] = useState<string | null>(null);
  const [imgKey, setImgKey] = useState(0);
  const scrollRef = useRef<HTMLDivElement>(null);

  const isComplete = stage === "COMPLETE";

  // Auto-scroll to latest frame
  useEffect(() => {
    if (scrollRef.current) {
      scrollRef.current.scrollLeft = scrollRef.current.scrollWidth;
    }
  }, [frames.length]);

  // Keep selectedFrame in sync with frames array (timestamp may update after alt capture)
  useEffect(() => {
    if (selectedFrame) {
      const updated = frames.find((f) => f.index === selectedFrame.index);
      if (updated && updated.timestamp !== selectedFrame.timestamp) {
        setSelectedFrame(updated);
      }
    }
  }, [frames, selectedFrame]);

  const successFrames = frames.filter((f) => f.success);

  const loadAlternatives = useCallback(async (frame: Frame) => {
    setLoadingAlts(true);
    setAlternatives([]);
    try {
      const res = await fetch(`/api/jobs/${jobId}/frames/${frame.index}/alternatives`);
      if (res.ok) {
        const data = await res.json();
        setAlternatives(data.alternatives || []);
      }
    } catch { /* ignore */ }
    setLoadingAlts(false);
  }, [jobId]);

  const handleDelete = async (frame: Frame) => {
    if (!confirm(`Delete frame ${frame.index + 1} (${formatTimestamp(frame.timestamp)})?`)) return;
    setActionLoading("delete");
    try {
      const res = await fetch(`/api/jobs/${jobId}/frames/${frame.index}`, { method: "DELETE" });
      if (res.ok) {
        setSelectedFrame(null);
        onFrameEdited?.();
      }
    } catch { /* ignore */ }
    setActionLoading(null);
  };

  const handleRecapture = async (frame: Frame) => {
    setActionLoading("recapture");
    try {
      const res = await fetch(`/api/jobs/${jobId}/frames/${frame.index}/recapture`, {
        method: "POST",
      });
      if (res.ok) {
        setImgKey((k) => k + 1);
        onFrameEdited?.();
      }
    } catch { /* ignore */ }
    setActionLoading(null);
  };

  const handleRecaptureAlt = async (frame: Frame, altTimestamp: string) => {
    setActionLoading(`alt-${altTimestamp}`);
    try {
      const res = await fetch(`/api/jobs/${jobId}/frames/${frame.index}/recapture`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ timestamp: altTimestamp }),
      });
      if (res.ok) {
        const result = await res.json();
        // Update selected frame with new timestamp
        setSelectedFrame((prev) =>
          prev ? { ...prev, timestamp: result.timestamp ?? altTimestamp } : prev
        );
        setImgKey((k) => k + 1);
        setAlternatives([]);
        onFrameEdited?.();
      }
    } catch { /* ignore */ }
    setActionLoading(null);
  };

  if (successFrames.length === 0) return null;

  const btnClass =
    "text-xs px-2 py-1 rounded border border-[var(--border)] transition-colors disabled:opacity-50";

  return (
    <div className="space-y-3">
      <h3 className="text-sm font-medium text-[var(--muted)]">
        Preview ({successFrames.length} frames)
      </h3>

      {/* Filmstrip */}
      <div
        ref={scrollRef}
        className="flex gap-2 overflow-x-auto pb-2 scrollbar-thin"
        style={{ scrollBehavior: "smooth" }}
      >
        {successFrames.map((frame) => (
          <button
            key={`${frame.index}-${imgKey}`}
            onClick={() => {
              setSelectedFrame(frame);
              setAlternatives([]);
            }}
            className={`flex-none relative group ${
              selectedFrame?.index === frame.index
                ? "ring-2 ring-[var(--accent)]"
                : ""
            }`}
          >
            <img
              src={`/api/jobs/${jobId}/frames/${frame.index}?v=${imgKey}`}
              alt={`Snapshot from ${formatTimestamp(frame.timestamp)}`}
              className="h-20 w-auto rounded border border-[var(--border)] object-cover"
              loading="lazy"
            />
            <span className="absolute bottom-0 left-0 right-0 bg-black/70 text-[10px] text-center text-white py-0.5 opacity-0 group-hover:opacity-100 transition-opacity">
              {formatTimestamp(frame.timestamp)}
            </span>
          </button>
        ))}
      </div>

      {/* Enlarged view with editing controls */}
      {selectedFrame && (
        <div className="relative rounded-lg border border-[var(--border)] bg-[var(--surface)] overflow-hidden">
          {/* Header */}
          <div className="flex items-center justify-between px-3 py-2 border-b border-[var(--border)]">
            <span className="text-xs text-[var(--muted)]">
              Frame {selectedFrame.index + 1} -{" "}
              {formatTimestamp(selectedFrame.timestamp)}
            </span>
            <div className="flex items-center gap-2">
              {isComplete && (
                <>
                  <button
                    onClick={() => handleRecapture(selectedFrame)}
                    disabled={actionLoading !== null}
                    className={`${btnClass} text-[var(--muted)] hover:text-[var(--accent)] hover:border-[var(--accent)]`}
                    title="Re-capture this screenshot from the same snapshot"
                  >
                    {actionLoading === "recapture" ? "Capturing..." : "Re-Capture"}
                  </button>
                  <button
                    onClick={() => loadAlternatives(selectedFrame)}
                    disabled={actionLoading !== null || loadingAlts}
                    className={`${btnClass} text-[var(--muted)] hover:text-[var(--warning)] hover:border-[var(--warning)]`}
                    title="Find nearby snapshots from the Wayback Machine"
                  >
                    {loadingAlts ? "Loading..." : "Alternatives"}
                  </button>
                  <button
                    onClick={() => handleDelete(selectedFrame)}
                    disabled={actionLoading !== null}
                    className={`${btnClass} text-[var(--muted)] hover:text-[var(--error)] hover:border-[var(--error)]`}
                    title="Remove this frame from the video"
                  >
                    {actionLoading === "delete" ? "Deleting..." : "Delete"}
                  </button>
                </>
              )}
              <button
                onClick={() => {
                  setSelectedFrame(null);
                  setAlternatives([]);
                }}
                className={`${btnClass} text-[var(--muted)] hover:text-[var(--foreground)]`}
              >
                Close
              </button>
            </div>
          </div>

          {/* Alternatives panel */}
          {alternatives.length > 0 && (
            <div className="px-3 py-2 border-b border-[var(--border)] bg-[var(--background)]">
              <p className="text-xs text-[var(--muted)] mb-2">
                Nearby snapshots — click to replace:
              </p>
              <div className="flex flex-wrap gap-1">
                {alternatives.map((alt) => (
                  <button
                    key={alt.timestamp}
                    onClick={() => handleRecaptureAlt(selectedFrame, alt.timestamp)}
                    disabled={actionLoading !== null}
                    className="text-xs px-2 py-1 rounded bg-[var(--surface)] border border-[var(--border)] text-[var(--muted)] hover:text-[var(--accent)] hover:border-[var(--accent)] transition-colors disabled:opacity-50"
                  >
                    {actionLoading === `alt-${alt.timestamp}`
                      ? "Capturing..."
                      : formatTimestampFull(alt.timestamp)}
                  </button>
                ))}
              </div>
            </div>
          )}

          {/* Loading overlay */}
          {actionLoading && actionLoading !== "delete" && (
            <div className="absolute inset-0 top-[33px] flex items-center justify-center bg-black/50 z-10">
              <span className="text-sm text-white">Capturing screenshot...</span>
            </div>
          )}

          {/* Image */}
          <img
            src={`/api/jobs/${jobId}/frames/${selectedFrame.index}?v=${imgKey}`}
            alt={`Snapshot from ${formatTimestamp(selectedFrame.timestamp)}`}
            className="w-full h-auto"
          />
        </div>
      )}
    </div>
  );
}
