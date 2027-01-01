/**
 * The Animations setting: who wins (a pick, then the device, then the default),
 * and that None really stops framer-motion, heights and fades included.
 */
import { act, render, screen, waitFor } from "@testing-library/react"
import { AnimatePresence, animate, motion } from "framer-motion"
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"
import { FIRST_LOOK_KEYS } from "../components/home/firstLook"
import html from "../../index.html?raw"
import {
	DEFAULT_MOTION, MOTION_MODES, MOTION_STORAGE_KEY, applyMotion, forgetMotionMode, motionMode, scrollBehavior, setMotionMode, useMaxMotion, useMotionMode,
	useNoMotion, useNormalMotion, type MotionMode,
} from "../services/motionStore"

let less = false
let deviceListeners: Array<() => void> = []

beforeEach(() => {
	forgetMotionMode()
	less = false
	deviceListeners = []
	localStorage.clear()
	vi.stubGlobal("matchMedia", (query: string) => ({
		get matches() { return query.includes("reduced-motion") && less },
		addEventListener: (_: string, listener: () => void) => deviceListeners.push(listener),
		removeEventListener: (_: string, listener: () => void) => { deviceListeners = deviceListeners.filter((one) => one !== listener) },
	}))
})
afterEach(() => {
	localStorage.clear()
	vi.unstubAllGlobals()
	forgetMotionMode()
	applyMotion()
	document.documentElement.removeAttribute("data-motion")
})

const Shown = () => {
	const mode = useMotionMode()
	return <p>{`${mode} ${useNoMotion()} ${useNormalMotion()} ${useMaxMotion()}`}</p>
}

const CASES: Array<{ stored: string | null; device: boolean; expected: MotionMode }> = [
	{ stored: null, device: false, expected: DEFAULT_MOTION },
	{ stored: null, device: true, expected: "none" },
	...MOTION_MODES.flatMap((mode) => [true, false].map((device) => ({ stored: mode, device, expected: mode }))),
	// The words of the three modes before these, in both directions: a pick is a pick.
	...["some", "full"].flatMap((old) => [true, false].map((device) => ({ stored: old, device, expected: "normal" as const }))),
	{ stored: "a-newer-mode", device: false, expected: DEFAULT_MOTION },
	{ stored: "a-newer-mode", device: true, expected: "none" },
]

describe("which mode is in force", () => {
	it.each(CASES)("stored $stored, device asking for less: $device, gives $expected", ({ stored, device, expected }) => {
		if (stored !== null) localStorage.setItem(MOTION_STORAGE_KEY, stored)
		less = device
		expect(motionMode()).toBe(expected)
		// A default is never saved: only a pick is a pick.
		expect(localStorage.getItem(MOTION_STORAGE_KEY)).toBe(stored)
	})

	it("tells everyone who is listening, and the page, when it is picked", () => {
		render(<Shown />)
		expect(screen.getByText(`${DEFAULT_MOTION} false true false`)).toBeInTheDocument()
		act(() => setMotionMode("max"))
		expect(screen.getByText("max false true true")).toBeInTheDocument()
		expect(document.documentElement).toHaveAttribute("data-motion", "max")
		act(() => setMotionMode("none"))
		expect(screen.getByText("none true false false")).toBeInTheDocument()
		expect(localStorage.getItem(MOTION_STORAGE_KEY)).toBe("none")
	})

	it("follows the device while nobody has picked, and not after", () => {
		render(<Shown />)
		less = true
		act(() => deviceListeners.forEach((listener) => listener()))
		expect(screen.getByText("none true false false")).toBeInTheDocument()
		act(() => setMotionMode("max"))
		act(() => deviceListeners.forEach((listener) => listener()))
		expect(screen.getByText("max false true true")).toBeInTheDocument()
	})

	it("lasts the page's life when storage is blocked", () => {
		vi.spyOn(Storage.prototype, "setItem").mockImplementation(() => { throw new Error("blocked") })
		setMotionMode("max")
		expect(motionMode()).toBe("max")
		vi.restoreAllMocks()
	})
})

describe("index.html's script", () => {
	const script = [...html.matchAll(/<script>([\s\S]*?)<\/script>/g)].map(([, body]) => body).find((body) => body.includes("data-motion")) ?? ""

	/** The script on its own, with only what it reads. */
	function run(stored: string | null, device: boolean, blocked = false, played: string[] = [], pathname = "/") {
		const attributes: Record<string, string> = {}
		new Function("localStorage", "document", "window", "sessionStorage", "location", script)(
			{ getItem: (key: string) => {
				if (blocked) throw new Error("blocked")
				return key === MOTION_STORAGE_KEY ? stored : null
			} },
			{ documentElement: { setAttribute: (name: string, value: string) => { attributes[name] = value } } },
			{ matchMedia: (query: string) => ({ matches: query === "(prefers-reduced-motion: reduce)" && device }) },
			{ getItem: (key: string) => {
				if (blocked) throw new Error("blocked")
				return played.includes(key) ? "1" : null
			} },
			{ pathname }
		)
		return attributes
	}
	const runScript = (stored: string | null, device: boolean, blocked = false) => run(stored, device, blocked)["data-motion"]

	it.each(CASES)("agrees with the store: stored $stored, device $device", ({ stored, device, expected }) => {
		expect(runScript(stored, device)).toBe(expected)
	})

	it("names what the home page hasn't played this session, by the keys firstLook.ts writes", () => {
		expect(run("max", false)["data-unplayed"]).toBe("steps carat")
		expect(run("max", false, false, [], "/faq")["data-unplayed"]).toBe("steps carat-waits")
		expect(run("normal", false)["data-unplayed"]).toBe("steps")
		expect(run("none", false)["data-unplayed"]).toBeUndefined()
		expect(run("max", false, true)["data-unplayed"]).toBeUndefined()
		expect(run("max", false, false, [FIRST_LOOK_KEYS.steps])["data-unplayed"]).toBe("carat")
		expect(run("max", false, false, Object.values(FIRST_LOOK_KEYS))["data-unplayed"]).toBeUndefined()
	})

	it("still answers with storage blocked, and runs before the page's title", () => {
		expect(runScript("max", false, true)).toBe(DEFAULT_MOTION)
		expect(runScript("max", true, true)).toBe("none")
		expect(html.indexOf("data-motion")).toBeLessThan(html.indexOf("<title>"))
	})
})

describe("None", () => {
	const Folding = ({ open }: { open: boolean }) => (
		<AnimatePresence>
			{open && (
				<motion.div
					data-testid="fold"
					initial={{ height: 0, opacity: 0, x: 40 }}
					animate={{ height: 200, opacity: 1, x: 0 }}
					exit={{ height: 0, opacity: 0 }}
					transition={{ duration: 60, delay: 60 }}
				/>
			)}
		</AnimatePresence>
	)

	it("finishes framer-motion's heights, fades, delays and exits at once", async () => {
		setMotionMode("none")
		const { rerender } = render(<Folding open />)
		await waitFor(() => expect(screen.getByTestId("fold")).toHaveStyle({ height: "200px", opacity: "1" }))
		rerender(<Folding open={false} />)
		await waitFor(() => expect(screen.queryByTestId("fold")).not.toBeInTheDocument())
	})

	it("finishes a scripted animate() at once too", async () => {
		setMotionMode("none")
		const seen: number[] = []
		animate(0, 100, { duration: 60, onUpdate: (value) => seen.push(value) })
		await waitFor(() => expect(seen).toEqual([100]))
	})

	it("leaves them running under Normal", async () => {
		setMotionMode("normal")
		render(<Folding open />)
		await new Promise((resolve) => setTimeout(resolve, 60))
		expect(screen.getByTestId("fold")).toHaveStyle({ opacity: "0" })
	})

	it("scrolls at once", () => {
		setMotionMode("none")
		expect(scrollBehavior()).toBe("auto")
		setMotionMode("normal")
		expect(scrollBehavior()).toBe("smooth")
	})
})
