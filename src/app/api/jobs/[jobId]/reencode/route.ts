import { NextRequest, NextResponse } from "next/server";
import { jobManager } from "@/lib/services/job-manager";

export async function POST(
  _request: NextRequest,
  { params }: { params: Promise<{ jobId: string }> }
) {
  const { jobId } = await params;

  const success = await jobManager.reencode(jobId);
  if (!success) {
    return NextResponse.json(
      { error: "Job not found, not complete, or not enough frames" },
      { status: 400 }
    );
  }

  return NextResponse.json({ ok: true });
}
