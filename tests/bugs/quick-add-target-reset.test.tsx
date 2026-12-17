import { render, screen } from "@testing-library/react"
import userEvent from "@testing-library/user-event"
import { describe, expect, it, vi } from "vitest"
import { QuickAddModal } from "@/components/points/QuickAddModal"

const students = [
  { id: "student_a", name: "小明", totalPoints: 10 },
  { id: "student_b", name: "小红", totalPoints: 5 },
]
const negativeRule = { id: "rule_1", name: "迟到", pointDelta: -2 }

function renderModal(onSubmit: (input: { studentId: string; delta: number; reason: string }) => Promise<void>, open = true) {
  return render(
    <QuickAddModal
      open={open}
      student={students[0]}
      students={students}
      defaultRules={[negativeRule]}
      onSubmit={onSubmit as never}
      onOpenChange={() => undefined}
    />,
  )
}

describe("QuickAddModal target and reset behaviour", () => {
  it("lets the teacher pick a different target than the top-ranked student", async () => {
    const onSubmit = vi.fn(async () => undefined)
    const user = userEvent.setup()
    renderModal(onSubmit)

    await user.selectOptions(screen.getByLabelText("加分对象"), "student_b")
    expect(screen.getByRole("heading", { name: /给 小红 加分/ })).toBeVisible()
    await user.type(screen.getByLabelText("自定义原因"), "课堂发言")
    await user.click(screen.getByRole("button", { name: /确认加分/ }))

    expect(onSubmit).toHaveBeenCalledWith(expect.objectContaining({ studentId: "student_b", delta: 1 }))
  })

  it("starts every opening from a clean slate instead of the previous student's input", async () => {
    const onSubmit = vi.fn(async () => undefined)
    const user = userEvent.setup()
    const { rerender } = renderModal(onSubmit)

    await user.click(screen.getByRole("button", { name: "迟到" })) // delta -2, reason 迟到
    rerender(
      <QuickAddModal open={false} student={students[0]} students={students} defaultRules={[negativeRule]} onSubmit={onSubmit as never} onOpenChange={() => undefined} />,
    )
    rerender(
      <QuickAddModal open student={students[1]} students={students} defaultRules={[negativeRule]} onSubmit={onSubmit as never} onOpenChange={() => undefined} />,
    )

    expect(screen.getByRole("heading", { name: /给 小红 加分/ })).toBeVisible()
    expect(screen.getByLabelText("自定义原因")).toHaveValue("")
    expect(screen.getByText("1")).toBeVisible() // delta reset to the default
  })
})
