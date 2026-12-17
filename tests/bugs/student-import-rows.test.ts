import { describe, expect, it } from "vitest"
import { rowsToStudents } from "@/lib/student-import"

describe("student import row numbers", () => {
  it("reports the real spreadsheet row even when blank rows are skipped", () => {
    const students = rowsToStudents([
      ["姓名", "学号"],
      ["小明", "001"], // spreadsheet row 2
      ["", ""], // row 3: blank, skipped
      ["", "003"], // row 4: name missing -> the error must say row 4
      ["小红", "004"], // row 5
    ])

    expect(students).toEqual([
      { name: "小明", studentNo: "001", row: 2 },
      { name: "", studentNo: "003", row: 4 },
      { name: "小红", studentNo: "004", row: 5 },
    ])
  })
})
