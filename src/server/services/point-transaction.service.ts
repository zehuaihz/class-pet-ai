import { PointTransaction, PointTransactionSource, Prisma } from "@prisma/client"
import { prisma } from "@/server/db/prisma"
import { assertTeacherOwnsClassroom } from "@/server/services/classroom.service"
import { getClassroomThresholds } from "@/server/services/pet-level-config.service"
import { graduatePetInTx } from "@/server/services/badge.service"
import { getStudentPetLevel } from "@/server/domain/student-pet-rules"
import { writeAuditLogInTx } from "@/server/services/audit-log.service"
import { AppError } from "@/server/utils/errors"

export interface CreatePointTransactionInput {
  actorTeacherId: string
  classroomId: string
  studentId?: string | null
  groupId?: string | null
  ruleId?: string | null
  reversalOfId?: string | null
  checkinRecordId?: string | null
  idempotencyKey?: string | null
  batchKey?: string | null
  delta: number
  reason: string
  source?: PointTransactionSource
  meta?: unknown
  requireSufficientBalance?: boolean
}

function validateTransactionTarget(input: CreatePointTransactionInput): void {
  if (!input.studentId && !input.groupId) {
    throw new AppError("VALIDATION_ERROR", "studentId or groupId required", 422)
  }

  if (input.studentId && input.groupId) {
    throw new AppError("VALIDATION_ERROR", "studentId and groupId cannot both be set", 422)
  }

  if (!input.reason.trim()) {
    throw new AppError("VALIDATION_ERROR", "reason required", 422)
  }
}

function stableJson(value: unknown): string {
  if (value === null || typeof value !== "object") return JSON.stringify(value)
  if (Array.isArray(value)) return `[${value.map(stableJson).join(",")}]`
  return `{${Object.entries(value as Record<string, unknown>)
    .sort(([left], [right]) => left.localeCompare(right))
    .map(([key, nested]) => `${JSON.stringify(key)}:${stableJson(nested)}`)
    .join(",")}}`
}

function requestFingerprint(input: CreatePointTransactionInput): string {
  return stableJson({
    actorTeacherId: input.actorTeacherId,
    classroomId: input.classroomId,
    studentId: input.studentId ?? null,
    groupId: input.groupId ?? null,
    ruleId: input.ruleId ?? null,
    reversalOfId: input.reversalOfId ?? null,
    checkinRecordId: input.checkinRecordId ?? null,
    delta: input.delta,
    reason: input.reason.trim(),
    source: input.source ?? PointTransactionSource.MANUAL,
    meta: input.meta ?? null,
  })
}

function existingFingerprint(transaction: {
  requestFingerprint: string | null
  teacherId: string
  classroomId: string
  studentId: string | null
  groupId: string | null
  ruleId: string | null
  reversalOfId: string | null
  checkinRecordId: string | null
  delta: number
  reason: string
  source: PointTransactionSource
  meta: Prisma.JsonValue | null
}): string {
  return transaction.requestFingerprint ?? stableJson({
    actorTeacherId: transaction.teacherId,
    classroomId: transaction.classroomId,
    studentId: transaction.studentId,
    groupId: transaction.groupId,
    ruleId: transaction.ruleId,
    reversalOfId: transaction.reversalOfId,
    checkinRecordId: transaction.checkinRecordId,
    delta: transaction.delta,
    reason: transaction.reason,
    source: transaction.source,
    meta: transaction.meta,
  })
}

async function writeAuditIfAvailable(tx: Prisma.TransactionClient, input: Parameters<typeof writeAuditLogInTx>[1]): Promise<void> {
  if (!tx.auditLog?.create) return
  await writeAuditLogInTx(tx, input)
}

function assertIdempotencyMatch(
  existing: Parameters<typeof existingFingerprint>[0],
  input: CreatePointTransactionInput,
): void {
  if (existing.teacherId !== input.actorTeacherId || existing.classroomId !== input.classroomId) {
    throw new AppError("CONFLICT", "Idempotency key already used", 409)
  }
  if (existingFingerprint(existing) !== requestFingerprint(input)) {
    throw new AppError("CONFLICT", "Idempotency key reused with different request", 409)
  }
}

async function validateRule(tx: Prisma.TransactionClient, input: CreatePointTransactionInput): Promise<void> {
  if (!input.ruleId) return

  const rule = await tx.pointRule.findFirst({
    where: { id: input.ruleId, classroomId: input.classroomId, enabled: true },
    select: { id: true },
  })
  if (!rule) throw new AppError("NOT_FOUND", "Point rule not found", 404)
}

export interface PointFeedResult {
  transaction: PointTransaction
  studentTotalPoints: number | null
  groupTotalPoints: number | null
  pet: {
    id: string
    level: number
    growthValue: number
    graduated: boolean
  } | null
  badge: { id: string } | null
  growthDelta: number
}

/**
 * Feed the student's growing pet. Positive delta adds food, negative delta
 * removes food (progress regresses, floored at 0). A pet that crosses the
 * final threshold is graduated and mints a badge in the same transaction.
 */
async function feedStudentPetInTx(
  tx: Prisma.TransactionClient,
  pet: { id: string; studentId: string; speciesKey: string; name: string; growthValue: number; status: string },
  classroomId: string,
  transactionId: string,
  growthDelta: number,
  reason: string,
): Promise<NonNullable<PointFeedResult["pet"]> & { badge: PointFeedResult["badge"]; growthDelta: number }> {
  const thresholds = await getClassroomThresholds(classroomId, tx)
  const newGrowthValue = Math.max(0, pet.growthValue + growthDelta)
  const newLevel = getStudentPetLevel(newGrowthValue, thresholds)
  const updated = await tx.studentPet.update({
    where: { id: pet.id },
    data: { growthValue: newGrowthValue, level: newLevel },
  })

  if (growthDelta !== 0) {
    await tx.petGrowthLog.create({
      data: {
        studentPetId: pet.id,
        pointTransactionId: transactionId,
        growthDelta,
        reason: reason.trim(),
      },
    })
  }

  const graduation = await graduatePetInTx(tx, updated, thresholds)
  return {
    id: updated.id,
    level: newLevel,
    growthValue: newGrowthValue,
    graduated: graduation !== null,
    badge: graduation?.badge ?? null,
    growthDelta,
  }
}

export async function createPointTransactionInTx(
  tx: Prisma.TransactionClient,
  input: CreatePointTransactionInput,
): Promise<PointFeedResult> {
  validateTransactionTarget(input)
  await validateRule(tx, input)

  const normalizedReason = input.reason.trim()
  const source = input.source ?? PointTransactionSource.MANUAL
  const sharedData = {
    classroomId: input.classroomId,
    teacherId: input.actorTeacherId,
    ruleId: input.ruleId,
    reversalOfId: input.reversalOfId,
    checkinRecordId: input.checkinRecordId,
    idempotencyKey: input.idempotencyKey,
    batchKey: input.batchKey,
    requestFingerprint: requestFingerprint(input),
    delta: input.delta,
    reason: normalizedReason,
    source,
    meta: input.meta === undefined ? undefined : (input.meta as Prisma.InputJsonValue),
  }

  if (input.studentId) {
    const student = await tx.student.findFirst({
      where: { id: input.studentId, classroomId: input.classroomId },
      select: { id: true },
    })
    if (!student) throw new AppError("NOT_FOUND", "Student not found", 404)

    // Conditional update: the balance predicate is part of the WHERE clause, so
    // concurrent deductions can never drive the balance below zero.
    const updatedStudent = await tx.student.updateMany({
      where: {
        id: input.studentId,
        classroomId: input.classroomId,
        ...(input.requireSufficientBalance && input.delta < 0
          ? { totalPoints: { gte: Math.abs(input.delta) } }
          : {}),
      },
      data: { totalPoints: { increment: input.delta } },
    })
    if (updatedStudent.count === 0) {
      throw new AppError("CONFLICT", "Insufficient points", 409)
    }

    const transaction = await tx.pointTransaction.create({
      data: { ...sharedData, studentId: input.studentId },
    })

    const currentStudent = await tx.student.findUnique({
      where: { id: input.studentId },
      select: { totalPoints: true },
    })

    const pet = await tx.studentPet.findFirst({
      where: { studentId: input.studentId, status: "GROWING" },
    })
    if (!pet) {
      await writeAuditIfAvailable(tx, {
        action: input.delta >= 0 ? "POINTS_GRANTED" : "POINTS_DEDUCTED",
        entityType: "PointTransaction",
        entityId: transaction.id,
        classroomId: input.classroomId,
        metadata: {
          studentId: input.studentId,
          delta: input.delta,
          source,
          idempotencyKey: input.idempotencyKey,
        },
      })
      return {
        transaction,
        studentTotalPoints: currentStudent?.totalPoints ?? null,
        groupTotalPoints: null,
        pet: null,
        badge: null,
        growthDelta: 0,
      }
    }

    const fed = await feedStudentPetInTx(tx, pet, input.classroomId, transaction.id, input.delta, normalizedReason)

    await writeAuditIfAvailable(tx, {
      action: input.delta >= 0 ? "POINTS_GRANTED" : "POINTS_DEDUCTED",
      entityType: "PointTransaction",
      entityId: transaction.id,
      classroomId: input.classroomId,
      metadata: {
        studentId: input.studentId,
        delta: input.delta,
        source,
        idempotencyKey: input.idempotencyKey,
      },
    })

    return {
      transaction,
      studentTotalPoints: currentStudent?.totalPoints ?? null,
      groupTotalPoints: null,
      pet: { id: fed.id, level: fed.level, growthValue: fed.growthValue, graduated: fed.graduated },
      badge: fed.badge,
      growthDelta: fed.growthDelta,
    }
  }

  const group = await tx.group.findFirst({
    where: { id: input.groupId!, classroomId: input.classroomId },
    select: { id: true },
  })
  if (!group) throw new AppError("NOT_FOUND", "Group not found", 404)

  const transaction = await tx.pointTransaction.create({
    data: { ...sharedData, groupId: input.groupId },
  })
  const updatedGroup = await tx.group.update({
    where: { id: input.groupId! },
    data: { totalPoints: { increment: input.delta } },
  })

  await writeAuditIfAvailable(tx, {
    action: input.delta >= 0 ? "POINTS_GRANTED" : "POINTS_DEDUCTED",
    entityType: "PointTransaction",
    entityId: transaction.id,
    classroomId: input.classroomId,
    metadata: {
      groupId: input.groupId,
      delta: input.delta,
      source,
      idempotencyKey: input.idempotencyKey,
    },
  })

  return {
    transaction,
    studentTotalPoints: null,
    groupTotalPoints: updatedGroup.totalPoints,
    pet: null,
    badge: null,
    growthDelta: 0,
  }
}

export async function createPointTransaction(input: CreatePointTransactionInput) {
  validateTransactionTarget(input)
  await assertTeacherOwnsClassroom(input.actorTeacherId, input.classroomId)

  if (input.idempotencyKey) {
    const existing = await prisma.pointTransaction.findUnique({ where: { idempotencyKey: input.idempotencyKey } })
    if (existing) {
      assertIdempotencyMatch(existing, input)
      return { transaction: existing, studentTotalPoints: null, groupTotalPoints: null, pet: null, badge: null, growthDelta: 0 }
    }
  }

  try {
    return await prisma.$transaction((tx) => createPointTransactionInTx(tx, input))
  } catch (error: unknown) {
    if (!input.idempotencyKey || !(error instanceof Prisma.PrismaClientKnownRequestError) || error.code !== "P2002") throw error
    const existing = await prisma.pointTransaction.findUnique({ where: { idempotencyKey: input.idempotencyKey } })
    if (!existing) throw error
    assertIdempotencyMatch(existing, input)
    return { transaction: existing, studentTotalPoints: null, groupTotalPoints: null, pet: null, badge: null, growthDelta: 0 }
  }
}

export interface CreateBatchPointTransactionInput {
  actorTeacherId: string
  classroomId: string
  studentIds?: string[]
  allStudents?: boolean
  ruleId?: string | null
  idempotencyKey?: string | null
  delta: number
  reason: string
  source?: PointTransactionSource
  meta?: unknown
}

/**
 * Apply the same feed to many students (or the whole class) atomically.
 * A stable idempotencyKey makes retries safe: repeated calls with the same
 * key return the already-applied batch without creating new transactions.
 */
export async function createBatchPointTransaction(input: CreateBatchPointTransactionInput) {
  if (input.delta === 0) throw new AppError("VALIDATION_ERROR", "delta cannot be 0", 422)
  await assertTeacherOwnsClassroom(input.actorTeacherId, input.classroomId)

  const studentIds = input.allStudents
    ? undefined
    : Array.isArray(input.studentIds) && input.studentIds.length > 0
      ? input.studentIds
      : undefined
  if (!studentIds && !input.allStudents) {
    throw new AppError("VALIDATION_ERROR", "studentIds or allStudents required", 422)
  }

  const students = await prisma.student.findMany({
    where: {
      classroomId: input.classroomId,
      status: "ACTIVE",
      ...(studentIds ? { id: { in: studentIds } } : {}),
    },
    select: { id: true },
  })
  if (students.length === 0) throw new AppError("NOT_FOUND", "No active students in classroom", 404)

  const batchKey = input.idempotencyKey ?? `batch:${crypto.randomUUID()}`

  const run = () =>
    prisma.$transaction(async (tx) => {
      // Serialise concurrent requests that carry the same idempotency key (double click, client
      // retry): the first transaction takes this transaction-scoped advisory lock and applies the
      // batch; the others wait for it to commit and then see its rows below, returning the
      // idempotent result instead of applying the delta a second time. batchKey itself is not
      // unique (one value per row of a batch), so a plain check-then-insert would race.
      await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${batchKey}))`
      const existing = await tx.pointTransaction.findFirst({ where: { batchKey } })
      if (existing) {
        return {
          idempotent: true,
          applied: await tx.pointTransaction.count({ where: { batchKey } }),
          results: [],
        }
      }

      const results: PointFeedResult[] = []
      for (const student of students) {
        results.push(
          await createPointTransactionInTx(tx, {
            actorTeacherId: input.actorTeacherId,
            classroomId: input.classroomId,
            studentId: student.id,
            ruleId: input.ruleId ?? null,
            batchKey,
            idempotencyKey: null,
            delta: input.delta,
            reason: input.reason,
            source: input.source,
            meta: input.meta,
          }),
        )
      }
      return { idempotent: false, applied: results.length, results }
    })

  try {
    return await run()
  } catch (error: unknown) {
    if (!(error instanceof Prisma.PrismaClientKnownRequestError) || error.code !== "P2002") throw error
    return {
      idempotent: true,
      applied: await prisma.pointTransaction.count({ where: { batchKey } }),
      results: [],
    }
  }
}

export async function reversePointTransaction(actorTeacherId: string, transactionId: string, reason: string) {
  const original = await prisma.pointTransaction.findUnique({ where: { id: transactionId } })
  if (!original) throw new AppError("NOT_FOUND", "Transaction not found", 404)
  await assertTeacherOwnsClassroom(actorTeacherId, original.classroomId)

  if (original.source === PointTransactionSource.ROLLBACK || original.reversalOfId) {
    throw new AppError("CONFLICT", "Rollback transactions cannot be reversed", 409)
  }

  const execute = () => prisma.$transaction(async (tx) => {
    const existing = await tx.pointTransaction.findUnique({ where: { reversalOfId: original.id } })
    if (existing) {
      return { transaction: existing, studentTotalPoints: null, groupTotalPoints: null, pet: null, badge: null, growthDelta: 0 }
    }

    return createPointTransactionInTx(tx, {
      actorTeacherId,
      classroomId: original.classroomId,
      studentId: original.studentId,
      groupId: original.groupId,
      reversalOfId: original.id,
      delta: -original.delta,
      reason,
      source: PointTransactionSource.ROLLBACK,
      meta: { reversedTransactionId: original.id },
      requireSufficientBalance: original.studentId !== null && original.delta > 0,
    })
  })

  try {
    return await execute()
  } catch (error: unknown) {
    // A concurrent reversal either loses the unique(reversalOfId) race (P2002)
    // or trips the balance guard first — both mean "already reversed", so the
    // existing reversal is the correct idempotent answer.
    const uniqueConflict = error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2002"
    const lostRace = error instanceof AppError && error.code === "CONFLICT"
    if (!uniqueConflict && !lostRace) throw error

    const existing = await prisma.pointTransaction.findUnique({ where: { reversalOfId: original.id } })
    if (!existing) throw error
    return { transaction: existing, studentTotalPoints: null, groupTotalPoints: null, pet: null, badge: null, growthDelta: 0 }
  }
}
