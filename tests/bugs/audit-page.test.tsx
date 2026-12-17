import { render, screen } from "@testing-library/react"
import { describe, expect, it, vi } from "vitest"

const apiRequestMock = vi.hoisted(() => vi.fn())

vi.mock("@/lib/api-client", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/api-client")>()
  return { ...actual, apiRequest: apiRequestMock }
})

vi.mock("next/navigation", () => ({
  useParams: () => ({ classroomId: "class_1" }),
}))

vi.mock("@/components/layout/AppShell", () => ({
  AppShell: ({ children }: { children?: unknown }) => children,
}))

import AuditPage from "@/app/classrooms/[classroomId]/audit/content"

const transaction = (id: string, reason: string, delta: number, reversalOfId: string | null) => ({
  id,
  name: "小明",
  reason,
  delta,
  createdAt: "2026-08-21T01:12:00.000Z",
  reversalOfId,
})

function rowWith(text: string) {
  return screen.getAllByRole("row").find((row) => row.textContent?.includes(text))
}

describe("B05 / B14 audit ledger", () => {
  it("labels the reversed original as 已撤销, not the compensating row", async () => {
    apiRequestMock.mockResolvedValue({
      items: [transaction("t1", "答对问题", 5, null), transaction("t2", "录入错误", -5, "t1")],
      total: 2,
    })

    render(<AuditPage />)

    expect(await screen.findByText("答对问题")).toBeVisible()
    const original = rowWith("答对问题")
    const reversal = rowWith("录入错误")
    expect(original).toHaveTextContent("已撤销")
    expect(reversal).not.toHaveTextContent("有效")
    expect(reversal).toHaveTextContent("撤销记录")
  })

  it("still marks an ordinary, unreversed entry as 有效", async () => {
    apiRequestMock.mockResolvedValue({ items: [transaction("t9", "课堂发言", 2, null)], total: 1 })

    render(<AuditPage />)

    expect(await screen.findByText("课堂发言")).toBeVisible()
    expect(rowWith("课堂发言")).toHaveTextContent("有效")
    expect(screen.getByText(/共 1 条/)).toBeVisible()
    expect(screen.queryByText(/显示最近/)).not.toBeInTheDocument()
  })

  it("shows the real ledger total instead of the number of loaded rows", async () => {
    const items = Array.from({ length: 20 }, (_, index) => transaction(`t${index + 1}`, `第${index + 1}条`, 1, null))
    apiRequestMock.mockResolvedValue({ items, total: 25 })

    render(<AuditPage />)

    expect(await screen.findByText("第1条")).toBeVisible()
    expect(screen.getByText(/共 25 条/)).toBeVisible()
    expect(screen.queryByText(/共 20 条/)).not.toBeInTheDocument()
  })
})
