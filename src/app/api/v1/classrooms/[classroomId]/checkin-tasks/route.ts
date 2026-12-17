import { NextRequest } from "next/server"
import { TaskStatus } from "@prisma/client"
import { z } from "zod"
import { requireTeacher } from "@/server/auth/session"
import { jsonError, jsonOk } from "@/server/utils/api"
import { AppError } from "@/server/utils/errors"
import { createCheckinTask, listCheckinTasks } from "@/server/services/checkin-task.service"

const statusQuerySchema = z.nativeEnum(TaskStatus).optional()

export async function GET(request: NextRequest, context: { params: Promise<{ classroomId: string }> }) {
  try {
    const teacher = await requireTeacher()
    const { classroomId } = await context.params
    // An unknown status is a client error, not a database error.
    const status = statusQuerySchema.safeParse(new URL(request.url).searchParams.get("status") ?? undefined)
    if (!status.success) throw new AppError("VALIDATION_ERROR", "status must be one of ACTIVE, PAUSED, ARCHIVED", 422)
    const tasks = await listCheckinTasks(teacher.teacherProfileId, classroomId, status.data)
    return jsonOk({ items: tasks })
  } catch (error) {
    return jsonError(error)
  }
}

export async function POST(request: NextRequest, context: { params: Promise<{ classroomId: string }> }) {
  try {
    const teacher = await requireTeacher()
    const { classroomId } = await context.params
    const body = await request.json()
    const task = await createCheckinTask({ ...body, actorTeacherId: teacher.teacherProfileId, classroomId })
    return jsonOk(task)
  } catch (error) {
    return jsonError(error)
  }
}
