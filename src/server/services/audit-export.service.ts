import { prisma } from "@/server/db/prisma"
import { formatAppDateTime } from "@/lib/time"
import { assertTeacherOwnsClassroom } from "@/server/services/classroom.service"
import { AppError } from "@/server/utils/errors"

/** Quote a CSV cell that contains quotes, commas or line breaks. */
function quoteCsv(value: string): string {
  if (/[",\n\r]/.test(value)) return `"${value.replace(/"/g, '""')}"`
  return value
}

/** Free-text cells: also neutralise spreadsheet formulas (= + - @, tab, CR) with a leading quote. */
function escapeCsvText(value: string): string {
  return quoteCsv(/^[=+\-@\t\r]/.test(value) ? `'${value}` : value)
}

/** Export the full classroom behavior ledger as CSV. */
export async function exportClassroomAudit(actorTeacherId: string, classroomId: string): Promise<string> {
  await assertTeacherOwnsClassroom(actorTeacherId, classroomId)

  const transactions = await prisma.pointTransaction.findMany({
    where: { classroomId },
    orderBy: { createdAt: "asc" },
    include: { student: { select: { name: true } }, group: { select: { name: true } } },
  })

  const header = ["时间", "流水ID", "学生/小组", "操作事项", "变动积分", "来源", "撤销"]
  // The original that a reversal points at is the row that was undone; the reversal row itself is the record of undoing.
  const reversedIds = new Set(transactions.map((tx) => tx.reversalOfId).filter((id): id is string => Boolean(id)))
  // Every cell is escaped exactly once: text columns are formula-safe, the rest only quoted.
  // Times use the app timezone so the export matches the on-screen ledger (the server clock is UTC).
  const rows = transactions.map((tx) => [
    quoteCsv(formatAppDateTime(tx.createdAt)),
    quoteCsv(tx.id),
    escapeCsvText(tx.student?.name ?? tx.group?.name ?? "-"),
    escapeCsvText(tx.reason),
    quoteCsv(String(tx.delta)),
    tx.source,
    reversedIds.has(tx.id) ? "已撤销" : tx.reversalOfId || tx.source === "ROLLBACK" ? "撤销记录" : "",
  ])

  return [header, ...rows].map((row) => row.join(",")).join("\n")
}

/**
 * Delete behavior log entries older than a retention date. Growth logs cascade
 * with their transactions. Current balances and pet growth are left untouched.
 */
export async function cleanupClassroomAudit(actorTeacherId: string, classroomId: string, before: Date) {
  await assertTeacherOwnsClassroom(actorTeacherId, classroomId)
  if (!(before instanceof Date) || Number.isNaN(before.getTime())) {
    throw new AppError("VALIDATION_ERROR", "before date required", 422)
  }

  const { count } = await prisma.pointTransaction.deleteMany({
    where: { classroomId, createdAt: { lt: before } },
  })
  return { deleted: count, before: before.toISOString() }
}
