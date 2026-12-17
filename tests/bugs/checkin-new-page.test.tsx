import { render, screen, waitFor } from "@testing-library/react"
import userEvent from "@testing-library/user-event"
import { afterEach, describe, expect, it, vi } from "vitest"

vi.mock("next/navigation", () => ({
  useParams: () => ({ classroomId: "class_1" }),
  useRouter: () => ({ push: pushMock }),
}))

vi.mock("@/components/layout/AppShell", () => ({
  AppShell: ({ children }: { children?: unknown }) => children,
}))

const apiRequestMock = vi.hoisted(() => vi.fn())
const pushMock = vi.hoisted(() => vi.fn())

vi.mock("@/lib/api-client", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/api-client")>()
  return { ...actual, apiRequest: apiRequestMock }
})

import NewCheckinPage from "@/app/classrooms/[classroomId]/checkins/new/content"

describe("B08 create check-in task", () => {
  afterEach(() => {
    vi.clearAllMocks()
  })

  it("navigates back to the task list after a successful create instead of silently staying", async () => {
    apiRequestMock.mockResolvedValue({ id: "task_1" })
    const user = userEvent.setup()

    render(<NewCheckinPage />)
    await user.click(screen.getByRole("button", { name: /保存/ }))

    await waitFor(() => expect(pushMock).toHaveBeenCalledWith("/classrooms/class_1/checkins"))
    expect(apiRequestMock).toHaveBeenCalledTimes(1)
  })

  it("keeps the form and shows the error when the create fails", async () => {
    apiRequestMock.mockRejectedValue(new Error("boom"))
    const user = userEvent.setup()

    render(<NewCheckinPage />)
    await user.click(screen.getByRole("button", { name: /保存/ }))

    expect(await screen.findByText("创建失败")).toBeVisible()
    expect(screen.getByRole("button", { name: /保存/ })).toBeEnabled()
    expect(pushMock).not.toHaveBeenCalled()
  })
})
