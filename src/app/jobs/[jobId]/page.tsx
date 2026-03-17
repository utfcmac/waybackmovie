"use client";

import { use, useState, useCallback } from "react";
import Link from "next/link";
import { useJobEvents } from "@/hooks/use-job-events";
import { ProgressTracker } from "@/components/progress-tracker";
import { FramePreview } from "@/components/frame-preview";
import { VideoPlayer } from "@/components/video-player";

export default function JobPage({
  params,
}: {
  params: Promise<{ jobId: string }>;
}) {
  const { jobId } = use(params);
  const state = useJobEvents(jobId);
  const [edited, setEdited] = useState(false);
  const [reencoding, setReencoding] = useState(false);
  const [videoKey, setVideoKey] = useState(0);

  const handleCancel = async () => {
    await fetch(`/api/jobs/${jobId}`, { method: "DELETE" });
  };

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

  const isEncoding = state.stage === "ENCODING";

  return (
    <main className="min-h-screen p-8">
      <div className="mx-auto max-w-4xl space-y-6">
        {/* Header */}
        <div className="flex items-center justify-between">
          <div>
            <Link
              href="/"
              className="text-sm text-[var(--muted)] hover:text-[var(--foreground)] transition-colors"
            >
              &larr; New Video
            </Link>
            <h1 className="text-2xl font-bold mt-1">WaybackMovie</h1>
          </div>
          <div className="flex items-center gap-3">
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
            {!["COMPLETE", "ERROR", "CANCELLED"].includes(state.stage) && (
              <button
                onClick={handleCancel}
                className="rounded-lg border border-[var(--border)] px-3 py-1.5 text-sm text-[var(--muted)] hover:text-[var(--error)] hover:border-[var(--error)] transition-colors"
              >
                Cancel
              </button>
            )}
          </div>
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
            <h3 className="text-sm font-medium text-[var(--error)]">
              Errors
            </h3>
            {state.errors.map((err, i) => (
              <p key={i} className="text-sm text-[var(--error)]/80">
                {err}
              </p>
            ))}
          </div>
        )}
      </div>
    </main>
  );
}
