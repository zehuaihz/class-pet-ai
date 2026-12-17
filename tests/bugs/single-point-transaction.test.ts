import { beforeEach, describe, expect, it, vi } from "vitest"

const routeMocks = vi.hoisted(() => ({
  requireTeacher: vi.fn(),
  createPointTransaction: vi.fn(),
}))

vi.mock("@/server/auth/session", () => ({
  requireTeacher: routeMocks.requireTeacher,
}))

vi.mock("@/server/services/point-transaction.service", () => ({
  createPointTransaction: routeMocks.createPointTransaction,
}))

import { POST } from "@/app/api/v1/points/transactions/route"

const call = (body: Record<string, unknown>) =>
  POST(
    new Request("http://test.local", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) }) as never,
  )

describe("B29 single point transaction route", () => {
  beforeEach(() => {
    routeMocks.requireTeacher.mockResolvedValue({ teacherProfileId: "teacher_1" })
    routeMocks.createPointTransaction.mockResolvedValue({ transaction: { id: "tx_1" } })
  })

  it("forces the MANUAL source so a client cannot mint irreversible ROLLBACK rows", async () => {
    await call({ classroomId: "class_1", studentId: "student_1", delta: 5, reason: "课堂发言", source: "ROLLBACK" })

    expect(routeMocks.createPointTransaction).toHaveBeenCalledWith(expect.objectContaining({ source: "MANUAL" }))
  })

  it("forwards a client idempotency key", async () => {
    await call({ classroomId: "class_1", studentId: "student_1", delta: 5, reason: "课堂发言", idempotencyKey: "nonce-1" })

    expect(routeMocks.createPointTransaction).toHaveBeenCalledWith(expect.objectContaining({ idempotencyKey: "nonce-1" }))
  })

  it("rejects a zero delta instead of recording a no-op transaction", async () => {
    const zero = await call({ classroomId: "class_1", studentId: "student_1", delta: 0, reason: "课堂发言" })

    expect(zero.status).toBe(422)
    expect(routeMocks.createPointTransaction).not.toHaveBeenCalled()
  })
})
