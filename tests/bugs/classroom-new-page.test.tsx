import { render, screen, waitFor } from "@testing-library/react"
import userEvent from "@testing-library/user-event"
import { afterEach, describe, expect, it, vi } from "vitest"

vi.mock("@/components/layout/AppShell", () => ({
  AppShell: ({ children }: { children?: unknown }) => children,
}))

import NewClassroomPage from "@/app/classrooms/new/content"

const fetchMock = vi.fn()

describe("B22 create classroom form", () => {
  afterEach(() => {
    vi.unstubAllGlobals()
  })

  it("starts with empty fields instead of sample data", () => {
    render(<NewClassroomPage />)

    expect(screen.getByLabelText("班级名")).toHaveValue("")
    expect(screen.getByLabelText("年级")).toHaveValue("")
    expect(screen.getByLabelText("学校")).toHaveValue("")
  })

  it("submits only once while the request is in flight", async () => {
    fetchMock.mockImplementation(() => new Promise<Response>(() => undefined))
    vi.stubGlobal("fetch", fetchMock)
    const user = userEvent.setup()

    render(<NewClassroomPage />)
    await user.type(screen.getByLabelText("班级名"), "三年级2班")
    await user.click(screen.getByRole("button", { name: /保存/ }))

    await waitFor(() => expect(screen.getByRole("button", { name: /保存/ })).toBeDisabled())
    await user.click(screen.getByRole("button", { name: /保存/ }))
    expect(fetchMock).toHaveBeenCalledTimes(1)
  })

  it("shows the server message and re-enables the form on failure", async () => {
    fetchMock.mockResolvedValue(
      Response.json({ success: false, data: null, error: { code: "CONFLICT", message: "班级名重复" } }, { status: 409 }),
    )
    vi.stubGlobal("fetch", fetchMock)
    const user = userEvent.setup()

    render(<NewClassroomPage />)
    await user.type(screen.getByLabelText("班级名"), "三年级2班")
    await user.click(screen.getByRole("button", { name: /保存/ }))

    expect(await screen.findByText("班级名重复")).toBeVisible()
    expect(screen.getByRole("button", { name: /保存/ })).toBeEnabled()
  })
})
