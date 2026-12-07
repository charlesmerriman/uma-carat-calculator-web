/**
 * Admin view's marks (notes/admin-overhaul-plan.md, "Marks"): the floating
 * label that names the record under the pointer, and the mark and label the
 * open record keeps. The outlines themselves are CSS (admin.css), which jsdom
 * does not apply; what is tested here is which element carries which mark.
 */
import { act, fireEvent, render, screen } from "@testing-library/react"
import { afterEach, beforeEach, describe, expect, it } from "vitest"
import { AdminLayer } from "../components/admin/AdminLayer"
import { closeAdminEditor } from "../components/admin/adminSelection"
import { clearAdminFlags, resetAdminModeStoreForTests } from "../services/adminModeStore"

const labels = () => [...document.querySelectorAll<HTMLElement>(".admin-mark-label")]
const shown = () => labels().filter((label) => !label.hidden).map((label) => label.textContent)

beforeEach(() => {
	localStorage.clear()
	resetAdminModeStoreForTests()
	clearAdminFlags()
})
afterEach(() => {
	act(() => void closeAdminEditor(true))
})

describe("the label on the record under the pointer", () => {
	it("names its kind as the admin words it, with the key that opens it", () => {
		render(
			<>
				<AdminLayer labels={{ uma: "Uma", bannertimeline: "Banner timeline" }} />
				<a href="#u" data-hover-card="uma:198">Kitasan Black</a>
				<section data-admin="bannertimeline:150">A window</section>
			</>,
		)
		expect(shown()).toEqual([])
		fireEvent.mouseOver(screen.getByText("Kitasan Black"))
		expect(shown()).toEqual(["UmaE"])
		fireEvent.mouseOver(screen.getByText("A window"))
		expect(shown()).toEqual(["Banner timelineE"])
		// Off every target: nothing is named.
		fireEvent.mouseOver(document.body)
		expect(shown()).toEqual([])
	})

	it("says Edit when the table's name has not arrived", () => {
		render(
			<>
				<AdminLayer />
				<a href="#u" data-hover-card="uma:198">Kitasan Black</a>
			</>,
		)
		fireEvent.mouseOver(screen.getByText("Kitasan Black"))
		expect(shown()).toEqual(["EditE"])
	})

	it("is the admin's own chrome, and goes when Admin view does", () => {
		const { unmount } = render(<AdminLayer />)
		expect(labels()).toHaveLength(2)
		expect(labels().every((label) => label.hasAttribute("data-admin-chrome"))).toBe(true)
		unmount()
		expect(labels()).toHaveLength(0)
	})
})

describe("the open record", () => {
	it("keeps its mark and an Editing label while its editor is open, on every tile that draws it", () => {
		render(
			<>
				<AdminLayer labels={{ uma: "Uma" }} />
				<a href="#a" data-hover-card="uma:198">First tile</a>
				<a href="#b" data-hover-card="uma:198">Second tile</a>
				<a href="#c" data-hover-card="uma:7">Another uma</a>
			</>,
		)
		fireEvent.click(screen.getByText("First tile"))
		expect(screen.getByText("First tile")).toHaveAttribute("data-admin-editing")
		expect(screen.getByText("Second tile")).toHaveAttribute("data-admin-editing")
		expect(screen.getByText("Another uma")).not.toHaveAttribute("data-admin-editing")
		// One label for the record, and no second label naming it under the pointer.
		fireEvent.mouseOver(screen.getByText("First tile"))
		expect(shown()).toEqual(["Editing"])
		// Another record under the pointer is still named.
		fireEvent.mouseOver(screen.getByText("Another uma"))
		expect(shown().sort()).toEqual(["Editing", "UmaE"])

		act(() => void closeAdminEditor(true))
		expect(screen.getByText("First tile")).not.toHaveAttribute("data-admin-editing")
		expect(shown()).toEqual(["UmaE"])
	})
})
