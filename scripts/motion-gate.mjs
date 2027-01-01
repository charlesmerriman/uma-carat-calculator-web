#!/usr/bin/env node
/**
 * THE SPEED GATE: does an animation cost anything a player can feel?
 *
 * Opens a page twice, with Animations on two different modes, does the same
 * thing to it over and over, and compares. An animation built on src/motion/
 * doesn't merge until this passes (docs/ui-conventions.md, "Animation").
 *
 *   VITE_API_URL=https://umacaratcalculator.com/api npm run build:client
 *   npx vite preview --port 5241 --strictPort &
 *   node scripts/motion-gate.mjs --base http://localhost:5241
 *
 * A built page, never `npm run dev`: the dev server runs every effect twice and
 * React several times slower.
 *
 *   --base    the site to open (required)
 *   --api     the API the plan is built from (https://umacaratcalculator.com/api)
 *   --modes   two of none, normal, max (normal,max). The first is the yardstick.
 *             The same mode twice shows how much the machine itself wobbles.
 *   --bases   two sites in place of two modes, to compare two builds
 *   --action  a file in motion-gate/, or a path to one of your own (planner)
 *   --how     handed to the action
 *   --runs    presses per mode and speed (20)
 *   --slow    how many times slower the second pass is (6)
 *   --settle  how long to leave the page alone after each press, in ms (1200)
 *   --size    the window (1440x900; phone sizes get touch)
 *
 * WHAT IT MEASURES, per press
 *   painted   from the input to the moment the frame with its answer is ready to
 *             show, read from the browser's own trace. Not from the page: a message
 *             sent to mark it lands after the NEXT frame when that one is already
 *             due, and so counts work that comes after the answer
 *   next      the browser's own figure for the same (Event Timing), in steps of 8 ms
 *   on time   the share of the frames due while it plays that were drawn. Counted
 *             where the browser draws, not in the page: a transform keeps moving
 *             while the page is busy, and that is the point of using one
 *   moving    how many animations it is, and for how long
 *   longest   the longest task after the answer: over 50 ms and the next press waits
 *
 * An action is { path, watch, lasts?, storage?, ready(page), act(page, turn, options) }.
 * `lasts` (ms) counts frames for that long only, for a page whose own animations
 * go on after the one being measured.
 * planner.mjs is one to copy.
 */
import { pathToFileURL } from "node:url"
import { resolve } from "node:path"
import { openChrome } from "./motion-gate/chrome.mjs"

const options = Object.fromEntries(
	process.argv.slice(2).join(" ").split("--").filter(Boolean).map((option) => option.trim().split(/\s+/))
)
const {
	base, bases, api = "https://umacaratcalculator.com/api", modes = "normal,max", action: name = "planner", how,
	runs = "20", slow = "6", settle = "1200", size = "1440x900",
} = options
if (!base && !bases) {
	console.error("Say which site to open: --base http://localhost:5241")
	process.exit(2)
}
const [width, height] = size.split("x").map(Number)
const { default: action } = await import(
	name.endsWith(".mjs") ? pathToFileURL(resolve(name)).href : new URL(`./motion-gate/${name}.mjs`, import.meta.url).href
)
const sides = modes.split(",").map((mode, index) => {
	const site = bases ? bases.split(",")[index] : base
	return { label: bases ? `${mode} on ${site}` : mode, mode, site, samples: { 1: [], [slow]: [] } }
})
/** Presses in a row on one side before the other's turn, so a busy moment on the machine hits both. */
const BLOCK = 5
/** The most the second side's median may be over the first's: what two runs of one mode differ by. */
const NOISE_MS = { 1: 4, [slow]: 16 }
const ON_TIME = { 1: 0.95, [slow]: 0.85 }
const LONG_TASK_MS = 50

const median = (values) => {
	const sorted = [...values].sort((one, other) => one - other)
	const middle = sorted.length / 2
	return sorted.length % 2 ? sorted[Math.floor(middle)] : (sorted[middle - 1] + sorted[middle]) / 2
}

/**
 * In the page: mark the input and the frame that answers it, and keep a list of
 * what plays and every long task. Animations may start some frames in, so it
 * looks again every so often until the page is left alone.
 */
const RECORDER = (watch) => `(() => {
	const gate = (window.__gate = {
		reset(turn) {
			clearInterval(gate.looking)
			Object.assign(gate, { turn, input: 0, answered: 0, next: 0, seen: new Set(), ends: 0, tasks: [] })
		},
		/** The input to count from. An action whose press isn't what counts calls it itself. */
		begin(at) {
			if (gate.input) return
			gate.input = at
			performance.mark("gate-input-" + gate.turn, { startTime: at })
		},
	})
	gate.reset("none")
	for (const type of ["keydown", "pointerdown"]) addEventListener(type, (event) => gate.begin(event.timeStamp), true)
	const look = () => {
		for (const animation of document.getAnimations()) {
			const { endTime, localTime } = animation.effect.getComputedTiming()
			if (!Number.isFinite(endTime)) continue
			gate.seen.add(animation)
			gate.ends = Math.max(gate.ends, performance.now() + endTime - (localTime ?? 0))
		}
	}
	new MutationObserver((changes) => {
		if (!gate.input || gate.answered || !changes.some(({ target }) => (target.nodeType === 1 ? target : target.parentElement)?.closest(${JSON.stringify(watch)}))) return
		gate.answered = -1
		requestAnimationFrame(() => {
			performance.mark("gate-answer-" + gate.turn)
			gate.answered = performance.now()
			gate.looking = setInterval(look, 60)
		})
	}).observe(document.body, { subtree: true, childList: true, characterData: true, attributes: true, attributeFilter: ["value", "class"] })
	new PerformanceObserver((list) => {
		for (const entry of list.getEntries()) if (entry.startTime === gate.input) gate.next = Math.max(gate.next, entry.duration)
	}).observe({ type: "event", durationThreshold: 16 })
	new PerformanceObserver((list) => {
		for (const entry of list.getEntries()) if (gate.input) gate.tasks.push([entry.startTime, entry.duration])
	}).observe({ type: "longtask" })
	gate.read = () => ({
		next: gate.next,
		moving: gate.seen.size,
		plays: Math.max(0, gate.ends - gate.answered),
		longest: Math.max(0, ...gate.tasks.filter(([start]) => start >= gate.answered).map(([, length]) => length)),
	})
})()`

const FRAME_MS = 1000 / 60

/** What the browser's trace says of one press: when its answer was ready to show, and how evenly the rest was drawn. */
function fromTrace(events, { turn, plays }) {
	const mark = (name) => events.find((event) => event.name === `gate-${name}-${turn}`).ts
	const answer = mark("answer")
	// The page's frame has a number, and the browser says when it has that one ready.
	const { frameId } = events.findLast(({ name: event, ts }) => event === "BeginMainThreadFrame" && ts <= answer).args.data
	const ready = events.find(({ name: event, args }) => event === "ActivateLayerTree" && args.frameId >= frameId).ts
	const over = answer + plays * 1000
	const drawn = events.filter(({ name: event, ts }) => event === "DrawFrame" && ts > ready && ts <= over).length
	const due = Math.floor((over - ready) / 1000 / FRAME_MS)
	return { painted: (ready - mark("input")) / 1000, onTime: due < 2 ? null : Math.min(1, drawn / due) }
}

async function block(side, rate, count) {
	const page = await openChrome({ width, height, mobile: width < 500, finger: action.finger, dpr: width < 500 ? 2 : 1, api })
	try {
		const storage = { "uma-planner-motion": side.mode, "uma-planner-theme": "tracen", ...(await action.storage?.({ api, how })) }
		await page.send("Page.addScriptToEvaluateOnNewDocument", {
			source: `try { ${Object.entries(storage).map(([key, value]) => `localStorage.setItem(${JSON.stringify(key)}, ${JSON.stringify(value)})`).join(";")} } catch {}`,
		})
		await page.goto(side.site + action.path)
		await action.ready(page)
		await page.run(RECORDER(action.watch))
		await page.slow(rate)
		// Two for nothing: the first press compiles what every other one reuses.
		const samples = []
		const { events } = await page.trace(async () => {
			for (let turn = -2; turn < count; turn++) {
				await page.run(`__gate.reset("${turn}")`)
				await action.act(page, turn + 2, { how })
				await page.until("__gate.answered > 0", "the press's answer", 10_000)
				await page.wait(Number(settle))
				if (turn >= 0) samples.push({ turn, ...(await page.run("__gate.read()")) })
			}
		})
		events.sort((one, other) => one.ts - other.ts)
		side.samples[rate].push(...samples.map((sample) => ({ ...sample, ...fromTrace(events, { ...sample, plays: Math.min(sample.plays, action.lasts ?? Infinity) }) })))
	} finally {
		await page.close()
	}
}

for (const rate of [1, Number(slow)]) {
	for (let done = 0; done < Number(runs); done += BLOCK) {
		// Each side first in turn.
		const order = (done / BLOCK) % 2 ? [...sides].reverse() : sides
		for (const side of order) await block(side, rate, Math.min(BLOCK, Number(runs) - done))
	}
}

const verdicts = []
for (const rate of [1, Number(slow)]) {
	console.log(`\n${rate === 1 ? "Normal speed" : `${rate} times slower`}, medians of ${runs}`)
	const rows = sides.map(({ label, samples }) => {
		const of = (key) => samples[rate].map((sample) => sample[key])
		const played = of("onTime").filter((share) => share !== null)
		return {
			label, painted: median(of("painted")), next: median(of("next")), moving: median(of("moving")), plays: median(of("plays")),
			onTime: played.length ? median(played) : null, worst: played.length ? Math.min(...played) : null,
			longest: median(of("longest")),
		}
	})
	const share = (value) => (value === null ? "nothing plays" : `${(value * 100).toFixed(1)}%`)
	console.table(Object.fromEntries(rows.map(({ label, ...row }, index) => [`${index + 1} ${label}`, {
		"painted (ms)": row.painted.toFixed(1), "next (ms)": row.next, moving: row.moving, "for (ms)": Math.round(row.plays),
		"on time": share(row.onTime), "worst press": share(row.worst), "longest task after (ms)": Math.round(row.longest),
	}])))
	const [first, second] = rows
	const over = second.painted - first.painted
	verdicts.push([`${rate}x: the answer is painted ${over.toFixed(1)} ms ${over < 0 ? "sooner" : "later"} (${NOISE_MS[rate]} allowed)`, over <= NOISE_MS[rate]])
	if (second.onTime !== null) verdicts.push([`${rate}x: ${share(second.onTime)} of frames on time (${ON_TIME[rate] * 100}% needed)`, second.onTime >= ON_TIME[rate]])
	const allowed = Math.max(LONG_TASK_MS, first.longest + NOISE_MS[rate])
	verdicts.push([`${rate}x: longest task after it ${Math.round(second.longest)} ms (${Math.round(allowed)} allowed: ${LONG_TASK_MS}, or what ${first.label} has)`, second.longest <= allowed])
}
console.log()
for (const [what, passed] of verdicts) console.log(passed ? "pass" : "FAIL", what)
process.exit(verdicts.every(([, passed]) => passed) ? 0 : 1)
