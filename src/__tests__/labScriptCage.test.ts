/**
 * The cage's two walls, pinned (notes/data-lab-plan.md, PR 10).
 *
 * jsdom has no sandbox and runs no frame script, so this file cannot show
 * the cage HOLDING: that was tried by hand in real Chrome and WebKit (the
 * plan lists what a hostile script attempted). What it can do is fail the
 * day someone loosens either wall, which is how a cage usually breaks:
 * - `allow-same-origin` on the sandbox gives the script the site's origin,
 *   and with it the sign-in token;
 * - a host or `connect-src` in the policy gives it the network.
 * It also checks the page's own timer: a script that never answers is
 * stopped and its frame is taken out of the page.
 */

import { afterEach, describe, expect, it, vi } from "vitest"
import { runInCage } from "../components/admin/panel/lab/scriptCage"

afterEach(() => {
	vi.useRealTimers()
	document.body.replaceChildren()
})

describe("the script cage's frame", () => {
	it("is sandboxed to scripts only, with a policy that allows no network", async () => {
		vi.useFakeTimers()
		const run = runInCage("log(1)", [], 50)
		const frame = document.querySelector("iframe")
		expect(frame).not.toBeNull()
		// Exactly one token. Anything more is a hole.
		expect(frame?.getAttribute("sandbox")).toBe("allow-scripts")
		expect(frame?.getAttribute("src")).toBeNull()
		const policy = /http-equiv="Content-Security-Policy" content="([^"]*)"/.exec(frame?.srcdoc ?? "")?.[1]
		expect(policy).toBe("default-src 'none'; script-src 'unsafe-inline' blob:; worker-src blob:")

		// jsdom never runs the frame, so nothing answers: the page's timer ends the run and removes the frame.
		await vi.advanceTimersByTimeAsync(60)
		const result = await run
		expect(result.timedOut).toBe(true)
		expect(document.querySelector("iframe")).toBeNull()
	})

	it("ignores a message that does not come from its own frame", async () => {
		vi.useFakeTimers()
		const run = runInCage("log(1)", [], 50)
		// Another window on the page claims the run finished with a change.
		window.dispatchEvent(new MessageEvent("message", { source: window, data: { logs: [], tables: [], adds: [], error: null, changes: [{ resource: "bannertimeline", id: 1, field: "name", value: "x" }] } }))
		await vi.advanceTimersByTimeAsync(60)
		const result = await run
		expect(result.timedOut).toBe(true)
		expect(result.changes).toEqual([])
	})
})
