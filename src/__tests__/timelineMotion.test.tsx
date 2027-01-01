/**
 * When the Timeline's animations play (src/motion/timeline/), what
 * they leave behind (nothing), and when the Calculator's icon counts a staged
 * banner. Never how any of it looks. The test DOM can't animate, so `animate`
 * is a stand-in and an element is where its `data-box` says.
 */
import { act, render, screen } from "@testing-library/react"
import { Calculator } from "lucide-react"
import { MemoryRouter, useNavigate } from "react-router-dom"
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"
import { StagedCount } from "../motion/StagedCount"
import { holdCount, landCount, sawStaged } from "../motion/stagedCount"
import { beforeSettle, count } from "../motion/timeline"
import { CalculatorContext } from "../services/CalculatorContext"
import type { CalculatorContextType } from "../types/calculator"

let runs: Array<{ element: HTMLElement; keyframes: Keyframe[]; end: () => void }> = []
const realBox = Element.prototype.getBoundingClientRect

beforeEach(() => {
	runs = []
	Element.prototype.animate = function (keyframes) {
		let end = () => {}
		let stop = () => {}
		const finished = new Promise<void>((resolve, reject) => { end = resolve; stop = () => reject(new Error("cancelled")) })
		finished.catch(() => {})
		runs.push({ element: this as HTMLElement, keyframes: keyframes as Keyframe[], end: () => end() })
		return { finished, cancel: () => stop(), effect: { getComputedTiming: () => ({ progress: 0 }) } } as unknown as Animation
	}
	Element.prototype.getBoundingClientRect = function () {
		return new DOMRect(...((this as HTMLElement).dataset.box ?? "0,0,0,0").split(",").map(Number))
	}
})
afterEach(() => {
	Reflect.deleteProperty(Element.prototype, "animate")
	Element.prototype.getBoundingClientRect = realBox
	document.body.replaceChildren()
})

function listOf(...rows: string[]) {
	const list = document.createElement("div")
	list.innerHTML = rows.map((row, index) => `<div data-row-key="r${index}" data-box="0,${index * 100},800,90">${row}</div>`).join("")
	document.body.append(list)
	return { list, rows: [...list.children] as HTMLElement[] }
}
const box = (element: Element, value: string) => { (element as HTMLElement).dataset.box = value }

describe("a search that settles the list", () => {
	it("moves the rows that stayed, never the one the page is putting back", async () => {
		const { list, rows } = listOf("", "", "")
		const play = beforeSettle(list, "r2")
		rows[0].remove()
		box(rows[1], "0,0,800,90")
		box(rows[2], "0,100,800,90")
		play()
		// The key press is answered first: until then the row waits where it was.
		expect(runs).toHaveLength(0)
		expect(rows[1].style.translate).toBe("0px 100px")
		await vi.waitFor(() => expect(runs.map(({ element }) => element)).toEqual([rows[1]]))
		expect(rows.map(({ style }) => style.translate)).toEqual(["", "", ""])
	})

	it("sets off once when another letter comes before it has", async () => {
		const { list, rows } = listOf("", "")
		const type = (to: string) => {
			const play = beforeSettle(list, null)
			box(rows[1], to)
			play()
		}
		type("0,300,800,90")
		type("0,500,800,90")
		await vi.waitFor(() => expect(runs).toHaveLength(1))
		await new Promise((resolve) => setTimeout(resolve, 60))
		expect(runs).toHaveLength(1)
		expect(rows[1].style.translate).toBe("")
	})

	it("brings a row from far down the list from just outside the window", async () => {
		const { list, rows } = listOf("", "")
		box(rows[1], "0,9000,800,90")
		const play = beforeSettle(list, null)
		box(rows[1], "0,100,800,90")
		play()
		await vi.waitFor(() => expect(runs).toHaveLength(1))
		expect(runs[0].keyframes[0].transform).toBe(`translate(0px, ${window.innerHeight}px)`)
	})

	it("rolls the count after a search, and not when more rows load", async () => {
		const figure = document.createElement("span")
		figure.append("60")
		// A figure that isn't on the page never rolls.
		document.body.append(figure)
		const change = (value: string) => { figure.firstChild!.nodeValue = value; count([figure]) }
		// Past the last test's search.
		await new Promise((resolve) => setTimeout(resolve, 650))
		count([figure])
		change("90")
		expect(runs).toHaveLength(0)
		beforeSettle(listOf().list, null)()
		change("14")
		// The list is on screen first. Until the digits turn, the old number stays over the new one.
		expect(runs).toHaveLength(0)
		expect(figure.querySelector(".roll")!.textContent).toBe("90")
		expect(figure.hasAttribute("data-held")).toBe(true)
		await vi.waitFor(() => expect(runs.length).toBeGreaterThan(0))
		await act(async () => runs.forEach(({ end }) => end()))
		// The overlay stays, hidden: the number a player sees is the figure's own again.
		await vi.waitFor(() => expect(figure.hasAttribute("data-rolling")).toBe(false))
		expect(figure.firstChild?.nodeValue).toBe("14")
		expect(figure.hasAttribute("data-held")).toBe(false)
		expect(figure.querySelectorAll(".roll")).toHaveLength(1)
		figure.remove()
	})
})

describe("the count on the Calculator's icon", () => {
	let go: (path: string) => void
	const Go = () => {
		const navigate = useNavigate()
		go = (path) => act(() => { void navigate(path) })
		return null
	}
	const page = (ids: number[] | null) => (
		<CalculatorContext.Provider value={(ids ? { stagedBanners: ids.map((tempId) => ({ tempId })) } : undefined) as unknown as CalculatorContextType}>
			<Go />
			<StagedCount icon={Calculator} />
		</CalculatorContext.Provider>
	)
	const draw = (ids: number[]) => {
		const { rerender } = render(page(ids), { wrapper: ({ children }) => <MemoryRouter initialEntries={["/app/timeline"]}>{children}</MemoryRouter> })
		return (next: number[] | null) => rerender(page(next))
	}
	const shown = () => screen.queryByTitle(/staged$/)?.title ?? null
	beforeEach(() => act(() => sawStaged([])))

	it("counts a banner once its pictures have landed", () => {
		const stage = draw([])
		expect(shown()).toBeNull()
		act(holdCount)
		stage([-1])
		expect(shown()).toBeNull()
		act(landCount)
		expect(shown()).toBe("1 staged")
		// One staged with nothing to fly (a paid banner) counts at once.
		stage([-1, -2])
		expect(shown()).toBe("2 staged")
	})

	it("goes when the Calculator opens, and counts only what is staged after it", () => {
		const stage = draw([-1, -2])
		expect(shown()).toBe("2 staged")
		go("/app/selectors")
		expect(shown()).toBe("2 staged")
		go("/app")
		expect(shown()).toBeNull()
		go("/app/timeline")
		expect(shown()).toBeNull()
		stage([-1, -2, -3])
		expect(shown()).toBe("1 staged")
	})

	it("never outlives the staged banners, whose ids start over", () => {
		const stage = draw([-1])
		go("/app")
		stage(null)
		go("/app/timeline")
		stage([-1])
		expect(shown()).toBe("1 staged")
	})
})
