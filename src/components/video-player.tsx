"use client";

interface VideoPlayerProps {
  jobId: string;
}

export function VideoPlayer({ jobId }: VideoPlayerProps) {
  return (
    <div className="space-y-3">
      <h3 className="text-sm font-medium text-[var(--success)]">
        Video Ready
      </h3>
      <div className="rounded-lg border border-[var(--border)] overflow-hidden bg-black">
        <video
          controls
          autoPlay
          className="w-full"
          src={`/api/jobs/${jobId}/video`}
        >
          Your browser does not support the video tag.
        </video>
      </div>
      <a
        href={`/api/jobs/${jobId}/video`}
        download
        className="inline-flex items-center gap-2 rounded-lg bg-[var(--accent)] px-4 py-2 text-sm font-medium text-white hover:bg-[var(--accent-hover)] transition-colors"
      >
        Download MP4
      </a>
    </div>
  );
}
