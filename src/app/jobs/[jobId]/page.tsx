"use client";

import { use } from "react";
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

  const handleCancel = async () => {
    await fetch(`/api/jobs/${jobId}`, { method: "DELETE" });
  };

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
