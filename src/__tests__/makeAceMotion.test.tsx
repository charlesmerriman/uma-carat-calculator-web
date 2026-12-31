/** When Make Ace passes the two runners (motion/pvp/makeAce.ts): on that press, on Full, and for nothing else. */
import { act, fireEvent, render, screen } from "@testing-library/react"
import { useRef, useState } from "react"
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"
import { useMakeAceMotion } from "../components/team-trials/useMakeAceMotion"
import { setMotionMode } from "../services/motionStore"

let runs: Element[] = []

/** The test page lays nothing out: each column is 300 further to the right. */
beforeEach(() => {
	vi.useFakeTimers({ toFake: ["requestAnimationFrame", "cancelAnimationFrame", "performance"] })
	runs = []
	Element.prototype.animate = function () {
		runs.push(this)
		return { cancel: () => {}, finished: new Promise(() => {}) } as unknown as Animation
	}
	Element.prototype.getBoundingClientRect = function () {
		const lane = this.closest("section")
		return new DOMRect([...(lane?.parentElement?.children ?? [])].indexOf(lane as Element) * 300, 100, 200, 80)
	}
})
afterEach(() => {
	vi.useRealTimers()
	Reflect.deleteProperty(Element.prototype, "animate")
	Reflect.deleteProperty(Element.prototype, "getBoundingClientRect")
	localStorage.clear()
	act(() => setMotionMode("some"))
})

function Race() {
	const lanes = useRef<HTMLDivElement>(null)
	const pass = useMakeAceMotion(lanes)
	const [names, setNames] = useState(["Oguri Cap", "Gold Ship", "Smart Falcon"])
	return (
		<>
			<div ref={lanes}>
				{names.map((name, slot) => (
					<section key={slot}>
						<div className="g-who">
							{slot === 0 && <img className="g-ace" alt="ACE" />}
							{name}
						</div>
					</section>
				))}
			</div>
			<button onClick={() => { pass(2); setNames(([first, second, third]) => [third, second, first]) }}>Make Ace</button>
			<button onClick={() => setNames((was) => ["Agnes Tachyon", ...was.slice(1)])}>Change</button>
		</>
	)
}

async function open(mode: "none" | "some" | "full") {
	setMotionMode(mode)
	render(<Race />)
	await act(async () => { await import("../motion/pvp/makeAce") })
}
const press = (name: string) => {
	fireEvent.click(screen.getByRole("button", { name }))
	act(() => { vi.advanceTimersByTime(100) })
}
const copies = () => runs.filter((element) => element.hasAttribute("aria-hidden")).map((element) => element.textContent)

describe("Make Ace", () => {
	it("passes the two that change places, the new Ace in front, and stamps the tag", async () => {
		await open("full")
		press("Make Ace")
		expect(copies()).toEqual(["Oguri Cap", "Smart Falcon"])
		// The copy going to the first slot doesn't carry the tag there.
		expect(document.querySelectorAll("[aria-hidden] .g-ace")).toHaveLength(0)
		expect(runs.at(-1)).toBe(document.querySelector(".g-ace"))
	})

	it("has them standing where they stood in the frame that answers the press", async () => {
		await open("full")
		fireEvent.click(screen.getByRole("button", { name: "Make Ace" }))
		expect(runs).toEqual([])
		expect([...document.querySelectorAll<HTMLElement>("[aria-hidden]")].map((copy) => [copy.textContent, copy.style.left])).toEqual([["Oguri Cap", "0px"], ["Smart Falcon", "600px"]])
		expect([...document.querySelectorAll<HTMLElement>("section .g-who")].map((runner) => runner.style.opacity)).toEqual(["0", "", "0"])
	})

	it("leaves nothing behind when the next press comes halfway", async () => {
		await open("full")
		press("Make Ace")
		press("Make Ace")
		expect(document.querySelectorAll("[aria-hidden]")).toHaveLength(2)
		act(() => { window.dispatchEvent(new Event("scroll")) })
		expect(document.querySelectorAll("[aria-hidden]")).toHaveLength(0)
		expect([...document.querySelectorAll<HTMLElement>(".g-who, .g-ace")].every((element) => element.style.opacity === "")).toBe(true)
	})

	it("is the only edit that plays", async () => {
		await open("full")
		press("Change")
		expect(runs).toEqual([])
	})

	it.each(["none", "some"] as const)("changes at once on %s", async (mode) => {
		await open(mode)
		press("Make Ace")
		expect(runs).toEqual([])
		expect(document.querySelector("section")).toHaveTextContent("Smart Falcon")
	})
})
