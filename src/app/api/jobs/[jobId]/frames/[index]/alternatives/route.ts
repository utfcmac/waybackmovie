import { NextRequest, NextResponse } from "next/server";
import { jobManager } from "@/lib/services/job-manager";

export async function GET(
  _request: NextRequest,
  { params }: { params: Promise<{ jobId: string; index: string }> }
) {
  const { jobId, index } = await params;
  const frameIndex = parseInt(index, 10);

  if (isNaN(frameIndex) || frameIndex < 0) {
    return NextResponse.json({ error: "Invalid frame index" }, { status: 400 });
  }

  const alternatives = await jobManager.getAlternatives(jobId, frameIndex);
  return NextResponse.json({ alternatives });
}
