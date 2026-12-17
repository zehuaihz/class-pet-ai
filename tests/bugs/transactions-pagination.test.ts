import { beforeEach, describe, expect, it, vi } from "vitest"

const routeMocks = vi.hoisted(() => ({
  requireTeacher: vi.fn(),
  assertTeacherOwnsClassroom: vi.fn(),
  pointTransactionFindMany: vi.fn(),
  pointTransactionCount: vi.fn(),
}))

vi.mock("@/server/auth/session", () => ({
  requireTeacher: routeMocks.requireTeacher,
}))

vi.mock("@/server/services/classroom.service", () => ({
  assertTeacherOwnsClassroom: routeMocks.assertTeacherOwnsClassroom,
}))

vi.mock("@/server/db/prisma", () => ({
  prisma: {
    pointTransaction: {
      findMany: routeMocks.pointTransactionFindMany,
      count: routeMocks.pointTransactionCount,
    },
  },
}))

import { GET } from "@/app/api/v1/classrooms/[classroomId]/points/transactions/route"

const context = { params: Promise.resolve({ classroomId: "class_1" }) }

function list(query = "") {
  return GET(new Request(`http://test.local/api/v1/classrooms/class_1/points/transactions${query}`) as never, context)
}

describe("B14 classroom point transactions pagination", () => {
  beforeEach(() => {
    routeMocks.requireTeacher.mockResolvedValue({ teacherProfileId: "teacher_1" })
    routeMocks.assertTeacherOwnsClassroom.mockResolvedValue(undefined)
    routeMocks.pointTransactionFindMany.mockResolvedValue([])
    routeMocks.pointTransactionCount.mockResolvedValue(25)
  })

  it("honours a limit query parameter and reports the real total", async () => {
    const response = await list("?limit=50")
    const payload = await response.json()

    expect(routeMocks.pointTransactionFindMany).toHaveBeenCalledWith(expect.objectContaining({ take: 50 }))
    expect(routeMocks.pointTransactionCount).toHaveBeenCalledWith({ where: { classroomId: "class_1" } })
    expect(payload.data).toMatchObject({ total: 25, limit: 50, offset: 0, items: [] })
  })

  it("applies the offset and echoes the resolved paging back", async () => {
    const payload = await (await list("?limit=10&offset=30")).json()

    expect(routeMocks.pointTransactionFindMany).toHaveBeenCalledWith(expect.objectContaining({ take: 10, skip: 30 }))
    expect(payload.data).toMatchObject({ limit: 10, offset: 30 })
  })

  it.each([
    ["?limit=0", 1],
    ["?limit=9999", 500],
    ["?limit=abc", 20],
    ["?limit=2.5", 20],
    ["?limit=", 20],
    ["", 20],
  ])("clamps limit %s to %i", async (query, expectedTake) => {
    await list(query)

    expect(routeMocks.pointTransactionFindMany).toHaveBeenCalledWith(expect.objectContaining({ take: expectedTake }))
  })

  it.each([
    ["?offset=-5", 0],
    ["?offset=abc", 0],
  ])("normalises offset %s to %i", async (query, expectedSkip) => {
    await list(query)

    expect(routeMocks.pointTransactionFindMany).toHaveBeenCalledWith(expect.objectContaining({ skip: expectedSkip }))
  })
})
