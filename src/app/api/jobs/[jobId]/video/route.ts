import { NextRequest, NextResponse } from "next/server";
import fs from "fs/promises";
import { jobManager } from "@/lib/services/job-manager";

export async function GET(
  _request: NextRequest,
  { params }: { params: Promise<{ jobId: string }> }
) {
  const { jobId } = await params;
  const job = jobManager.getJob(jobId);

  if (!job) {
    return NextResponse.json({ error: "Job not found" }, { status: 404 });
  }

  if (!job.videoPath) {
    return NextResponse.json(
      { error: "Video not ready yet" },
      { status: 404 }
    );
  }

  try {
    const data = await fs.readFile(job.videoPath);
    const domain = new URL(job.url).hostname;
    const filename = `waybackmovie-${domain}.mp4`;

    return new Response(data, {
      headers: {
        "Content-Type": "video/mp4",
        "Content-Disposition": `attachment; filename="${filename}"`,
        "Content-Length": String(data.length),
        "Cache-Control": "private, max-age=3600",
      },
    });
  } catch {
    return NextResponse.json(
      { error: "Video file not found" },
      { status: 404 }
    );
  }
}
