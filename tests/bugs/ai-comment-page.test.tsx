import { act, render, screen, waitFor } from "@testing-library/react"
import userEvent from "@testing-library/user-event"
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"

vi.mock("next/navigation", () => ({
  useParams: () => ({ classroomId: "class_1" }),
}))

vi.mock("@/components/layout/AppShell", () => ({
  AppShell: ({ children }: { children?: unknown }) => children,
}))

const apiRequestMock = vi.hoisted(() => vi.fn())

vi.mock("@/lib/api-client", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/api-client")>()
  return { ...actual, apiRequest: apiRequestMock }
})

import AiCommentPage from "@/app/classrooms/[classroomId]/ai/comment/content"

const jobResponse = (status: "PENDING" | "SUCCEEDED" | "FAILED") =>
  ({ status, outputJson: { text: "草稿" }, errorMessage: null })

function mockApi(jobStatus: "PENDING" | "SUCCEEDED" | "FAILED") {
  apiRequestMock.mockImplementation(async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = String(input)
    if (url.endsWith("/comments")) return { items: [] }
    if (url.endsWith("/students")) return { items: [{ id: "student_1", name: "小明" }] }
    if (url.endsWith("/comment-draft") && init?.method === "POST") return { jobId: "job_1" }
    if (url.endsWith("/api/v1/ai/jobs/job_1")) return jobResponse(jobStatus)
    throw new Error(`unexpected request ${url}`)
  })
}

/** Only the poll interval is faked; everything else keeps using real timers. */
function useFakePolling() {
  vi.useFakeTimers({ toFake: ["setInterval", "clearInterval"] })
}

async function startDraft() {
  const user = userEvent.setup()
  render(<AiCommentPage />)
  await screen.findByRole("option", { name: "小明" }) // roster loaded, first student preselected
  await user.click(screen.getByRole("button", { name: /生成草稿/ }))
  await waitFor(() => expect(screen.getByRole("button", { name: /生成中/ })).toBeDisabled())
}

function jobPolls() {
  return apiRequestMock.mock.calls.filter((call) => String(call[0]).endsWith("/api/v1/ai/jobs/job_1")).length
}

describe("B09 AI comment draft polling", () => {
  beforeEach(() => {
    mockApi("PENDING")
  })

  afterEach(() => {
    vi.useRealTimers()
    vi.clearAllMocks()
  })

  it("stops polling after the time budget and lets the teacher retry", async () => {
    useFakePolling()
    await startDraft()

    // 45 intervals > the 40-poll budget.
    await act(async () => {
      await vi.advanceTimersByTimeAsync(45 * 1500)
    })

    expect(screen.getByText("生成超时，请稍后重试")).toBeVisible()
    expect(screen.getByRole("button", { name: /生成草稿/ })).toBeEnabled()
    const pollsAfterTimeout = jobPolls()
    await act(async () => {
      await vi.advanceTimersByTimeAsync(10 * 1500)
    })
    expect(jobPolls()).toBe(pollsAfterTimeout)
  })

  it("ignores a slow poll response that lands after the timeout instead of re-locking the form", async () => {
    useFakePolling()
    let polls = 0
    let releaseSlowResponse: (value: unknown) => void = () => undefined
    apiRequestMock.mockImplementation(async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input)
      if (url.endsWith("/comments")) return { items: [] }
      if (url.endsWith("/students")) return { items: [{ id: "student_1", name: "小明" }] }
      if (url.endsWith("/comment-draft") && init?.method === "POST") return { jobId: "job_1" }
      polls += 1
      // The request started by the last allowed poll stays in flight when the budget runs out.
      if (polls === 40) return new Promise((resolve) => {
        releaseSlowResponse = resolve
      })
      return jobResponse("PENDING")
    })
    await startDraft()

    await act(async () => {
      await vi.advanceTimersByTimeAsync(41 * 1500)
    })
    expect(screen.getByText("生成超时，请稍后重试")).toBeVisible()

    await act(async () => {
      releaseSlowResponse(jobResponse("PENDING"))
      await vi.advanceTimersByTimeAsync(0)
    })

    expect(screen.getByRole("button", { name: /生成草稿/ })).toBeEnabled()
    expect(screen.getByText("生成超时，请稍后重试")).toBeVisible()
  })

  it("shows the draft and stops polling when the job succeeds", async () => {
    useFakePolling()
    mockApi("SUCCEEDED")
    await startDraft()

    await act(async () => {
      await vi.advanceTimersByTimeAsync(1500)
    })
    expect(screen.getByDisplayValue("草稿")).toBeVisible()

    const pollsAfterSuccess = jobPolls()
    await act(async () => {
      await vi.advanceTimersByTimeAsync(10 * 1500)
    })
    expect(jobPolls()).toBe(pollsAfterSuccess)
  })
})
