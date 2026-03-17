import { NextRequest, NextResponse } from "next/server";
import fs from "fs/promises";
import path from "path";
import { jobManager } from "@/lib/services/job-manager";

export async function GET(
  _request: NextRequest,
  { params }: { params: Promise<{ jobId: string; index: string }> }
) {
  const { jobId, index } = await params;
  const job = jobManager.getJob(jobId);

  if (!job) {
    return NextResponse.json({ error: "Job not found" }, { status: 404 });
  }

  const frameIndex = parseInt(index, 10);
  if (isNaN(frameIndex) || frameIndex < 0) {
    return NextResponse.json({ error: "Invalid frame index" }, { status: 400 });
  }

  const framePath = path.join(
    job.tempDir,
    `frame-${String(frameIndex).padStart(6, "0")}.png`
  );

  try {
    const data = await fs.readFile(framePath);
    return new Response(data, {
      headers: {
        "Content-Type": "image/png",
        "Cache-Control": "no-cache",
      },
    });
  } catch {
    return NextResponse.json({ error: "Frame not found" }, { status: 404 });
  }
}

export async function DELETE(
  _request: NextRequest,
  { params }: { params: Promise<{ jobId: string; index: string }> }
) {
  const { jobId, index } = await params;
  const frameIndex = parseInt(index, 10);

  if (isNaN(frameIndex) || frameIndex < 0) {
    return NextResponse.json({ error: "Invalid frame index" }, { status: 400 });
  }

  const success = await jobManager.deleteFrame(jobId, frameIndex);
  if (!success) {
    return NextResponse.json(
      { error: "Frame not found or job not complete" },
      { status: 404 }
    );
  }

  return NextResponse.json({ ok: true });
}
