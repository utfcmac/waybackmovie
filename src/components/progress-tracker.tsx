"use client";

interface ProgressTrackerProps {
  stage: string;
  progress: {
    analyzing: { total: number | null; done: boolean };
    sampling: {
      totalSnapshots: number;
      selectedFrames: number;
      recordsFetched: number;
      done: boolean;
    };
    screenshotting: {
      total: number;
      captured: number;
      failed: number;
      currentTimestamp: string;
    };
    encoding: { percent: number; done: boolean };
  };
}

const STAGES = [
  { key: "ANALYZING", label: "Analyzing" },
  { key: "SAMPLING", label: "Sampling" },
  { key: "SCREENSHOTTING", label: "Capturing" },
  { key: "ENCODING", label: "Encoding" },
] as const;

function formatTimestamp(ts: string) {
  if (!ts || ts.length < 8) return "";
  return `${ts.slice(0, 4)}-${ts.slice(4, 6)}-${ts.slice(6, 8)}`;
}

function Spinner() {
  return (
    <span className="inline-block w-3 h-3 border-2 border-[var(--accent)] border-t-transparent rounded-full animate-spin" />
  );
}

export function ProgressTracker({ stage, progress }: ProgressTrackerProps) {
  const currentIdx = STAGES.findIndex((s) => s.key === stage);

  return (
    <div className="space-y-3">
      <div className="flex items-center gap-2">
        {STAGES.map((s, idx) => {
          const isActive = s.key === stage;
          const isDone =
            currentIdx > idx ||
            stage === "COMPLETE" ||
            (s.key === "ANALYZING" && progress.analyzing.done) ||
            (s.key === "SAMPLING" && progress.sampling.done) ||
            (s.key === "SCREENSHOTTING" && progress.encoding.done) ||
            (s.key === "ENCODING" && progress.encoding.done);

          return (
            <div key={s.key} className="flex items-center gap-2 flex-1">
              <div
                className={`h-2 flex-1 rounded-full transition-colors ${
                  isDone
                    ? "bg-[var(--success)]"
                    : isActive
                      ? "bg-[var(--accent)]"
                      : "bg-[var(--border)]"
                }`}
              />
              <span
                className={`text-xs whitespace-nowrap ${
                  isActive
                    ? "text-[var(--accent)] font-medium"
                    : isDone
                      ? "text-[var(--success)]"
                      : "text-[var(--muted)]"
                }`}
              >
                {s.label}
              </span>
            </div>
          );
        })}
      </div>

      {/* Stage details */}
      <div className="text-sm text-[var(--muted)]">
        {stage === "QUEUED" && (
          <div className="flex items-center gap-2">
            <Spinner />
            <span>Waiting to start...</span>
          </div>
        )}

        {stage === "ANALYZING" && (
          <div className="space-y-1">
            <div className="flex items-center gap-2">
              <Spinner />
              <span>
                {progress.analyzing.total !== null ? (
                  <>
                    Found{" "}
                    <span className="text-[var(--foreground)] font-medium">
                      ~{progress.analyzing.total.toLocaleString()}
                    </span>{" "}
                    snapshots in the Wayback Machine
                  </>
                ) : (
                  "Querying Wayback Machine CDX API..."
                )}
              </span>
            </div>
            <p className="text-xs text-[var(--muted)]/60 pl-5">
              Checking how many historical snapshots are available
            </p>
          </div>
        )}

        {stage === "SAMPLING" && (
          <div className="space-y-1">
            {progress.sampling.done ? (
              <div className="flex items-center gap-2">
                <span className="text-[var(--success)]">✓</span>
                <span>
                  Selected{" "}
                  <span className="text-[var(--foreground)] font-medium">
                    {progress.sampling.selectedFrames}
                  </span>{" "}
                  frames from{" "}
                  {progress.sampling.totalSnapshots.toLocaleString()}{" "}
                  snapshots
                </span>
              </div>
            ) : (
              <>
                <div className="flex items-center gap-2">
                  <Spinner />
                  <span>
                    Fetching snapshot index...{" "}
                    {progress.sampling.recordsFetched > 0 && (
                      <span className="text-[var(--foreground)] font-medium">
                        {progress.sampling.recordsFetched.toLocaleString()} records loaded
                      </span>
                    )}
                  </span>
                </div>
                <p className="text-xs text-[var(--muted)]/60 pl-5">
                  Downloading the full list of snapshots and selecting evenly spaced frames
                </p>
              </>
            )}
          </div>
        )}

        {stage === "SCREENSHOTTING" && (
          <div className="space-y-2">
            <div className="flex justify-between">
              <span className="flex items-center gap-2">
                <Spinner />
                Capturing frame{" "}
                <span className="text-[var(--foreground)] font-medium">
                  {progress.screenshotting.captured +
                    progress.screenshotting.failed}
                </span>{" "}
                / {progress.screenshotting.total}
                {progress.screenshotting.failed > 0 && (
                  <span className="text-[var(--warning)]">
                    ({progress.screenshotting.failed} failed)
                  </span>
                )}
              </span>
              {progress.screenshotting.currentTimestamp && (
                <span className="text-[var(--foreground)]/70">
                  {formatTimestamp(progress.screenshotting.currentTimestamp)}
                </span>
              )}
            </div>
            <div className="h-1.5 rounded-full bg-[var(--border)] overflow-hidden">
              <div
                className="h-full bg-[var(--accent)] transition-all duration-300"
                style={{
                  width: `${
                    progress.screenshotting.total > 0
                      ? ((progress.screenshotting.captured +
                          progress.screenshotting.failed) /
                          progress.screenshotting.total) *
                        100
                      : 0
                  }%`,
                }}
              />
            </div>
            {progress.screenshotting.total > 0 && (
              <p className="text-xs text-[var(--muted)]/60">
                ~{Math.ceil(
                  ((progress.screenshotting.total -
                    progress.screenshotting.captured -
                    progress.screenshotting.failed) *
                    12) /
                    60
                )}{" "}
                min remaining (rate-limited to respect archive.org)
              </p>
            )}
          </div>
        )}

        {stage === "ENCODING" && (
          <div className="space-y-2">
            <div className="flex items-center gap-2">
              <Spinner />
              <span>
                Encoding video...{" "}
                <span className="text-[var(--foreground)] font-medium">
                  {progress.encoding.percent}%
                </span>
              </span>
            </div>
            <div className="h-1.5 rounded-full bg-[var(--border)] overflow-hidden">
              <div
                className="h-full bg-[var(--accent)] transition-all duration-300"
                style={{ width: `${progress.encoding.percent}%` }}
              />
            </div>
          </div>
        )}

        {stage === "COMPLETE" && (
          <p className="text-[var(--success)] font-medium">✓ Video ready!</p>
        )}

        {stage === "ERROR" && (
          <p className="text-[var(--error)]">Generation failed</p>
        )}

        {stage === "CANCELLED" && (
          <p className="text-[var(--warning)]">Cancelled</p>
        )}
      </div>
    </div>
  );
}
