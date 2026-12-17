import { render, screen, waitFor } from "@testing-library/react"
import { afterEach, describe, expect, it, vi } from "vitest"

vi.mock("@/components/layout/AppShell", () => ({
  AppShell: ({ children }: { children?: unknown }) => children,
}))

const apiRequestMock = vi.hoisted(() => vi.fn())

vi.mock("@/lib/api-client", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/api-client")>()
  return { ...actual, apiRequest: apiRequestMock }
})

import DashboardPage from "@/app/dashboard/content"

function mockApi(today?: Record<string, number>) {
  apiRequestMock.mockImplementation(async (input: RequestInfo | URL) => {
    const url = String(input)
    if (url === "/api/v1/classrooms") return { items: [{ id: "class_1", name: "三年级2班" }] }
    if (url.endsWith("/dashboard")) {
      return { today, pet: { name: "班级宠物", level: 1 }, topStudents: [], activeTasks: [], recentTransactions: [] }
    }
    throw new Error(`unexpected request ${url}`)
  })
}

describe("B25 dashboard page", () => {
  afterEach(() => {
    vi.clearAllMocks()
    window.localStorage.clear()
  })

  it("shows points actually awarded today under 今日加分, not the net balance", async () => {
    mockApi({ checkinRate: 0, pointCount: 10, awardedPointCount: 15, missedCount: 0 })

    render(<DashboardPage />)

    const label = await screen.findByText("今日加分")
    const tile = label.parentElement!.parentElement!
    await waitFor(() => expect(tile).toHaveTextContent("15"))
    expect(tile).not.toHaveTextContent("10")
  })
})
