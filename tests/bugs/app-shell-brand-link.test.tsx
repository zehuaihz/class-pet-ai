import { render, screen, waitFor } from "@testing-library/react"
import { afterEach, describe, expect, it, vi } from "vitest"
import { AppShell } from "@/components/layout/AppShell"

let pathnameValue = "/student"
const pushMock = vi.fn()

vi.mock("next/navigation", () => ({
  usePathname: () => pathnameValue,
  useRouter: () => ({ push: pushMock }),
}))

function mockFetch(role: string) {
  vi.stubGlobal(
    "fetch",
    vi.fn(async (input: RequestInfo | URL) => {
      const url = String(input)
      if (url === "/api/v1/classrooms") return Response.json({ data: { items: [] } })
      if (url === "/api/v1/system-settings") return Response.json({ data: { name: "班级动物园" } })
      if (url === "/api/v1/me") return Response.json({ data: { role } })
      return new Response(null, { status: 404 })
    }),
  )
}

function brandLink() {
  return screen.getAllByRole("link", { name: /班级动物园/ })[0]
}

describe("B27 AppShell brand link per role", () => {
  afterEach(() => {
    vi.unstubAllGlobals()
  })

  it.each([
    ["STUDENT", "/student"],
    ["PARENT", "/parent"],
    ["TEACHER", "/dashboard"],
  ])("sends %s to their own home instead of the teacher dashboard", async (role, href) => {
    pathnameValue = href
    mockFetch(role)

    render(<AppShell>内容</AppShell>)

    await waitFor(() => expect(brandLink()).toHaveAttribute("href", href))
  })
})
