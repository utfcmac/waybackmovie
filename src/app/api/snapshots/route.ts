import { NextRequest, NextResponse } from "next/server";
import { estimateCount } from "@/lib/services/cdx-client";
import { normalizeUrl } from "@/lib/utils/url-validator";

export async function GET(request: NextRequest) {
  const url = request.nextUrl.searchParams.get("url");

  if (!url) {
    return NextResponse.json(
      { error: "URL parameter is required" },
      { status: 400 }
    );
  }

  try {
    const normalized = normalizeUrl(url);
    const estimate = await estimateCount(normalized);
    return NextResponse.json(estimate);
  } catch (error) {
    const message =
      error instanceof Error ? error.message : "Failed to check snapshots";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
