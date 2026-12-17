import { NextRequest } from "next/server"
import { requireTeacher } from "@/server/auth/session"
import { findOwnedAiJob } from "@/server/services/ai-job.service"
import { jsonError, jsonOk } from "@/server/utils/api"
import { AppError } from "@/server/utils/errors"

export async function GET(_request: NextRequest, context: { params: Promise<{ jobId: string }> }) {
  try {
    const teacher = await requireTeacher()
    const { jobId } = await context.params
    const job = await findOwnedAiJob(teacher.teacherProfileId, jobId)
    if (!job) throw new AppError("NOT_FOUND", "AI job not found", 404)
    // Explicit projection: never expose the internal claim token, the raw input or stack-like error text.
    return jsonOk({
      id: job.id,
      type: job.type,
      status: job.status,
      outputJson: job.outputJson,
      errorMessage: job.status === "FAILED" ? job.errorMessage : null,
      attemptCount: job.attemptCount,
      createdAt: job.createdAt,
      finishedAt: job.finishedAt,
    })
  } catch (error) {
    return jsonError(error)
  }
}
