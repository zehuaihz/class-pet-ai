import { render, screen, waitFor } from "@testing-library/react"
import { afterEach, describe, expect, it, vi } from "vitest"
import { AppShell } from "@/components/layout/AppShell"

let pathnameValue = "/classrooms/new"
const pushMock = vi.fn()

vi.mock("next/navigation", () => ({
  usePathname: () => pathnameValue,
  useRouter: () => ({ push: pushMock }),
}))

function mockFetch() {
  vi.stubGlobal(
    "fetch",
    vi.fn(async (input: RequestInfo | URL) => {
      const url = String(input)
      if (url === "/api/v1/classrooms") {
        return Response.json({ data: { items: [{ id: "class_1", name: "三年级2班" }] } })
      }
      if (url === "/api/v1/system-settings") {
        return Response.json({ data: { name: "班级动物园" } })
      }
      if (url === "/api/v1/me") {
        return Response.json({ data: { role: "TEACHER" } })
      }
      return new Response(null, { status: 404 })
    }),
  )
}

describe("B07 AppShell on /classrooms/new", () => {
  afterEach(() => {
    vi.unstubAllGlobals()
  })

  it("does not treat the literal segment 'new' as a classroom id", async () => {
    pathnameValue = "/classrooms/new"
    mockFetch()

    render(<AppShell>内容</AppShell>)

    const zooLinks = await screen.findAllByRole("link", { name: "动物园" })
    await waitFor(() => expect(zooLinks[0]).toHaveAttribute("href", "/classrooms/class_1/zoo"))
    expect(document.querySelector('a[href^="/classrooms/new/"]')).toBeNull()
    expect(screen.getByLabelText("班级切换器")).toHaveValue("class_1")
  })
})
