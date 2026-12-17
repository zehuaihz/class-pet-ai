import { render, screen, waitFor } from "@testing-library/react"
import userEvent from "@testing-library/user-event"
import { afterEach, describe, expect, it, vi } from "vitest"
import LoginPage from "@/app/auth/login/page"

const fetchMock = vi.fn()

async function fillCredentials(user: ReturnType<typeof userEvent.setup>) {
  await user.type(screen.getByPlaceholderText("输入账号"), "student@example.com")
  await user.type(screen.getByPlaceholderText("输入密码"), "secret-123")
}

function respond(status: number, code: string) {
  fetchMock.mockResolvedValue(
    Response.json({ success: false, data: null, error: { code, message: "x" } }, { status }),
  )
}

describe("B11 login page feedback and submit guard", () => {
  afterEach(() => {
    vi.unstubAllGlobals()
  })

  it("explains a rate-limit response instead of blaming the credentials", async () => {
    respond(429, "RATE_LIMIT")
    vi.stubGlobal("fetch", fetchMock)
    const user = userEvent.setup()

    render(<LoginPage />)
    await fillCredentials(user)
    await user.click(screen.getByRole("button", { name: /登录/ }))

    expect(await screen.findByText("登录尝试次数过多，请稍后再试")).toBeVisible()
    expect(screen.queryByText("登录失败，请检查账号")).not.toBeInTheDocument()
    expect(screen.queryByText("服务器繁忙，请稍后重试")).not.toBeInTheDocument()
  })

  it("reports a server failure distinctly and lets the user retry", async () => {
    respond(503, "INTERNAL_ERROR")
    vi.stubGlobal("fetch", fetchMock)
    const user = userEvent.setup()

    render(<LoginPage />)
    await fillCredentials(user)
    await user.click(screen.getByRole("button", { name: /登录/ }))

    expect(await screen.findByText("服务器繁忙，请稍后重试")).toBeVisible()
    expect(screen.getByRole("button", { name: /登录/ })).toBeEnabled()
  })

  it("survives a network error without leaving the form stuck", async () => {
    fetchMock.mockRejectedValue(new TypeError("Failed to fetch"))
    vi.stubGlobal("fetch", fetchMock)
    const user = userEvent.setup()

    render(<LoginPage />)
    await fillCredentials(user)
    await user.click(screen.getByRole("button", { name: /登录/ }))

    expect(await screen.findByText("登录失败，请稍后重试")).toBeVisible()
    expect(screen.getByRole("button", { name: /登录/ })).toBeEnabled()
  })

  it("disables the submit button while a login request is in flight", async () => {
    fetchMock.mockImplementation(() => new Promise<Response>(() => undefined))
    vi.stubGlobal("fetch", fetchMock)
    const user = userEvent.setup()

    render(<LoginPage />)
    await fillCredentials(user)
    await user.click(screen.getByRole("button", { name: /登录/ }))

    await waitFor(() => expect(screen.getByRole("button", { name: /登录/ })).toBeDisabled())
    expect(fetchMock).toHaveBeenCalledTimes(1)
  })

  it("still shows a credentials message for a plain 401", async () => {
    respond(401, "UNAUTHORIZED")
    vi.stubGlobal("fetch", fetchMock)
    const user = userEvent.setup()

    render(<LoginPage />)
    await fillCredentials(user)
    await user.click(screen.getByRole("button", { name: /登录/ }))

    expect(await screen.findByText("登录失败，请检查账号")).toBeVisible()
  })
})
