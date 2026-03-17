import { NextRequest, NextResponse } from "next/server";
import { jobManager } from "@/lib/services/job-manager";

export async function POST(
  request: NextRequest,
  { params }: { params: Promise<{ jobId: string; index: string }> }
) {
  const { jobId, index } = await params;
  const frameIndex = parseInt(index, 10);

  if (isNaN(frameIndex) || frameIndex < 0) {
    return NextResponse.json({ error: "Invalid frame index" }, { status: 400 });
  }

  // Check if an alternative timestamp was provided
  let alternativeTimestamp: string | undefined;
  try {
    const body = await request.json();
    alternativeTimestamp = body.timestamp;
  } catch {
    // No body = re-capture same snapshot
  }

  const result = alternativeTimestamp
    ? await jobManager.recaptureAlternative(jobId, frameIndex, alternativeTimestamp)
    : await jobManager.recaptureFrame(jobId, frameIndex);

  if (!result) {
    return NextResponse.json(
      { error: "Frame not found or job not complete" },
      { status: 404 }
    );
  }

  return NextResponse.json(result);
}
