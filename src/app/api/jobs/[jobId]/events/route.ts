import { NextRequest } from "next/server";
import { jobManager } from "@/lib/services/job-manager";
import type { SSEEvent } from "@/lib/models/job";

export const dynamic = "force-dynamic";

export async function GET(
  request: NextRequest,
  { params }: { params: Promise<{ jobId: string }> }
) {
  const { jobId } = await params;
  const job = jobManager.getJob(jobId);

  if (!job) {
    return new Response("Job not found", { status: 404 });
  }

  const lastEventId = request.headers.get("Last-Event-ID") ?? undefined;

  const stream = new ReadableStream({
    start(controller) {
      const encoder = new TextEncoder();

      function send(event: SSEEvent) {
        try {
          let data = "";
          if (event.id) data += `id: ${event.id}\n`;
          data += `event: ${event.type}\n`;
          data += `data: ${JSON.stringify(event.data)}\n\n`;
          controller.enqueue(encoder.encode(data));
        } catch {
          // Stream may have been closed
        }
      }

      // Send initial state
      send({
        type: "job:state",
        data: {
          stage: job.stage,
          progress: job.progress,
          frameCount: job.frames.length,
        },
      });

      // Subscribe to updates
      const unsubscribe = jobManager.subscribe(jobId, send, lastEventId);

      // Send keepalive every 15s
      const keepalive = setInterval(() => {
        try {
          controller.enqueue(encoder.encode(": keepalive\n\n"));
        } catch {
          clearInterval(keepalive);
        }
      }, 15_000);

      // Cleanup on close
      request.signal.addEventListener("abort", () => {
        unsubscribe();
        clearInterval(keepalive);
        try {
          controller.close();
        } catch {
          // Already closed
        }
      });
    },
  });

  return new Response(stream, {
    headers: {
      "Content-Type": "text/event-stream",
      "Cache-Control": "no-cache, no-transform",
      Connection: "keep-alive",
      "X-Accel-Buffering": "no",
    },
  });
}
