import { fireEvent, render } from "@testing-library/react"
import { describe, expect, it } from "vitest"
import { PetVisual } from "@/components/pets/PetVisual"

type RenderResult = ReturnType<typeof render>

/** The outer span carries role="img"; the inner <img> is what probes the asset files. */
function visual(result: RenderResult) {
  return result.container.querySelector('span[role="img"]')!
}
function innerImage(result: RenderResult) {
  return visual(result).querySelector("img")
}

/** Every extension probe fails, which puts the component into its emoji fallback. */
function exhaustImageProbes(result: RenderResult) {
  for (let probe = 0; probe < 3; probe += 1) {
    const img = innerImage(result)
    if (img) fireEvent.error(img)
  }
}

describe("B24 PetVisual fallback reset", () => {
  it("probes image assets again when the species changes after a fallback", () => {
    const result = render(<PetVisual speciesKey="dog-husky" level={1} />)

    exhaustImageProbes(result)
    expect(visual(result)).toHaveTextContent("🐶") // husky has no shipped asset

    result.rerender(<PetVisual speciesKey="cat-orange" level={1} />)

    expect(innerImage(result)?.getAttribute("src")).toBe("/pets/cat-orange-lv1.png")
  })

  it("also resets when only the level changes", () => {
    const result = render(<PetVisual speciesKey="dog-husky" level={1} />)

    exhaustImageProbes(result)
    result.rerender(<PetVisual speciesKey="dog-husky" level={2} />)

    expect(innerImage(result)?.getAttribute("src")).toBe("/pets/dog-husky-lv2.png")
  })

  it("keeps showing the emoji while the species and level stay the same", () => {
    const result = render(<PetVisual speciesKey="dog-husky" level={1} />)

    exhaustImageProbes(result)
    result.rerender(<PetVisual speciesKey="dog-husky" level={1} />)

    expect(innerImage(result)).toBeNull()
    expect(visual(result)).toHaveTextContent("🐶")
  })
})
