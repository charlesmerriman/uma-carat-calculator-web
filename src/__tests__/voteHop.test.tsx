/** A vote's arrow and its score (motion/pvp/voteHop.ts): which way it goes, what rolls, and that None does nothing. */
import { act, cleanup, render } from "@testing-library/react"
import { useState } from "react"
import { afterEach, beforeEach, expect, it } from "vitest"
import { useVoteHop } from "../components/pvp/gallery/useVoteHop"
import { setMotionMode, type MotionMode } from "../services/motionStore"

let arrows: string[] = []
beforeEach(() => {
	arrows = []
	Element.prototype.animate = function (keyframes) {
		if (this instanceof SVGElement) arrows.push((keyframes as Keyframe[]).map(({ transform }) => transform).find((one) => `${one}`.includes("%")) as string ?? "dip")
		return { cancel() {}, finished: new Promise(() => {}) } as unknown as Animation
	}
	Element.prototype.getBoundingClientRect = () => new DOMRect(10, 10, 20, 20)
})
afterEach(() => {
	cleanup()
	Reflect.deleteProperty(Element.prototype, "animate")
	Reflect.deleteProperty(Element.prototype, "getBoundingClientRect")
})

function Votes() {
	const [score, setScore] = useState(4)
	const { scoreRef, hop } = useVoteHop(score)
	const vote = (choice: "up" | "down", next: number) => (
		<button onClick={(event) => { hop(event.currentTarget, choice, next === 4); setScore(next) }}>{`${choice} ${next}`}<svg /></button>
	)
	return <div>{vote("up", 5)}<b ref={scoreRef} data-figure="">{score}{null}</b>{vote("down", 3)}{vote("up", 4)}</div>
}

async function open(mode: MotionMode) {
	setMotionMode(mode)
	const { getByText } = render(<Votes />)
	await act(async () => { await import("../motion/pvp/voteHop") })
	return async (name: string) => {
		act(() => getByText(name).click())
		await act(async () => { for (let i = 0; i < 3; i += 1) await new Promise(requestAnimationFrame) })
	}
}

it("jumps up for a vote up, down for one down and dips for one taken back, and the score rolls", async () => {
	const press = await open("normal")
	await press("up 5")
	expect(document.querySelector("b")?.hasAttribute("data-rolling")).toBe(true)
	await press("down 3")
	await press("up 4")
	expect(arrows).toEqual([expect.stringContaining("translateY(-55%)"), expect.stringContaining("translateY(55%)"), "dip"])
	expect(document.querySelector("b")?.firstChild?.nodeValue).toBe("4")
})

it("does nothing on None", async () => {
	const press = await open("none")
	await press("up 5")
	expect(arrows).toEqual([])
	expect(document.querySelector("[data-rolling]")).toBeNull()
	expect(document.querySelector("b")?.textContent).toBe("5")
})
