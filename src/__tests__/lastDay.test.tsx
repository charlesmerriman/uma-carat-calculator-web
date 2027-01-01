/** The countdown pill on the day a window ends: hours and minutes, turned over once a minute. */
import { act, render } from "@testing-library/react"
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"
import { TimelineCountdown } from "../components/timeline/TimelineCard"
import { endsToday, timeLeft } from "../components/timeline/timelineShared"

const at = (day: number, hours: number, minutes = 0) => new Date(2027, 0, day, hours, minutes).toISOString()

describe("timeLeft", () => {
	const end = new Date(2027, 0, 8, 15, 59, 59)
	it.each([
		[new Date(2027, 0, 8, 9, 59, 59), "6h 00m"],
		[new Date(2027, 0, 8, 9, 58, 0), "6h 02m"],
		[new Date(2027, 0, 8, 15, 0, 0), "1h 00m"],
		[new Date(2027, 0, 8, 15, 1, 0), "59m"],
		[new Date(2027, 0, 8, 15, 59, 0), "1m"],
		[new Date(2027, 0, 8, 16, 0, 0), null],
	])("at %s it says %s", (now, left) => expect(timeLeft(end, now.getTime())).toBe(left))
})

describe("endsToday", () => {
	const today = new Date(2027, 0, 8, 9)
	it("is for a window that ends today and opened before", () => {
		expect(endsToday(at(1, 16), at(8, 15, 59), today)).toEqual(new Date(2027, 0, 8, 15, 59))
		expect(endsToday(at(1, 16), at(9, 0, 30), today)).toBeNull()
		expect(endsToday(at(8, 8), at(8, 15, 59), today)).toBeNull()
		expect(endsToday(at(1, 16), at(7, 15, 59), today)).toBeNull()
	})
})

describe("the pill", () => {
	beforeEach(() => vi.useFakeTimers({ now: new Date(2027, 0, 8, 15, 57, 50) }))
	afterEach(() => vi.useRealTimers())

	it("counts down by the minute and ends", () => {
		const { container, unmount } = render(<TimelineCountdown start={at(1, 16)} end={at(8, 15, 59)} today={new Date()} />)
		const pill = container.querySelector(".tl-countdown") as HTMLElement
		expect(pill).toHaveTextContent("Ends in 2m")
		act(() => vi.advanceTimersByTime(10_000))
		expect(pill).toHaveTextContent("Ends in 1m")
		expect(pill.dataset.state).toBe("closing")
		act(() => vi.advanceTimersByTime(60_000))
		expect(pill).toHaveTextContent(/^Ended$/)
		expect(pill.dataset.state).toBe("ended")
		unmount()
		expect(vi.getTimerCount()).toBe(0)
	})

	it("leaves every other day as it was, with no clock running", () => {
		const { container } = render(<TimelineCountdown start={at(1, 16)} end={at(9, 15, 59)} today={new Date()} />)
		expect(container).toHaveTextContent("Ends Tomorrow")
		expect(vi.getTimerCount()).toBe(0)
	})
})
