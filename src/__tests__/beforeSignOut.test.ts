import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"
import { BEFORE_SIGN_OUT_CAP_MS, registerBeforeSignOut, runBeforeSignOut } from "../services/beforeSignOut"

/**
 * The saves a sign-out waits for (services/beforeSignOut.ts). The rule under
 * test: they are started at once, and whatever they do, the sign-out goes on,
 * within the cap. AuthProvider's use of it is in authProvider.test.tsx, the
 * Collection grid's in rosterQueries.test.tsx.
 */

/** Unregisters for whatever a test registered, so the next starts empty. */
let registered: Array<() => void> = []
const register = (task: () => Promise<unknown>) => registered.push(registerBeforeSignOut(task))

/** True once `promise` has resolved. Read it after letting time or microtasks pass. */
function watch(promise: Promise<void>) {
	const state = { done: false }
	void promise.then(() => (state.done = true))
	return state
}

beforeEach(() => {
	vi.useFakeTimers()
})

afterEach(() => {
	for (const unregister of registered) unregister()
	registered = []
	vi.useRealTimers()
})

describe("runBeforeSignOut", () => {
	it("resolves at once with nothing registered, and leaves no timer running", async () => {
		const run = watch(runBeforeSignOut())
		await Promise.resolve()
		expect(run.done).toBe(true)
		expect(vi.getTimerCount()).toBe(0)
	})

	it("starts every task in the same tick, and waits for all of them", async () => {
		let answerFirst = () => {}
		const first = vi.fn(() => new Promise<void>((resolve) => (answerFirst = resolve)))
		const second = vi.fn(async () => undefined)
		register(first)
		register(second)
		const run = watch(runBeforeSignOut())
		// Before anything else can run: a save has to leave ahead of the logout request.
		expect(first).toHaveBeenCalledTimes(1)
		expect(second).toHaveBeenCalledTimes(1)
		await vi.advanceTimersByTimeAsync(0)
		expect(run.done).toBe(false)
		answerFirst()
		await vi.advanceTimersByTimeAsync(0)
		expect(run.done).toBe(true)
		// Answered in time, so the cap's timer is gone too.
		expect(vi.getTimerCount()).toBe(0)
	})

	it("does not wait past the cap for a task that never answers", async () => {
		register(() => new Promise(() => {}))
		const run = watch(runBeforeSignOut())
		await vi.advanceTimersByTimeAsync(BEFORE_SIGN_OUT_CAP_MS - 1)
		expect(run.done).toBe(false)
		await vi.advanceTimersByTimeAsync(1)
		expect(run.done).toBe(true)
	})

	it("carries on when a task rejects or throws", async () => {
		register(() => Promise.reject(new Error("refused")))
		register(() => {
			throw new Error("broken")
		})
		await expect(runBeforeSignOut()).resolves.toBeUndefined()
	})

	it("stops calling a task once it is unregistered", async () => {
		const task = vi.fn(async () => undefined)
		const unregister = registerBeforeSignOut(task)
		unregister()
		await runBeforeSignOut()
		expect(task).not.toHaveBeenCalled()
	})
})
