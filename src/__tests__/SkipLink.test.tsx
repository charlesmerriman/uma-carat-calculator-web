/** "Skip to content": one press takes the keyboard to the page's main area, and nothing is navigated. */
import { fireEvent, render, screen } from "@testing-library/react"
import { describe, expect, it } from "vitest"
import { SkipLink } from "../components/navbar/SkipLink"

describe("SkipLink", () => {
	it("moves the focus to the page's main area and leaves the address alone", () => {
		render(<><SkipLink /><button type="button">A place in the bar</button><main id="content" tabIndex={-1}>The page</main></>)
		fireEvent.click(screen.getByRole("link", { name: "Skip to content" }))
		expect(screen.getByRole("main")).toHaveFocus()
		expect(window.location.hash).toBe("")
	})
})
