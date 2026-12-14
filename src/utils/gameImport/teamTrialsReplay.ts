/**
 * Decodes the replay inside a Team Trials match file (`race_scenario`): the
 * race as the game simulated it, gzip-compressed and written as base64.
 *
 * The layout is the one community tools document, checked against the
 * owner's own match (notes/team-trials-plan.md, "What the match file holds";
 * the Python twin used for that check is notes/team-trials/tools/match_replay.py).
 * Little-endian throughout:
 *
 *   header      int32 size, then that many bytes
 *   sizes       float32, int32 runners, int32 bytes per runner in a frame,
 *               int32 bytes per runner's result, int32 padding (skipped)
 *   frames      int32 count, int32 bytes per frame; each frame is a float32
 *               time, then per runner: float32 distance, uint16 lane,
 *               uint16 speed, uint16 HP, two int8 flags
 *   results     int32 padding (skipped), then per runner: int32 finish order,
 *               float32 time, float32, float32 START DELAY, ...
 *   events      int32 padding (skipped), int32 count; each event is an int16
 *               size, then float32 time, int8 type, int8 parameter count and
 *               that many int32 parameters
 *
 * Only what the match review reads is kept: where each runner was at each
 * frame (Good Positioning), each runner's start delay (Strong Start), and the
 * skill events (type 3: parameter 0 is the runner's index, parameter 1 the
 * skill's game id). A runner's index is her gate number minus one.
 *
 * Pure apart from the gunzip, which is the browser's own DecompressionStream.
 */

const SKILL_FIRED = 3

export interface ReplayFrame {
	time: number
	/** Metres run, by runner index. */
	distance: number[]
}

export interface DecodedReplay {
	runners: number
	frames: ReplayFrame[]
	/** Seconds late out of the gate, by runner index. */
	startDelay: number[]
	/** Every skill that fired, in order: who (runner index) and which (the skill's game id). */
	skills: Array<{ runner: number; skill: number }>
}

/** base64 to bytes. `atob` is the browser's (and Node's); a bad string throws. */
function bytesOf(base64: string): Uint8Array<ArrayBuffer> {
	const text = atob(base64)
	const bytes = new Uint8Array(text.length)
	for (let at = 0; at < text.length; at += 1) bytes[at] = text.charCodeAt(at)
	return bytes
}

async function gunzip(bytes: Uint8Array<ArrayBuffer>): Promise<ArrayBuffer> {
	const stream = new Response(bytes).body
	if (!stream) throw new Error("No stream to read.")
	return new Response(stream.pipeThrough(new DecompressionStream("gzip"))).arrayBuffer()
}

/**
 * The replay's layout, read from an already-unpacked buffer. Throws a
 * RangeError when the buffer is shorter than its own counts say (a DataView
 * read past the end), which the caller treats as "not a replay".
 */
export function parseReplay(buffer: ArrayBuffer): DecodedReplay {
	const view = new DataView(buffer)
	let at = 0
	const int = () => {
		const value = view.getInt32(at, true)
		at += 4
		return value
	}

	// Read a length, then step over that many bytes. Written out as two steps
	// on purpose: `at += int()` would add to the value `at` had BEFORE int()
	// moved it, and land four bytes short.
	const skip = () => {
		const length = int()
		at += length
	}

	skip() // the header
	at += 4 // a float the review does not use
	const runners = int()
	const perRunner = int()
	const perResult = int()
	skip() // padding

	const frameCount = int()
	const frameSize = int()
	// A corrupt count would loop for a very long time before running off the end.
	if (runners < 1 || runners > 32 || frameCount < 1 || frameCount > 100_000) throw new RangeError("Not a race replay.")
	const frames: ReplayFrame[] = []
	for (let frame = 0; frame < frameCount; frame += 1) {
		const start = at
		const distance: number[] = []
		for (let runner = 0; runner < runners; runner += 1) distance.push(view.getFloat32(start + 4 + runner * perRunner, true))
		frames.push({ time: view.getFloat32(start, true), distance })
		// A frame's own size when the file gives one, else the sum of its parts.
		at = start + (frameSize || 4 + runners * perRunner)
	}

	skip() // padding
	const startDelay: number[] = []
	// finish order (4 bytes), time (4), a float (4), then the start delay.
	for (let runner = 0; runner < runners; runner += 1) startDelay.push(view.getFloat32(at + runner * perResult + 12, true))
	at += runners * perResult

	skip() // padding
	const eventCount = int()
	const skills: DecodedReplay["skills"] = []
	for (let event = 0; event < eventCount; event += 1) {
		const size = view.getInt16(at, true)
		const start = at + 2
		const type = view.getInt8(start + 4)
		const parameters = view.getInt8(start + 5)
		if (type === SKILL_FIRED && parameters >= 2) {
			skills.push({ runner: view.getInt32(start + 6, true), skill: view.getInt32(start + 10, true) })
		}
		at = start + size
	}
	return { runners, frames, startDelay, skills }
}

/** A match file's `race_scenario` as a replay, or null when it is not one. */
export async function decodeReplay(scenario: unknown): Promise<DecodedReplay | null> {
	if (typeof scenario !== "string" || scenario === "") return null
	try {
		return parseReplay(await gunzip(bytesOf(scenario)))
	} catch {
		return null
	}
}

/**
 * When a runner crossed a mark (metres from the start), in race seconds:
 * the two frames either side of it, joined by a straight line. Infinity when
 * she never got there.
 */
export function crossingTime(replay: DecodedReplay, runner: number, mark: number): number {
	let before: ReplayFrame | null = null
	for (const frame of replay.frames) {
		const here = frame.distance[runner]
		if (here >= mark) {
			if (!before) return frame.time
			const there = before.distance[runner]
			if (here === there) return frame.time
			return before.time + ((frame.time - before.time) * (mark - there)) / (here - there)
		}
		before = frame
	}
	return Infinity
}

/**
 * The course's length in metres, from the replay alone: it runs until the
 * last runner is over the line, so the back marker's final distance is the
 * course plus a metre or so (the owner's five races: 2200.5 for 2,200 m,
 * 1700.2 for 1,700, 1201.3, 1800.1, 2600.3). Every course is a multiple of
 * 50 m, so rounding DOWN to 50 gives it.
 */
export function courseLength(replay: DecodedReplay): number {
	const last = replay.frames[replay.frames.length - 1]
	return Math.floor(Math.min(...last.distance) / 50) * 50
}
