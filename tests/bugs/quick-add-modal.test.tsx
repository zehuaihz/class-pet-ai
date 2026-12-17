import { render, screen } from "@testing-library/react"
import userEvent from "@testing-library/user-event"
import { describe, expect, it, vi } from "vitest"
import { QuickAddModal } from "@/components/points/QuickAddModal"

const student = { id: "student_1", name: "小明", totalPoints: 0 }
const negativeRules = [{ id: "rule_1", name: "迟到", pointDelta: -2 }]

function renderModal(onSubmit: (input: { studentId: string; delta: number; reason: string }) => Promise<void>) {
  render(<QuickAddModal open student={student} defaultRules={negativeRules} onSubmit={onSubmit} onOpenChange={() => undefined} />)
}

describe("B20 quick add modal", () => {
  it("keeps the sign when stepping a negative rule value", async () => {
    const user = userEvent.setup()
    renderModal(async () => undefined)

    await user.click(screen.getByRole("button", { name: "迟到" }))
    expect(screen.getByText("-2")).toBeVisible()
    await user.click(screen.getByRole("button", { name: "−" }))

    expect(screen.getByText("-3")).toBeVisible()
  })

  it("shows a failed submission inside the dialog instead of an unhandled rejection", async () => {
    const user = userEvent.setup()
    const onSubmit = vi.fn(async () => {
      throw new Error("权限不足")
    })
    renderModal(onSubmit)

    await user.type(screen.getByLabelText("自定义原因"), "课堂发言")
    await user.click(screen.getByRole("button", { name: "确认加分" }))

    expect(await screen.findByText("权限不足")).toBeVisible()
    expect(screen.getByRole("button", { name: "确认加分" })).toBeEnabled()
  })

  it("does not allow submitting a zero delta", async () => {
    const user = userEvent.setup()
    renderModal(async () => undefined)

    await user.click(screen.getByRole("button", { name: "−" })) // 1 -> 0
    await user.type(screen.getByLabelText("自定义原因"), "课堂发言")

    expect(screen.getByRole("button", { name: "确认加分" })).toBeDisabled()
  })
})
