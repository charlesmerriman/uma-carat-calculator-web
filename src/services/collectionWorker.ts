/**
 * The page's side of the Collection's worker (utils/gameImport/collectionWork.ts):
 * the umadump watch's Collection reader and the import panel each open one, ask
 * it, and close it, which frees the few megabytes it read.
 *
 * The worker starts with the first question. Where there is no Worker (the
 * tests) the same code runs on the page.
 */

import type { Work, WorkAnswer, WorkMethod, WorkQuestion } from "../utils/gameImport/collectionWork"

export interface CollectionWork extends Work {
	/** End it. A question still out fails. */
	close: () => void
}

/** What the import panel says when the worker is gone. */
export const NOT_READ = "The files couldn't be read. Try again."

function startWorker() {
	const worker = new Worker(new URL("../utils/gameImport/collection.worker.ts", import.meta.url), { type: "module" })
	const asked = new Map<number, { resolve: (value: unknown) => void; reject: (error: Error) => void }>()
	let count = 0
	let stopped = false
	worker.onmessage = ({ data }: MessageEvent<WorkAnswer>) => {
		const waiting = asked.get(data.id)
		asked.delete(data.id)
		if (data.failed === undefined) waiting?.resolve(data.value)
		else waiting?.reject(new Error(data.failed))
	}
	// Closed, its script didn't arrive, or it ran out of memory: everything asked of it fails.
	const stop = () => {
		stopped = true
		worker.terminate()
		for (const { reject } of asked.values()) reject(new Error(NOT_READ))
		asked.clear()
	}
	worker.onerror = stop
	return {
		ask: (method: WorkMethod, args: unknown[]) =>
			new Promise<unknown>((resolve, reject) => {
				if (stopped) return reject(new Error(NOT_READ))
				const id = ++count
				asked.set(id, { resolve, reject })
				worker.postMessage({ id, method, args } satisfies WorkQuestion)
			}),
		end: stop,
	}
}

async function startHere() {
	const { makeCollectionWork } = await import("../utils/gameImport/collectionWork")
	const work = makeCollectionWork() as unknown as Record<string, (...args: unknown[]) => Promise<unknown>>
	return { ask: (method: WorkMethod, args: unknown[]) => work[method](...args), end: () => {} }
}

export function openCollectionWork(): CollectionWork {
	let started: Promise<Awaited<ReturnType<typeof startHere>>> | null = null
	const ask = (method: WorkMethod) => async (...args: unknown[]) => {
		started ??= typeof Worker === "undefined" ? startHere() : Promise.resolve(startWorker())
		return (await started).ask(method, args)
	}
	return {
		know: ask("know"),
		read: ask("read"),
		knowPulls: ask("knowPulls"),
		pulls: ask("pulls"),
		packPulls: ask("packPulls"),
		compare: ask("compare"),
		sharesVeteran: ask("sharesVeteran"),
		packVeterans: ask("packVeterans"),
		packRoster: ask("packRoster"),
		close: () => void started?.then(({ end }) => end()),
	} as CollectionWork
}
