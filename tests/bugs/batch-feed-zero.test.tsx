import { render, screen } from "@testing-library/react"
import userEvent from "@testing-library/user-event"
import { describe, expect, it } from "vitest"
import { BatchFeedModal } from "@/components/pets/BatchFeedModal"

describe("B21 batch feed modal zero delta", () => {
  it("blocks a zero delta that the server would reject", async () => {
    const user = userEvent.setup()
    render(<BatchFeedModal open classroomId="class_1" mode="all" targetCount={3} onClose={() => undefined} onDone={() => undefined} />)

    await user.click(screen.getByRole("button", { name: "−" })) // +1 -> 0
    expect(screen.getByText("0")).toBeVisible()
    await user.type(screen.getByPlaceholderText("例如：早读表现优秀"), "早读")

    expect(screen.getByRole("button", { name: "确认" })).toBeDisabled()
  })

  it("still allows a negative delta", async () => {
    const user = userEvent.setup()
    render(<BatchFeedModal open classroomId="class_1" mode="all" targetCount={3} onClose={() => undefined} onDone={() => undefined} />)

    await user.click(screen.getByRole("button", { name: "−" }))
    await user.click(screen.getByRole("button", { name: "−" })) // 0 -> -1
    await user.type(screen.getByPlaceholderText("例如：早读表现优秀"), "迟到")

    expect(screen.getByRole("button", { name: "确认" })).toBeEnabled()
  })
})
