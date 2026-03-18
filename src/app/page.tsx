"use client";

import { useState, useRef, useCallback } from "react";
import { useJobEvents } from "@/hooks/use-job-events";
import { ProgressTracker } from "@/components/progress-tracker";
import { FramePreview } from "@/components/frame-preview";
import { VideoPlayer } from "@/components/video-player";

interface JobOptions {
  maxFrames?: number;
  dateRange?: { from: string; to: string };
  overlay?: { enabled: boolean; dateFormat: "eu" | "us" };
}

export default function Home() {
  const [url, setUrl] = useState("");
  const [jobId, setJobId] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [showSettings, setShowSettings] = useState(false);
  const [maxFrames, setMaxFrames] = useState(180);
  const [dateFrom, setDateFrom] = useState("");
  const [dateTo, setDateTo] = useState("");
  const [overlayEnabled, setOverlayEnabled] = useState(false);
  const [overlayFormat, setOverlayFormat] = useState<"eu" | "us">("eu");
  const dashboardRef = useRef<HTMLDivElement>(null);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!url.trim()) return;

    setLoading(true);
    setError(null);
    try {
      const options: JobOptions = {
        maxFrames,
      };
      if (dateFrom || dateTo) {
        options.dateRange = {
          from: dateFrom ? dateFrom.replace(/-/g, "") : "",
          to: dateTo ? dateTo.replace(/-/g, "") : "",
        };
      }
      if (overlayEnabled) {
        options.overlay = { enabled: true, dateFormat: overlayFormat };
      }

      const res = await fetch("/api/jobs", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ url, options }),
      });
      if (!res.ok) {
        const data = await res.json();
        throw new Error(data.error || "Failed to create job");
      }
      const { jobId: id } = await res.json();
      setJobId(id);

      setTimeout(() => {
        dashboardRef.current?.scrollIntoView({ behavior: "smooth" });
      }, 100);
    } catch (err) {
      if (err instanceof Error) setError(err.message);
    } finally {
      setLoading(false);
    }
  };

  const handleReset = () => {
    setJobId(null);
    setUrl("");
    setError(null);
  };

  return (
    <main className="min-h-screen p-8">
      <div className="mx-auto max-w-4xl space-y-8">
        {/* Header + Input */}
        <div className="flex flex-col items-center space-y-6 pt-8">
          <div className="text-center space-y-2">
            <h1 className="text-4xl font-bold tracking-tight">WaybackMovie</h1>
            <p className="text-[var(--muted)]">
              Turn any website&apos;s history into a timelapse video
            </p>
          </div>

          <form onSubmit={handleSubmit} className="w-full max-w-xl space-y-3">
            <div className="flex gap-2">
              <input
                type="text"
                value={url}
                onChange={(e) => setUrl(e.target.value)}
                placeholder="Enter a URL (e.g. google.com)"
                disabled={!!jobId}
                className="flex-1 rounded-lg border border-[var(--border)] bg-[var(--surface)] px-4 py-3 text-[var(--foreground)] placeholder:text-[var(--muted)] focus:outline-none focus:border-[var(--accent)] disabled:opacity-50"
              />
              {!jobId ? (
                <button
                  type="submit"
                  disabled={loading || !url.trim()}
                  className="rounded-lg bg-[var(--accent)] px-6 py-3 font-medium text-white hover:bg-[var(--accent-hover)] disabled:opacity-50 disabled:cursor-not-allowed transition-colors"
                >
                  {loading ? "Starting..." : "Generate"}
                </button>
              ) : (
                <button
                  type="button"
                  onClick={handleReset}
                  className="rounded-lg border border-[var(--border)] px-6 py-3 font-medium text-[var(--foreground)] hover:bg-[var(--surface-hover)] transition-colors"
                >
                  New
                </button>
              )}
            </div>

            {/* Settings toggle */}
            {!jobId && (
              <button
                type="button"
                onClick={() => setShowSettings(!showSettings)}
                className="text-xs text-[var(--muted)] hover:text-[var(--foreground)] transition-colors"
              >
                {showSettings ? "▾ Hide settings" : "▸ Settings"}
              </button>
            )}

            {/* Settings panel */}
            {showSettings && !jobId && (
              <div className="rounded-lg border border-[var(--border)] bg-[var(--surface)] p-4 space-y-4">
                {/* Max Frames */}
                <div className="space-y-1.5">
                  <div className="flex items-center justify-between">
                    <label className="text-xs font-medium text-[var(--muted)]">
                      Number of frames
                    </label>
                    <span className="text-xs text-[var(--muted)] tabular-nums">
                      {maxFrames}
                    </span>
                  </div>
                  <input
                    type="range"
                    min={20}
                    max={500}
                    step={10}
                    value={maxFrames}
                    onChange={(e) => setMaxFrames(Number(e.target.value))}
                    className="w-full accent-[var(--accent)]"
                  />
                  <div className="flex justify-between text-[10px] text-[var(--muted)]">
                    <span>20 (fast)</span>
                    <span>500 (detailed)</span>
                  </div>
                </div>

                {/* Date Range */}
                <div className="space-y-1.5">
                  <label className="text-xs font-medium text-[var(--muted)]">
                    Date range (optional)
                  </label>
                  <div className="flex gap-2 items-center">
                    <input
                      type="date"
                      value={dateFrom}
                      onChange={(e) => setDateFrom(e.target.value)}
                      min="1996-01-01"
                      max={new Date().toISOString().slice(0, 10)}
                      className="flex-1 rounded border border-[var(--border)] bg-[var(--background)] px-2 py-1.5 text-xs text-[var(--foreground)] focus:outline-none focus:border-[var(--accent)]"
                    />
                    <span className="text-xs text-[var(--muted)]">to</span>
                    <input
                      type="date"
                      value={dateTo}
                      onChange={(e) => setDateTo(e.target.value)}
                      min="1996-01-01"
                      max={new Date().toISOString().slice(0, 10)}
                      className="flex-1 rounded border border-[var(--border)] bg-[var(--background)] px-2 py-1.5 text-xs text-[var(--foreground)] focus:outline-none focus:border-[var(--accent)]"
                    />
                  </div>
                  <p className="text-[10px] text-[var(--muted)]">
                    Leave empty for the full archive range (from 1996)
                  </p>
                </div>

                {/* Date Overlay */}
                <div className="space-y-1.5">
                  <label className="flex items-center gap-2 text-xs font-medium text-[var(--muted)] cursor-pointer">
                    <input
                      type="checkbox"
                      checked={overlayEnabled}
                      onChange={(e) => setOverlayEnabled(e.target.checked)}
                      className="accent-[var(--accent)]"
                    />
                    Show date overlay in video
                  </label>
                  {overlayEnabled && (
                    <div className="flex gap-4 pl-5">
                      <label className="flex items-center gap-1.5 text-xs text-[var(--muted)] cursor-pointer">
                        <input
                          type="radio"
                          name="dateFormat"
                          checked={overlayFormat === "eu"}
                          onChange={() => setOverlayFormat("eu")}
                          className="accent-[var(--accent)]"
                        />
                        DD.MM.YYYY
                      </label>
                      <label className="flex items-center gap-1.5 text-xs text-[var(--muted)] cursor-pointer">
                        <input
                          type="radio"
                          name="dateFormat"
                          checked={overlayFormat === "us"}
                          onChange={() => setOverlayFormat("us")}
                          className="accent-[var(--accent)]"
                        />
                        MM/DD/YYYY
                      </label>
                    </div>
                  )}
                </div>
              </div>
            )}

            {error && (
              <p className="text-sm text-[var(--error)]">{error}</p>
            )}
          </form>
        </div>

        {/* Job Dashboard (inline) */}
        {jobId && (
          <div ref={dashboardRef}>
            <JobDashboard jobId={jobId} onCancel={() => {
              fetch(`/api/jobs/${jobId}`, { method: "DELETE" });
            }} />
          </div>
        )}
      </div>
    </main>
  );
}

function JobDashboard({ jobId, onCancel }: { jobId: string; onCancel: () => void }) {
  const state = useJobEvents(jobId);
  const [edited, setEdited] = useState(false);
  const [reencoding, setReencoding] = useState(false);
  const [videoKey, setVideoKey] = useState(0);

  const isFinished = ["COMPLETE", "ERROR", "CANCELLED"].includes(state.stage);
  const isEncoding = state.stage === "ENCODING";

  const handleFrameEdited = useCallback(() => {
    setEdited(true);
  }, []);

  const handleReencode = async () => {
    setReencoding(true);
    try {
      const res = await fetch(`/api/jobs/${jobId}/reencode`, { method: "POST" });
      if (res.ok) {
        setEdited(false);
        setVideoKey((k) => k + 1);
      }
    } catch { /* ignore */ }
    setReencoding(false);
  };

  return (
    <div className="space-y-6">
      {/* Status bar */}
      <div className="flex items-center justify-between">
        <span
          className={`inline-flex items-center gap-1.5 text-xs ${
            state.connected
              ? "text-[var(--success)]"
              : "text-[var(--warning)]"
          }`}
        >
          <span
            className={`w-1.5 h-1.5 rounded-full ${
              state.connected
                ? "bg-[var(--success)]"
                : "bg-[var(--warning)]"
            }`}
          />
          {state.connected ? "Live" : "Reconnecting..."}
        </span>
        {!isFinished && (
          <button
            onClick={onCancel}
            className="rounded-lg border border-[var(--border)] px-3 py-1.5 text-sm text-[var(--muted)] hover:text-[var(--error)] hover:border-[var(--error)] transition-colors"
          >
            Cancel
          </button>
        )}
      </div>

      {/* Progress */}
      <div className="rounded-lg border border-[var(--border)] bg-[var(--surface)] p-4">
        <ProgressTracker stage={state.stage} progress={state.progress} />
      </div>

      {/* Frame Preview */}
      {state.frames.length > 0 && (
        <div className="rounded-lg border border-[var(--border)] bg-[var(--surface)] p-4">
          <FramePreview
            jobId={jobId}
            frames={state.frames}
            stage={state.stage}
            onFrameEdited={handleFrameEdited}
          />
        </div>
      )}

      {/* Re-encode button */}
      {edited && state.stage === "COMPLETE" && (
        <div className="rounded-lg border border-[var(--accent)]/30 bg-[var(--accent)]/5 p-4 flex items-center justify-between">
          <div>
            <p className="text-sm font-medium">Frames have been edited</p>
            <p className="text-xs text-[var(--muted)]">
              Re-generate the video to apply your changes.
            </p>
          </div>
          <button
            onClick={handleReencode}
            disabled={reencoding || isEncoding}
            className="rounded-lg bg-[var(--accent)] px-4 py-2 text-sm font-medium text-white hover:opacity-90 transition-opacity disabled:opacity-50"
          >
            {reencoding || isEncoding ? "Encoding..." : "Re-generate video"}
          </button>
        </div>
      )}

      {/* Video Player */}
      {state.stage === "COMPLETE" && (
        <div className="rounded-lg border border-[var(--border)] bg-[var(--surface)] p-4">
          <VideoPlayer jobId={jobId} key={videoKey} version={videoKey} />
        </div>
      )}

      {/* Errors */}
      {state.errors.length > 0 && (
        <div className="rounded-lg border border-[var(--error)]/30 bg-[var(--error)]/5 p-4 space-y-2">
          <h3 className="text-sm font-medium text-[var(--error)]">Errors</h3>
          {state.errors.map((err, i) => (
            <p key={i} className="text-sm text-[var(--error)]/80">
              {err}
            </p>
          ))}
        </div>
      )}
    </div>
  );
}
