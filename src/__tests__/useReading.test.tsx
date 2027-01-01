import { act, fireEvent, render, screen } from "@testing-library/react"
import { afterEach, beforeEach, expect, it, vi } from "vitest"
import { JumpBar } from "../components/encyclopedia/pieces"

// jsdom lays nothing out: each part stands where `tops` says.
const tops: Record<string, number> = {}
const ITEMS = [{ id: "stats", label: "Stats" }, { id: "aptitudes", label: "Aptitudes" }, { id: "skills", label: "Skills" }]

const scrolled = (now: Record<string, number>) => act(() => {
	Object.assign(tops, now)
	document.dispatchEvent(new Event("scroll"))
})
const reading = () => screen.getAllByRole("button").filter((word) => word.hasAttribute("aria-current")).map((word) => word.textContent)

beforeEach(() => {
	Object.assign(tops, { stats: 900, aptitudes: 900, skills: 1500 })
	vi.stubGlobal("innerHeight", 800)
	vi.stubGlobal("innerWidth", 1200)
	Element.prototype.scrollIntoView = vi.fn()
	vi.spyOn(Element.prototype, "getBoundingClientRect").mockImplementation(function (this: Element) {
		if (this.matches("nav")) return new DOMRect(0, 0, 1200, 50)
		return new DOMRect(0, tops[this.id] ?? 0, 500, 400)
	})
	render(
		<>
			<style>{".enc-jump { position: sticky }"}</style>
			<JumpBar items={ITEMS} />
			{ITEMS.map(({ id }) => <section key={id} id={id} />)}
		</>
	)
})
afterEach(() => {
	vi.restoreAllMocks()
	vi.unstubAllGlobals()
})

it("says which part is being read, and of two beside each other the first", () => {
	expect(reading()).toEqual([])
	scrolled({ stats: 200, aptitudes: 200, skills: 800 })
	expect(reading()).toEqual(["Stats"])
	scrolled({ stats: -400, aptitudes: -400, skills: 200 })
	expect(reading()).toEqual(["Skills"])
	scrolled({ stats: 500, aptitudes: 500, skills: 1100 })
	expect(reading()).toEqual([])
})

it("goes straight to the part that was pressed and stays there until it has left the window", () => {
	scrolled({ stats: -900, aptitudes: -900, skills: 100 })
	fireEvent.click(screen.getByRole("button", { name: "Aptitudes" }))
	expect(reading()).toEqual(["Aptitudes"])
	// The page is still on its way, and Skills is still the last one up.
	scrolled({ stats: -600, aptitudes: -600, skills: 200 })
	expect(reading()).toEqual(["Aptitudes"])
	scrolled({ stats: 60, aptitudes: 60, skills: 700 })
	expect(reading()).toEqual(["Aptitudes"])
	scrolled({ stats: -500, aptitudes: -500, skills: 100 })
	expect(reading()).toEqual(["Skills"])
})

it("lets go of a pressed part when the page is taken by hand before it got there", () => {
	scrolled({ stats: -900, aptitudes: -900, skills: 100 })
	fireEvent.click(screen.getByRole("button", { name: "Stats" }))
	document.dispatchEvent(new Event("wheel"))
	scrolled({ stats: -850, aptitudes: -850, skills: 150 })
	expect(reading()).toEqual(["Skills"])
})
