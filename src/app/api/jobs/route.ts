import { NextRequest, NextResponse } from "next/server";
import { jobManager } from "@/lib/services/job-manager";

export async function POST(request: NextRequest) {
  try {
    const body = await request.json();
    const { url, options } = body;

    if (!url || typeof url !== "string") {
      return NextResponse.json(
        { error: "URL is required" },
        { status: 400 }
      );
    }

    const jobId = await jobManager.createJob(url, options || {});

    return NextResponse.json({ jobId }, { status: 201 });
  } catch (error) {
    const message =
      error instanceof Error ? error.message : "Failed to create job";
    return NextResponse.json({ error: message }, { status: 400 });
  }
}
