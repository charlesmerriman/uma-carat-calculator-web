/**
 * Saves that have to leave before a sign-out takes the token away.
 *
 * WHY. Some saves wait a moment before they are sent (the Collection grids
 * gather taps for a second or more, services/rosterSaveQueue.ts). Sign-out
 * deletes the token on the server and then on this device, so a save still
 * waiting would go out with no token, be refused, and the change would be
 * lost without a word. AuthProvider's `signOut` runs these first, while the
 * token is still good.
 *
 * A small registry, like services/catalogueRefresh.ts: whoever holds unsent
 * work registers a function that sends it, and AuthProvider needs to know
 * nothing about what they are.
 *
 * SIGN-OUT ALWAYS GOES AHEAD. A task that fails, or never answers (the server
 * is down, the device is offline), must not strand someone signed in on a
 * shared machine. So `runBeforeSignOut` never rejects, and never waits longer
 * than BEFORE_SIGN_OUT_CAP_MS.
 */

/** Sends whatever is waiting; resolves when it has been answered. May reject. */
type Task = () => Promise<unknown>

/** The longest a sign-out waits for these. */
export const BEFORE_SIGN_OUT_CAP_MS = 2000

const tasks = new Set<Task>()

/** Returns the unregister, for a caller that goes away before the page does. */
export function registerBeforeSignOut(task: Task): () => void {
	tasks.add(task)
	return () => {
		tasks.delete(task)
	}
}

/**
 * Start every registered task now, and resolve when all have finished or the
 * cap has passed, whichever is first. With nothing registered, or nothing
 * waiting, that is at once: no request, no timer left running.
 */
export function runBeforeSignOut(): Promise<void> {
	if (tasks.size === 0) return Promise.resolve()
	// Each task is called in this same tick, so its request leaves before the
	// logout request can. `async` turns a task that throws into a rejection,
	// and allSettled counts a rejection as finished.
	const started = [...tasks].map(async (task) => {
		await task()
	})
	return new Promise((resolve) => {
		const cap = setTimeout(resolve, BEFORE_SIGN_OUT_CAP_MS)
		void Promise.allSettled(started).then(() => {
			clearTimeout(cap)
			resolve()
		})
	})
}
