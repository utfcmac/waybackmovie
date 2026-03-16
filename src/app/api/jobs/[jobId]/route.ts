import { NextRequest, NextResponse } from "next/server";
import { jobManager } from "@/lib/services/job-manager";

export async function GET(
  _request: NextRequest,
  { params }: { params: Promise<{ jobId: string }> }
) {
  const { jobId } = await params;
  const job = jobManager.getJobJSON(jobId);

  if (!job) {
    return NextResponse.json({ error: "Job not found" }, { status: 404 });
  }

  return NextResponse.json(job);
}

export async function DELETE(
  _request: NextRequest,
  { params }: { params: Promise<{ jobId: string }> }
) {
  const { jobId } = await params;
  const cancelled = jobManager.cancelJob(jobId);

  if (!cancelled) {
    return NextResponse.json(
      { error: "Job not found or already finished" },
      { status: 404 }
    );
  }

  return NextResponse.json({ status: "cancelled" });
}
