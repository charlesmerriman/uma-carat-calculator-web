/** collectionWork.ts in a Web Worker: one question in, one answer out, in the order asked. */

import { makeCollectionWork, type WorkAnswer, type WorkQuestion } from "./collectionWork"

const work = makeCollectionWork() as unknown as Record<string, (...args: unknown[]) => Promise<unknown>>
let last = Promise.resolve()

self.onmessage = ({ data }: MessageEvent<WorkQuestion>) => {
	last = last.then(async () => {
		const answer: WorkAnswer = { id: data.id }
		try {
			answer.value = await work[data.method](...data.args)
		} catch (error) {
			answer.failed = String(error)
		}
		self.postMessage(answer)
	})
}
