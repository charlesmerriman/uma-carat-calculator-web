// A headless Chrome of its own for the speed gate, over the DevTools protocol.
// Nothing it opens can write anywhere: only GET and OPTIONS leave the browser,
// the ad and analytics scripts are never fetched, and no page view is counted.
// What the API answers is kept for the next page, so every page of a run draws
// from the same data and the API is asked once.
import { spawn } from "node:child_process"
import { mkdtempSync, rmSync } from "node:fs"
import { tmpdir } from "node:os"
import { join } from "node:path"

const BLOCKED = /adthrive|raptive|googletagmanager|google-analytics|doubleclick|googlesyndication|\/visit\?/
const answers = new Map()
/** An API's answer, asked for once in a run: { status, type, body in base64 }. */
export const answerOf = (url) => {
	if (!answers.has(url)) {
		// Once more if it fails: a first request after a quiet while sometimes does.
		answers.set(url, fetch(url).catch(() => fetch(url)).then(async (response) => ({
			status: response.status,
			type: response.headers.get("content-type") ?? "",
			body: Buffer.from(await response.arrayBuffer()).toString("base64"),
		})))
	}
	return answers.get(url)
}
/**
 * For a page that needs an account: `standIn.answer(request)` gives the JSON to
 * answer with, or undefined to leave the request be. A write answered here
 * goes no further.
 */
export const standIn = { answer: null }
const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms))

export async function openChrome({ width = 1440, height = 900, mobile = false, finger = false, dpr = 1, api } = {}) {
	const profile = mkdtempSync(join(tmpdir(), "motion-gate-"))
	// --disable-web-security: a build on another port may read a deployed API.
	// The --blink-settings say a mouse is there, or no hover style applies; with `finger`, only a finger.
	// --min-semi-space-size: room enough that the browser doesn't stop to clear up its memory in the middle of a press.
	// It did on some presses and not on others, 20 to 100 ms on a slow device, whatever was being compared.
	const chrome = spawn("google-chrome", [
		"--headless=new", "--no-sandbox", "--disable-gpu", "--disable-dev-shm-usage", "--disable-extensions", "--hide-scrollbars", "--disable-web-security",
		finger
			? "--blink-settings=primaryHoverType=1,availableHoverTypes=1,primaryPointerType=2,availablePointerTypes=2"
			: "--blink-settings=primaryHoverType=2,availableHoverTypes=2,primaryPointerType=4,availablePointerTypes=4",
		"--js-flags=--min-semi-space-size=32", "--remote-debugging-port=0", `--user-data-dir=${profile}`, "about:blank",
	], { stdio: ["ignore", "ignore", "pipe"], detached: true })
	// It runs apart from this script, so it has to be told when the script is stopped halfway.
	const stop = () => {
		try {
			process.kill(-chrome.pid)
		} catch {
			// Gone already.
		}
	}
	const cutOff = () => { stop(); process.exit(130) }
	for (const signal of ["SIGINT", "SIGTERM", "SIGHUP"]) process.once(signal, cutOff)
	process.once("exit", stop)
	const port = await new Promise((resolve, reject) => {
		let log = ""
		chrome.stderr.on("data", (chunk) => {
			log += chunk
			const found = /DevTools listening on ws:\/\/[^:]+:(\d+)/.exec(log)
			if (found) resolve(found[1])
		})
		chrome.on("exit", () => reject(new Error(`Chrome didn't start: ${log}`)))
	})
	const targets = await (await fetch(`http://127.0.0.1:${port}/json`)).json()
	const socket = new WebSocket(targets.find((target) => target.type === "page").webSocketDebuggerUrl)
	await new Promise((resolve) => { socket.onopen = resolve })

	let id = 0
	let traced = []
	let traceOver = null
	const waiting = new Map()
	const send = (method, params = {}) => new Promise((resolve, reject) => {
		waiting.set(++id, { resolve, reject, method })
		socket.send(JSON.stringify({ id, method, params }))
	})
	socket.onmessage = ({ data }) => {
		const message = JSON.parse(data)
		if (message.id) {
			const { resolve, reject, method } = waiting.get(message.id)
			waiting.delete(message.id)
			if (message.error) reject(new Error(`${method}: ${message.error.message}`))
			else resolve(message.result)
			return
		}
		if (message.method === "Tracing.dataCollected") traced.push(...message.params.value)
		if (message.method === "Tracing.tracingComplete") traceOver?.()
		if (message.method !== "Fetch.requestPaused") return
		const { requestId, request } = message.params
		const made = standIn.answer?.(request)
		if (made !== undefined) {
			send("Fetch.fulfillRequest", {
				requestId, responseCode: 200, body: Buffer.from(JSON.stringify(made)).toString("base64"),
				responseHeaders: [{ name: "Content-Type", value: "application/json" }, { name: "Access-Control-Allow-Origin", value: "*" }],
			}).catch(() => {})
			return
		}
		if (api && request.method === "GET" && !BLOCKED.test(request.url) && request.url.startsWith(`${api}/`)) {
			answerOf(request.url).then(({ status, type, body }) => send("Fetch.fulfillRequest", {
				requestId, responseCode: status, body,
				responseHeaders: [{ name: "Content-Type", value: type }, { name: "Access-Control-Allow-Origin", value: "*" }],
			}), () => send("Fetch.failRequest", { requestId, errorReason: "Failed" })).catch(() => {})
			return
		}
		const allowed = ["GET", "OPTIONS"].includes(request.method) && !BLOCKED.test(request.url)
		send(allowed ? "Fetch.continueRequest" : "Fetch.failRequest", allowed ? { requestId } : { requestId, errorReason: "BlockedByClient" }).catch(() => {})
	}
	await send("Page.enable")
	await send("Fetch.enable", { patterns: [{ urlPattern: "http*" }] })
	// Without it the page never has focus, and focusing a field tells React nothing.
	await send("Emulation.setFocusEmulationEnabled", { enabled: true })
	await send("Emulation.setDeviceMetricsOverride", { width, height, deviceScaleFactor: dpr, mobile })

	const run = async (expression) => {
		const { result, exceptionDetails } = await send("Runtime.evaluate", { expression, returnByValue: true, awaitPromise: true })
		if (exceptionDetails) throw new Error(exceptionDetails.exception?.description ?? exceptionDetails.text)
		return result.value
	}
	return {
		send,
		run,
		wait,
		goto: (url) => send("Page.navigate", { url }),
		/** Wait until an expression is true in the page. */
		async until(expression, what = expression, ms = 60_000) {
			const end = Date.now() + ms
			while (Date.now() < end) {
				if (await run(`Boolean(${expression})`).catch(() => false)) return
				await wait(200)
			}
			throw new Error(`Never happened: ${what}`)
		},
		/** One real key press. `text` for a key that types something. */
		async key(key, { code = key, keyCode = 0, text, modifiers = 0 } = {}) {
			await send("Input.dispatchKeyEvent", { type: text ? "keyDown" : "rawKeyDown", key, code, text, modifiers, windowsVirtualKeyCode: keyCode })
			await send("Input.dispatchKeyEvent", { type: "keyUp", key, code, modifiers, windowsVirtualKeyCode: keyCode })
		},
		/** A real press at the middle of the first match that is drawn. */
		async press(css) {
			const spot = await run(`(() => {
				const element = [...document.querySelectorAll(${JSON.stringify(css)})].find((one) => one.getClientRects().length > 0)
				if (!element) return null
				const box = element.getBoundingClientRect()
				const spot = { x: box.x + box.width / 2, y: box.y + box.height / 2 }
				return { ...spot, isInWindow: spot.x >= 0 && spot.x < innerWidth && spot.y >= 0 && spot.y < innerHeight }
			})()`)
			if (!spot) throw new Error(`Nothing to press: ${css}`)
			// The browser takes such a press without a word, and nothing ever answers it.
			if (!spot.isInWindow) throw new Error(`Outside the window: ${css}`)
			const { x, y } = spot
			const at = { x, y, button: "left", clickCount: 1 }
			await send("Input.dispatchMouseEvent", { type: "mouseMoved", x, y })
			await send("Input.dispatchMouseEvent", { type: "mousePressed", ...at })
			await send("Input.dispatchMouseEvent", { type: "mouseReleased", ...at })
		},
		/** Everything the browser drew, and the page's own marks, while `during` ran. */
		async trace(during) {
			traced = []
			await send("Tracing.start", { traceConfig: { includedCategories: ["devtools.timeline.frame", "disabled-by-default-devtools.timeline.frame", "blink.user_timing"] } })
			await during()
			const over = new Promise((resolve) => { traceOver = resolve })
			await send("Tracing.end")
			await over
			return { events: traced }
		},
		slow: (rate) => send("Emulation.setCPUThrottlingRate", { rate }),
		async shot() {
			const { data } = await send("Page.captureScreenshot", { format: "png" })
			return Buffer.from(data, "base64")
		},
		async close() {
			socket.close()
			const gone = new Promise((resolve) => { chrome.on("exit", resolve) })
			for (const signal of ["SIGINT", "SIGTERM", "SIGHUP"]) process.off(signal, cutOff)
			process.off("exit", stop)
			stop()
			await gone
			await wait(300)
			rmSync(profile, { recursive: true, force: true })
		},
	}
}
