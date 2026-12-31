/**
 * A copy of something with pictures in it goes on the page once they can be
 * shown (motion/copy.ts): before that it is an empty frame over the real one.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"
import { fly } from "../motion/fly"

const box = (left: number, width = 100) => new DOMRect(left, 0, width, 20)
const settled = () => new Promise((resolve) => setTimeout(resolve))
let card: HTMLElement
let decoded: () => void
let failed: () => void
let delays: Array<number | undefined>

beforeEach(() => {
	delays = []
	card = document.createElement("div")
	card.innerHTML = '<img src="uma.webp" srcset="small.webp 1x" loading="lazy">'
	document.body.append(card)
	HTMLImageElement.prototype.decode = () => new Promise((resolve, reject) => { [decoded, failed] = [resolve, () => reject(new Error("no picture"))] })
	Element.prototype.animate = function (_, timing) {
		delays.push((timing as KeyframeAnimationOptions).delay as number)
		let cancel = () => {}
		const finished = new Promise<never>((_resolve, reject) => { cancel = () => reject(new Error("cancelled")) })
		return { cancel: () => cancel(), finished } as unknown as Animation
	}
})
afterEach(() => {
	card.remove()
	vi.useRealTimers()
	Reflect.deleteProperty(HTMLImageElement.prototype, "decode")
	Reflect.deleteProperty(Element.prototype, "animate")
})

describe("a copy with a picture in it", () => {
	it("flies once the picture can be shown, and not before", async () => {
		const flight = fly(card, box(0), box(300))!
		await settled()
		expect(document.body.lastElementChild).toBe(card)
		decoded()
		await settled()
		const copy = document.body.lastElementChild!
		expect(copy).not.toBe(card)
		expect(copy.querySelector("img")).not.toHaveAttribute("srcset")
		flight.stop()
		await flight.done
		expect(copy.isConnected).toBe(false)
	})

	it("stays off the page when it is stopped before that, or its picture is broken", async () => {
		const stopped = fly(card, box(0), box(300))!
		stopped.stop()
		await stopped.done
		decoded()
		await settled()
		const broken = fly(card, box(0), box(300))!
		failed()
		await broken.done
		expect(document.body.lastElementChild).toBe(card)
		expect(delays).toEqual([])
	})

	it("doesn't fly when the picture takes too long, and takes the wait off its delay", async () => {
		vi.useFakeTimers()
		const late = fly(card, box(0), box(300))!
		await vi.advanceTimersByTimeAsync(500)
		await late.done
		decoded()
		await vi.advanceTimersByTimeAsync(0)
		expect(document.body.lastElementChild).toBe(card)

		const second = fly(card, box(0), box(300), { delay: 90 })!
		await vi.advanceTimersByTimeAsync(30)
		decoded()
		await vi.advanceTimersByTimeAsync(0)
		expect(delays).toEqual([60])
		second.stop()
		await second.done
	})
})
