import { NextRequest } from "next/server"
import { requireTeacher } from "@/server/auth/session"
import { prisma } from "@/server/db/prisma"
import { assertTeacherOwnsClassroom } from "@/server/services/classroom.service"
import { jsonError, jsonOk } from "@/server/utils/api"

const DEFAULT_LIMIT = 20
const MAX_LIMIT = 500

/** Parse an integer query parameter, falling back to `fallback` when absent, blank or malformed. */
function intParam(raw: string | null, fallback: number, min: number, max: number) {
  if (raw === null || raw.trim() === "") return fallback
  const parsed = Number(raw)
  if (!Number.isInteger(parsed)) return fallback
  return Math.min(max, Math.max(min, parsed))
}

export async function GET(request: NextRequest, context: { params: Promise<{ classroomId: string }> }) {
  try {
    const teacher = await requireTeacher()
    const { classroomId } = await context.params
    await assertTeacherOwnsClassroom(teacher.teacherProfileId, classroomId)

    const { searchParams } = new URL(request.url)
    const limit = intParam(searchParams.get("limit"), DEFAULT_LIMIT, 1, MAX_LIMIT)
    const offset = intParam(searchParams.get("offset"), 0, 0, Number.MAX_SAFE_INTEGER)

    const [transactions, total] = await Promise.all([
      prisma.pointTransaction.findMany({
        where: { classroomId },
        // Tie-break on id so offset paging stays stable when batch feeds share a timestamp.
        orderBy: [{ createdAt: "desc" }, { id: "desc" }],
        take: limit,
        skip: offset,
        include: { student: true, group: true },
      }),
      prisma.pointTransaction.count({ where: { classroomId } }),
    ])

    return jsonOk({
      items: transactions.map((transaction) => ({
        id: transaction.id,
        name: transaction.student?.name ?? transaction.group?.name ?? "未知",
        reason: transaction.reason,
        delta: transaction.delta,
        // Raw timestamp only: the container runs in UTC, so formatting here would shift the
        // time away from the app's Asia/Shanghai zone. Clients format with @/lib/time.
        createdAt: transaction.createdAt.toISOString(),
        reversalOfId: transaction.reversalOfId,
        source: transaction.source,
      })),
      total,
      limit,
      offset,
    })
  } catch (error) {
    return jsonError(error)
  }
}
