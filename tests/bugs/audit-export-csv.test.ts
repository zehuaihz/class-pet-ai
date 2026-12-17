import { beforeEach, describe, expect, it, vi } from "vitest"

const mocks = vi.hoisted(() => ({
  assertTeacherOwnsClassroom: vi.fn(),
  pointTransactionFindMany: vi.fn(),
}))

vi.mock("@/server/services/classroom.service", () => ({
  assertTeacherOwnsClassroom: mocks.assertTeacherOwnsClassroom,
}))

vi.mock("@/server/db/prisma", () => ({
  prisma: { pointTransaction: { findMany: mocks.pointTransactionFindMany } },
}))

import { exportClassroomAudit } from "@/server/services/audit-export.service"

const row = (name: string, reason: string, delta: number) => ({
  createdAt: new Date("2026-08-21T01:12:00.000Z"),
  student: { name },
  group: null,
  reason,
  delta,
  source: "MANUAL",
  reversalOfId: null,
})

describe("B33 audit CSV export", () => {
  beforeEach(() => {
    mocks.assertTeacherOwnsClassroom.mockResolvedValue({})
  })

  it("neutralises spreadsheet formulas in free-text columns but leaves numbers intact", async () => {
    mocks.pointTransactionFindMany.mockResolvedValue([
      row("=HYPERLINK(\"http://evil\")", "+SUM(1,2)", 5),
      row("小明", "@cmd", -5),
      row("-2班 小红", "课堂发言\r\n第二行, 含逗号", 1),
    ])

    const csv = await exportClassroomAudit("teacher_1", "class_1")
    const lines = csv.split("\n")

    expect(lines[1]).toContain(`'=HYPERLINK(""http://evil"")`)
    expect(lines[1]).toContain(`'+SUM(1,2)`)
    expect(lines[2]).toContain("'@cmd")
    expect(lines[2]).toContain(",-5,") // negative delta stays a plain number
    expect(lines[3]).toContain(`'-2班 小红`)
    // An embedded CRLF splits the CSV text across lines; the cell itself is still one quoted value.
    expect(csv).toContain(`"课堂发言\r\n第二行, 含逗号"`)
  })
})
