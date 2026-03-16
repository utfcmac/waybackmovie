"use client";

import { useState, useRef, useEffect } from "react";

interface Frame {
  index: number;
  timestamp: string;
  success: boolean;
  error?: string;
}

interface FramePreviewProps {
  jobId: string;
  frames: Frame[];
}

function formatTimestamp(ts: string) {
  if (!ts || ts.length < 8) return "";
  return `${ts.slice(0, 4)}-${ts.slice(4, 6)}-${ts.slice(6, 8)}`;
}

export function FramePreview({ jobId, frames }: FramePreviewProps) {
  const [selectedFrame, setSelectedFrame] = useState<Frame | null>(null);
  const scrollRef = useRef<HTMLDivElement>(null);

  // Auto-scroll to latest frame
  useEffect(() => {
    if (scrollRef.current) {
      scrollRef.current.scrollLeft = scrollRef.current.scrollWidth;
    }
  }, [frames.length]);

  const successFrames = frames.filter((f) => f.success);

  if (successFrames.length === 0) return null;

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
            key={frame.index}
            onClick={() => setSelectedFrame(frame)}
            className={`flex-none relative group ${
              selectedFrame?.index === frame.index
                ? "ring-2 ring-[var(--accent)]"
                : ""
            }`}
          >
            <img
              src={`/api/jobs/${jobId}/frames/${frame.index}`}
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

      {/* Enlarged view */}
      {selectedFrame && (
        <div className="relative rounded-lg border border-[var(--border)] bg-[var(--surface)] overflow-hidden">
          <div className="flex items-center justify-between px-3 py-2 border-b border-[var(--border)]">
            <span className="text-xs text-[var(--muted)]">
              Frame {selectedFrame.index + 1} -{" "}
              {formatTimestamp(selectedFrame.timestamp)}
            </span>
            <button
              onClick={() => setSelectedFrame(null)}
              className="text-[var(--muted)] hover:text-[var(--foreground)] text-sm"
            >
              Close
            </button>
          </div>
          <img
            src={`/api/jobs/${jobId}/frames/${selectedFrame.index}`}
            alt={`Snapshot from ${formatTimestamp(selectedFrame.timestamp)}`}
            className="w-full h-auto"
          />
        </div>
      )}
    </div>
  );
}
