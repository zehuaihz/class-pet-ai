import { NextRequest } from "next/server"
import { z } from "zod"
import { requireTeacher } from "@/server/auth/session"
import { jsonError, jsonOk } from "@/server/utils/api"
import { AppError } from "@/server/utils/errors"
import { approveCheckinRecord, rejectCheckinRecord, submitCheckinRecord } from "@/server/services/checkin-record.service"

const reviewActionSchema = z.object({
  action: z.enum(["approve", "reject"]),
  recordId: z.string().min(1),
})

export async function POST(request: NextRequest, context: { params: Promise<{ taskId: string }> }) {
  try {
    const teacher = await requireTeacher()
    const { taskId } = await context.params
    const body = await request.json()
    const record = await submitCheckinRecord({ ...body, actorTeacherId: teacher.teacherProfileId, taskId })
    return jsonOk(record)
  } catch (error) {
    return jsonError(error)
  }
}

export async function PATCH(request: NextRequest, context: { params: Promise<{ taskId: string }> }) {
  try {
    const teacher = await requireTeacher()
    // The record id in the body is authoritative; the task id in the path only scopes the URL.
    await context.params
    let body: unknown
    try {
      body = await request.json()
    } catch {
      throw new AppError("VALIDATION_ERROR", "Request body must be JSON", 422)
    }
    const { action, recordId } = reviewActionSchema.parse(body)
    const review = action === "approve" ? approveCheckinRecord : rejectCheckinRecord
    return jsonOk(await review(teacher.teacherProfileId, recordId))
  } catch (error) {
    if (error instanceof z.ZodError) {
      return jsonError(new AppError("VALIDATION_ERROR", "action must be approve or reject and recordId is required", 422))
    }
    return jsonError(error)
  }
}
