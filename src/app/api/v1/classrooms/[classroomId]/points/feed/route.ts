import { NextRequest } from "next/server"
import { boundedString } from "@/server/utils/validation"
import { PointTransactionSource } from "@prisma/client"
import { requireTeacher } from "@/server/auth/session"
import { createBatchPointTransaction } from "@/server/services/point-transaction.service"
import { jsonError, jsonOk } from "@/server/utils/api"
import { AppError } from "@/server/utils/errors"

export async function POST(request: NextRequest, context: { params: Promise<{ classroomId: string }> }) {
  try {
    const teacher = await requireTeacher()
    const { classroomId } = await context.params
    const body = await request.json()

    const delta = Number(body.delta)
    const reason = boundedString(body.reason, "reason")
    // Same bounds as the single-entry route: an integer magnitude of at most 1000 per student.
    if (!Number.isInteger(delta) || delta === 0 || Math.abs(delta) > 1000 || !reason) {
      throw new AppError("VALIDATION_ERROR", "delta must be a non-zero integer within ±1000, and reason is required", 422)
    }

    const result = await createBatchPointTransaction({
      actorTeacherId: teacher.teacherProfileId,
      classroomId,
      studentIds: body.studentIds,
      allStudents: body.allStudents === true,
      ruleId: body.ruleId ?? null,
      idempotencyKey: body.idempotencyKey ?? null,
      delta,
      reason,
      // Teacher-initiated feeds are always MANUAL; ROLLBACK/CHECKIN/AI are system-only sources.
      source: PointTransactionSource.MANUAL,
      meta: body.meta,
    })
    return jsonOk(result)
  } catch (error) {
    return jsonError(error)
  }
}
