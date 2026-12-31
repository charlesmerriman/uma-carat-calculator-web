import { canPlay } from "../play"
import { between, type Corner } from "./bendLine"
import { RUN_MS, caratsOn, reaches, runSteps, type RunStep } from "./runPath"
import { COUNT_MS, create, createLine, dates, heights, paintDot, samePlot, tenth, type ForecastShape } from "./shape"
import "./runner.css"

/**
 * YOUR UMA RUNS THE FORECAST (Full). Once a session she runs from today to the end
 * of the plan with the carats counting beside her, laying the line down behind her
 * and dropping at each banner to what is left after its pulls. From then on she is
 * the chart's pointer: she stands on the day the readout is about, and at the end
 * of the line when there is none.
 *
 * THE RUN COSTS THE PAGE NOTHING BUT THE COUNT. Her way is worked out before she
 * sets off and handed to the browser as `transform`s, and so is the line's: it
 * isn't redrawn, a window over a copy of it opens to the right (two boxes that
 * slide against each other, so the line stands still). Recharts' own line is
 * hidden under it, finished, and stopping the run is taking the copy away.
 *
 * It starts when the chart comes on screen, which on most plans is a scroll away.
 */

/** Set once she has run in this tab. */
const RAN_KEY = "uma-planner-forecast-ran"
/** Where storage is blocked: once per page. */
let ranHere = false

function hasRun(): boolean {
	try {
		return sessionStorage.getItem(RAN_KEY) !== null
	} catch {
		return ranHere
	}
}

function noteRun(): void {
	ranHere = true
	try {
		sessionStorage.setItem(RAN_KEY, "1")
	} catch {
		// Storage blocked: `ranHere` holds for this page.
	}
}

export const willRun = (): boolean => !hasRun() && canPlay()

/** With no uma to run, or a picture that is slow to come, the chart shows itself after this long. */
const READY_WITHIN_MS = 1_000

/** Her chart opens without its line: a finished one would only be taken away again. */
export function clearTheWay(svg: SVGSVGElement): void {
	if (!willRun()) return
	svg.dataset.runner = "readying"
	window.setTimeout(() => {
		if (svg.dataset.runner === "readying") delete svg.dataset.runner
	}, READY_WITHIN_MS)
}

/** Standing at the gate, before she goes. */
const GATE_MS = 150
const HOPS = 13
/** Past this share of the way her count is on her other side, or it would leave the chart. */
const TURNS_AT = 0.72
/** Closer to the chart's top than this, in pixels, the count would stand in the row above it. */
const HIGH = 44
/** The chart is this much on screen before she goes. */
const SEEN = 0.35
/** This close to the window, everything is laid out for her. */
const NEAR = "300px 0px"
/** She rides the line's end as it bends (bend.ts): the last point to set off, and the same curve. */
const RIDE = { duration: 650 * 0.79, delay: 650 * 0.21, easing: "cubic-bezier(0.3333, 1, 0.6667, 1)", fill: "backwards" } as const

const CROUCH = "scale(0.95, 0.94)"

export interface RunnerParts {
	/** Recharts' box: the chart's own SVG is in it, and hers go beside it. */
	chart: HTMLElement
	/** The point she stands on, and in it her picture and her count. */
	point: HTMLElement
	uma: HTMLElement
	count: HTMLElement
}

/** The day the readout is about, and the height it reads there. */
export interface PointedAt {
	t: number
	value: number
}

interface Run {
	laid: HTMLElement
	animations: Animation[]
	timer: number
	frame: number
}

/** The plan is worked out again for more than an edit, and often comes out the same. */
const sameLine = (one: readonly Corner[], other: readonly Corner[]) =>
	one === other || (one.length === other.length && one.every(({ t, value, top }, index) => t === other[index].t && value === other[index].value && top === other[index].top))

export function createRunner({ chart, point, uma, count }: RunnerParts) {
	const svg = chart.querySelector<SVGSVGElement>("svg.recharts-surface")!
	let shape: ForecastShape | null = null
	let pointed: PointedAt | null = null
	/** Laid out at the gate, or on her way. */
	let run: Run | null = null
	let running = false
	let due = willRun()
	let near = false
	/** How much of the chart is on screen, once the browser has said. */
	let seen: number | null = null
	let ride: { animation: Animation; from: number; to: number; frame: number } | null = null

	// One text node for good: a new one each time has the browser look at far more than the figure.
	const figure = count.appendChild(document.createTextNode(""))
	const say = (value: number) => {
		figure.nodeValue = shape!.say(value)
	}
	const placeOf = (now: ForecastShape, t: number, value: number) => `translate(${tenth(dates(now)(t))}px, ${tenth(heights(now, now.low, now.high)(value))}px)`
	/** Which side of her the count is on, and lower down where the line is high: over it are the chart's checkboxes. */
	const side = (now: ForecastShape, t: number, value: number) => {
		const way = (t - now.start) / (now.end - now.start) > TURNS_AT ? "left" : "right"
		if (point.dataset.side !== way) point.dataset.side = way
		point.toggleAttribute("data-high", heights(now, now.low, now.high)(value) < HIGH)
	}

	const stopRiding = () => {
		if (!ride) return
		cancelAnimationFrame(ride.frame)
		ride.animation.cancel()
		ride = null
	}

	/** Where she belongs with nothing playing. */
	const stand = () => {
		if (!shape) return
		const at = pointed ?? { t: shape.end, value: caratsOn(shape.line, shape.end) }
		svg.dataset.runner = pointed ? "pointing" : "end"
		point.toggleAttribute("data-pointing", Boolean(pointed))
		point.style.transform = placeOf(shape, at.t, at.value)
		side(shape, at.t, at.value)
		say(at.value)
	}

	const stopRun = () => {
		if (!run) return
		window.clearTimeout(run.timer)
		cancelAnimationFrame(run.frame)
		for (const animation of run.animations) animation.cancel()
		run.laid.remove()
		chart.removeAttribute("data-running")
		uma.style.transform = ""
		run = null
		running = false
	}

	/** She stands at today with nothing drawn; `go` sets everything off. */
	const toTheGate = (now: ForecastShape) => {
		stopRun()
		stopRiding()
		const steps = runSteps(now.line, now.start, now.end)
		const { laid, open, dots } = lay(now, steps)
		chart.insertBefore(laid, point)
		svg.dataset.runner = "running"
		// The readout's box is beside the SVG, not in it.
		chart.setAttribute("data-running", "")
		point.removeAttribute("data-pointing")
		point.style.transform = placeOf(now, now.start, steps[0].ground)
		side(now, now.start, steps[0].ground)
		say(steps[0].ground)
		uma.style.transform = CROUCH
		run = { laid, animations: [], timer: 0, frame: 0 }
		return () => go(now, steps, open, dots)
	}

	const go = (now: ForecastShape, steps: RunStep[], open: () => Animation[], dots: Waiting[]) => {
		const mine = run
		if (!mine) return
		uma.style.transform = ""
		const along = point.animate(steps.map(({ at, t, ground }) => ({ offset: at, transform: placeOf(now, t, ground) })), { duration: RUN_MS, fill: "forwards" })
		const hops = uma.animate(
			[
				{ transform: CROUCH, easing: "cubic-bezier(0.61, 1, 0.88, 1)" },
				{ transform: "translateY(-7px)", easing: "cubic-bezier(0.12, 0, 0.39, 0)" },
				{ transform: CROUCH },
			],
			{ duration: RUN_MS / HOPS, iterations: HOPS }
		)
		mine.animations = [along, hops, ...open()]
		let last = 0
		let next = 0
		const tick = (time: number) => {
			mine.frame = requestAnimationFrame(tick)
			const at = Math.min(1, Number(along.currentTime ?? 0) / RUN_MS)
			// Each dot set off as she comes to it, not all of them with her: 30 at once is one long task.
			for (; dots[next] && dots[next].at <= at; next++) pop(dots[next].circle)
			if (time - last < COUNT_MS) return
			last = time
			const step = steps[Math.min(steps.length - 1, Math.floor(at * (steps.length - 1)))]
			say(caratsOn(now.line, step.t))
			side(now, step.t, step.ground)
		}
		mine.frame = requestAnimationFrame(tick)
		along.finished.then(() => {
			if (run !== mine) return
			stopRun()
			stand()
			uma.animate({ transform: ["none", "translateY(-16px) scale(1.04)", "scale(1.04, 0.94)", "none"] }, { duration: 480, easing: "ease-out" })
		}, () => {})
	}

	/** No line has been on screen yet, so none is taken away for her. */
	const isClear = () => svg.dataset.runner === "readying"
	// Laid out as the chart comes near the window, and gone from once enough of it is in.
	// A chart that has shown its line keeps it: she runs the next time it opens or comes by.
	let ready: (() => void) | null = null
	const consider = () => {
		if (!due || !shape || running || seen === null) return
		if (seen === 0 && !run) svg.dataset.runner = "readying"
		if (near && isClear()) ready ??= toTheGate(shape)
		if (seen < SEEN || !ready || !run) return
		const set = ready
		ready = null
		running = true
		due = false
		noteRun()
		run.timer = window.setTimeout(set, GATE_MS)
	}
	const watchers = [
		new IntersectionObserver((entries) => {
			seen = entries[entries.length - 1].intersectionRatio
			consider()
		}, { threshold: [0, SEEN] }),
		// After the one above: a chart jumped to is near and on screen in one go, its line with it.
		new IntersectionObserver((entries) => {
			near = entries[entries.length - 1].isIntersecting
			consider()
		}, { rootMargin: NEAR }),
	]
	for (const watcher of watchers) watcher.observe(chart)

	/** Whatever is left of the run is over: she is the pointer from here. */
	const end = () => {
		if (!running) return
		stopRun()
		stand()
	}

	// A press on the chart, or a pointer moved by hand: a page scrolled under one
	// that lies still moves nothing.
	const moved = (event: PointerEvent) => {
		if (event.pointerType === "mouse" && Math.abs(event.movementX) + Math.abs(event.movementY) > 2) end()
	}
	chart.addEventListener("pointerdown", end)
	chart.addEventListener("pointermove", moved)
	chart.addEventListener("keydown", end)

	/** An edit moved the line's end: up or down with it, counting. */
	const follow = (was: ForecastShape, now: ForecastShape) => {
		const [t, from, to] = [now.end, ride ? riding() : caratsOn(was.line, was.end), caratsOn(now.line, now.end)]
		stopRiding()
		stand()
		if (from === to || seen === 0 || !canPlay()) return
		say(from)
		const animation = point.animate({ transform: [placeOf(was, t, from), placeOf(now, t, to)] }, RIDE)
		const mine = { animation, from, to, frame: 0 }
		ride = mine
		let last = 0
		const tick = (time: number) => {
			mine.frame = requestAnimationFrame(tick)
			if (time - last < COUNT_MS) return
			last = time
			say(riding())
		}
		mine.frame = requestAnimationFrame(tick)
		animation.finished.then(() => {
			if (ride !== mine) return
			stopRiding()
			stand()
		}, () => {})
	}
	const riding = () => between(ride!.from, ride!.to, ride!.animation.effect?.getComputedTiming().progress ?? 0)

	return {
		/** What the chart shows now, and the day its readout is about. `bends` is false while an edit lands at once. */
		show(now: ForecastShape, at: PointedAt | null, bends: boolean): void {
			const was = shape
			const edited = Boolean(was && !sameLine(was.line, now.line))
			shape = now
			pointed = at
			if (due) {
				// Still waiting to be seen: the gate is laid out again for the new plan.
				const clear = isClear() || Boolean(run)
				ready = null
				stopRun()
				stand()
				if (clear) svg.dataset.runner = "readying"
				consider()
				return
			}
			if (running) {
				// The readout waits for her, unless the plan itself changed.
				if (!edited && was && samePlot(was, now)) return
				stopRun()
			}
			if (edited && was && bends && !at && samePlot(was, now)) follow(was, now)
			else if (edited || !ride || at) {
				stopRiding()
				stand()
			}
		},
		stop(): void {
			for (const watcher of watchers) watcher.disconnect()
			chart.removeEventListener("pointerdown", end)
			chart.removeEventListener("pointermove", moved)
			chart.removeEventListener("keydown", end)
			stopRun()
			stopRiding()
			figure.remove()
			delete svg.dataset.runner
		},
	}
}

/** A dot she hasn't come to, and when she does: 0 to 1 through the run. */
interface Waiting {
	circle: SVGCircleElement
	at: number
}

function pop(circle: SVGCircleElement): void {
	circle.style.visibility = ""
	circle.animate({ transform: ["scale(0)", "scale(1.7)", "scale(1)"] }, { duration: 300, easing: "ease-out" })
}

/**
 * The finished line under a window that opens to the right, and the dots over it,
 * each waiting for her to come past.
 */
function lay(shape: ForecastShape, steps: RunStep[]) {
	const { area } = shape
	const x = dates(shape)
	const y = heights(shape, shape.low, shape.high)
	const laid = document.createElement("div")
	laid.className = "forecast-laid"
	laid.setAttribute("aria-hidden", "true")
	const opening = document.createElement("div")
	const standing = document.createElement("div")
	const right = area.x + area.width
	const size = { width: right, height: area.y + area.height + 8 }

	const under = create("svg", size)
	const line = createLine(area, shape.band)
	line.draw(shape.line.map((corner) => [tenth(x(corner.t)), tenth(y(corner.value)), tenth(y(corner.top))]), tenth(y(0)))
	under.append(...line.parts)
	standing.append(under)
	opening.append(standing)

	const over = create("svg", size)
	const dots = shape.dots.map((dot) => {
		const circle = create("circle", { r: 4.5, "stroke-width": 2, cx: tenth(x(dot.t)), cy: tenth(y(dot.value)) })
		paintDot(circle, dot)
		circle.style.visibility = "hidden"
		over.append(circle)
		return { circle, at: reaches(steps, dot.t) }
	})
	laid.append(opening, over)

	// The window's right edge is where she is. What is in it slides the other way as far.
	const shut = (step: RunStep) => tenth(right - x(step.t))
	opening.style.width = standing.style.width = `${right}px`
	opening.style.transform = `translateX(${-shut(steps[0])}px)`
	standing.style.transform = `translateX(${shut(steps[0])}px)`
	const slide = (way: 1 | -1): Keyframe[] => steps.map((step) => ({ offset: step.at, transform: `translateX(${way * shut(step)}px)` }))
	return {
		laid,
		open: () => [
			opening.animate(slide(-1), { duration: RUN_MS, fill: "forwards" }),
			standing.animate(slide(1), { duration: RUN_MS, fill: "forwards" }),
		],
		dots: dots.sort((one, other) => one.at - other.at),
	}
}

export type ForecastRunnerMotion = ReturnType<typeof createRunner>
