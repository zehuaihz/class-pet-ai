import { beforeEach, describe, expect, it, vi } from "vitest"

const routeMocks = vi.hoisted(() => ({
  requireTeacher: vi.fn(),
  approveCheckinRecord: vi.fn(),
  rejectCheckinRecord: vi.fn(),
}))

vi.mock("@/server/auth/session", () => ({
  requireTeacher: routeMocks.requireTeacher,
}))

vi.mock("@/server/services/checkin-record.service", () => ({
  approveCheckinRecord: routeMocks.approveCheckinRecord,
  rejectCheckinRecord: routeMocks.rejectCheckinRecord,
}))

import { PATCH } from "@/app/api/v1/checkin-tasks/[taskId]/records/route"
import { AppError } from "@/server/utils/errors"

const context = { params: Promise.resolve({ taskId: "task_1" }) }
const patch = (body: unknown) =>
  new Request("http://test.local", { method: "PATCH", body: JSON.stringify(body) }) as never

describe("B18 PATCH checkin-tasks/[taskId]/records", () => {
  beforeEach(() => {
    routeMocks.requireTeacher.mockResolvedValue({ teacherProfileId: "teacher_1" })
    routeMocks.approveCheckinRecord.mockReset()
    routeMocks.rejectCheckinRecord.mockReset()
  })

  it("returns a 422 envelope for an unknown action instead of rejecting the record", async () => {
    const response = await PATCH(patch({ action: "bogus", recordId: "record_1" }), context)
    const payload = await response.json()

    expect(response.status).toBe(422)
    expect(payload).toMatchObject({ success: false, error: { code: "VALIDATION_ERROR" } })
    expect(routeMocks.rejectCheckinRecord).not.toHaveBeenCalled()
    expect(routeMocks.approveCheckinRecord).not.toHaveBeenCalled()
  })

  it.each([
    ["missing recordId", { action: "approve" }],
    ["missing action", { recordId: "record_1" }],
    ["blank recordId", { action: "approve", recordId: "" }],
    ["action with stray whitespace", { action: "reject ", recordId: "record_1" }],
  ])("returns 422 when the body has %s", async (_label, body) => {
    const response = await PATCH(patch(body), context)

    expect(response.status).toBe(422)
    expect(routeMocks.approveCheckinRecord).not.toHaveBeenCalled()
    expect(routeMocks.rejectCheckinRecord).not.toHaveBeenCalled()
  })

  it("returns a 422 envelope when the body is not JSON", async () => {
    const response = await PATCH(new Request("http://test.local", { method: "PATCH", body: "not-json" }) as never, context)

    expect(response.status).toBe(422)
  })

  it("returns a 401 envelope when the caller is not authenticated", async () => {
    routeMocks.requireTeacher.mockRejectedValue(new AppError("UNAUTHORIZED", "Login required"))

    const response = await PATCH(patch({ action: "approve", recordId: "record_1" }), context)
    const payload = await response.json()

    expect(response.status).toBe(401)
    expect(payload).toMatchObject({ success: false, error: { code: "UNAUTHORIZED" } })
  })

  it("routes approve and reject to the right service", async () => {
    routeMocks.approveCheckinRecord.mockResolvedValue({ id: "record_1", status: "APPROVED" })
    routeMocks.rejectCheckinRecord.mockResolvedValue({ id: "record_2", status: "REJECTED" })

    const approved = await PATCH(patch({ action: "approve", recordId: "record_1" }), context)
    const rejected = await PATCH(patch({ action: "reject", recordId: "record_2" }), context)

    expect((await approved.json()).data.status).toBe("APPROVED")
    expect((await rejected.json()).data.status).toBe("REJECTED")
  })
})
