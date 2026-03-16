"use client";

import { useState, useRef } from "react";
import { useJobEvents } from "@/hooks/use-job-events";
import { ProgressTracker } from "@/components/progress-tracker";
import { FramePreview } from "@/components/frame-preview";
import { VideoPlayer } from "@/components/video-player";

export default function Home() {
  const [url, setUrl] = useState("");
  const [jobId, setJobId] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const dashboardRef = useRef<HTMLDivElement>(null);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!url.trim()) return;

    setLoading(true);
    setError(null);
    try {
      const res = await fetch("/api/jobs", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ url }),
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

          <form onSubmit={handleSubmit} className="w-full max-w-xl space-y-4">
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

  const isFinished = ["COMPLETE", "ERROR", "CANCELLED"].includes(state.stage);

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
          <FramePreview jobId={jobId} frames={state.frames} />
        </div>
      )}

      {/* Video Player */}
      {state.stage === "COMPLETE" && (
        <div className="rounded-lg border border-[var(--border)] bg-[var(--surface)] p-4">
          <VideoPlayer jobId={jobId} />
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
