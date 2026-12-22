import { toast } from "sonner"
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"
import { clearAuthToken, setAuthToken } from "../services/authToken"
import { HttpError } from "../services/queryClient"
import type { DirectoryHandle } from "../services/replayFolder"
import { HIDDEN_POLL_MS, POLL_MS, makePoll, type AccountGate } from "../services/umadumpWatch/pollFolder"
import { RETRY_MS, type HeldBack, type Look, type UmadumpReader, type WatchMemory } from "../services/umadumpWatch/reader"

/**
 * services/umadumpWatch/pollFolder.ts: the rules every reader gets, with a
 * reader and a folder made up here. The last two describes hold the contract
 * against what CM Runs and the Collection will bring (reader.ts's table).
 */

vi.mock("sonner", () => ({ toast: Object.assign(vi.fn(), { success: vi.fn(), error: vi.fn() }) }))

interface FakeFile { name: string; text: string; at: number }

/** A folder of `files`, counting how often each file's text is read. */
function folderOf(files: FakeFile[]) {
	const opened: string[] = []
	const permission = { state: "granted" as PermissionState }
	const folder: DirectoryHandle = {
		kind: "directory",
		name: "umadump",
		getDirectoryHandle: () => Promise.reject(new DOMException("none", "NotFoundError")),
		getFileHandle: () => Promise.reject(new DOMException("none", "NotFoundError")),
		queryPermission: async () => permission.state,
		values: async function* () {
			for (const file of files) {
				yield {
					kind: "file" as const,
					name: file.name,
					getFile: async () =>
						({
							name: file.name,
							lastModified: file.at,
							size: file.text.length,
							text: async () => {
								opened.push(file.name)
								return file.text
							},
						}) as unknown as File,
				}
			}
		},
	}
	return { folder, opened, permission }
}

const file = (name: string, text = `"${name}"`, at = 1): FakeFile => ({ name, text, at })

function makeReader(over: Partial<UmadumpReader<string>> = {}) {
	const take = vi.fn(async (_items: string[], _look: Look): Promise<void | HeldBack> => undefined)
	const reader: UmadumpReader<string> = {
		folderOf: async (picked) => picked,
		wants: (names, settled) => names.filter((name) => !settled.has(name)),
		read: async (json) => (json === "not theirs" ? null : String(json)),
		take,
		unsaved: "It wasn't saved.",
		...over,
	}
	return { reader: reader as UmadumpReader, take }
}

let stop: (() => void) | null = null
let memory: WatchMemory = new Map()
const report = vi.fn()
const onGrantLost = vi.fn()
const onUnauthorized = vi.fn()

/** Start watching, and let the first look finish. */
async function watch(folder: DirectoryHandle, reader: UmadumpReader, gate?: AccountGate) {
	const poll = makePoll({ folder, memory, gate, report, onGrantLost, onUnauthorized })
	poll.setReader("teamTrials", reader)
	stop = poll.start()
	await vi.advanceTimersByTimeAsync(0)
	return poll
}
const nextLook = () => vi.advanceTimersByTimeAsync(POLL_MS)

beforeEach(() => {
	vi.useFakeTimers()
	memory = new Map()
	setAuthToken("mine")
})
afterEach(() => {
	stop?.()
	stop = null
	clearAuthToken()
	vi.useRealTimers()
	vi.clearAllMocks()
	delete (document as unknown as Record<string, unknown>).hidden
})

describe("while the files are another game account's", () => {
	/** A gate worked by hand. */
	const makeGate = (open: boolean) => {
		const state = { open }
		const gate = { look: vi.fn(async () => state.open), open: () => state.open, account: () => 1, refused: vi.fn(async () => { state.open = false }) }
		return { state, gate }
	}

	it("no reader looks, and what landed meanwhile is taken once they are back", async () => {
		const { folder, opened } = folderOf([file("a.json")])
		const { reader, take } = makeReader()
		const { state, gate } = makeGate(false)
		await watch(folder, reader, gate)
		await nextLook()
		expect(opened).toEqual([])
		state.open = true
		await nextLook()
		expect(take).toHaveBeenCalledExactlyOnceWith(["a.json"], expect.objectContaining({ account: 1 }))
	})

	it("drops what was read when they change hands before the save", async () => {
		const { folder } = folderOf([file("a.json")])
		const { state, gate } = makeGate(true)
		const { reader, take } = makeReader({ read: async (json) => { state.open = false; return String(json) } })
		await watch(folder, reader, gate)
		expect(take).not.toHaveBeenCalled()
	})

	it("a save refused as another account's closes it, settles nothing and says nothing", async () => {
		const { folder } = folderOf([file("a.json")])
		const { reader, take } = makeReader()
		const { state, gate } = makeGate(true)
		take.mockRejectedValueOnce(new HttpError(409, "no", "different_account"))
		await watch(folder, reader, gate)
		expect(gate.refused).toHaveBeenCalledTimes(1)
		await nextLook()
		expect(take).toHaveBeenCalledTimes(1)
		expect(toast.error).not.toHaveBeenCalled()
		state.open = true
		await nextLook()
		expect(take).toHaveBeenCalledTimes(2)
	})
})

describe("the watch's rules", () => {
	it("opens each file once, and marks what was there on the first look", async () => {
		const files = [file("a.json"), file("b.json")]
		const { folder, opened } = folderOf(files)
		const { reader, take } = makeReader()
		await watch(folder, reader)
		expect(take.mock.calls).toEqual([[["a.json", "b.json"], expect.objectContaining({ first: true })]])
		files.push(file("c.json"))
		await nextLook()
		await nextLook()
		expect(take.mock.calls.slice(1)).toEqual([[["c.json"], expect.objectContaining({ first: false })]])
		expect(opened).toEqual(["a.json", "b.json", "c.json"])
	})

	it("tries a half-written file again, and leaves the whole ones alone", async () => {
		const files = [file("a.json"), file("b.json", '{"race')]
		const { folder, opened } = folderOf(files)
		const { reader, take } = makeReader()
		await watch(folder, reader)
		expect(take).toHaveBeenLastCalledWith(["a.json"], expect.objectContaining({ first: true }))
		// Not a byte more yet: it isn't opened again.
		await nextLook()
		expect(opened).toEqual(["a.json", "b.json"])
		files[1] = file("b.json", '"b.json"', 2)
		await nextLook()
		expect(take).toHaveBeenLastCalledWith(["b.json"], expect.objectContaining({ first: false }))
		expect(take).toHaveBeenCalledTimes(2)
	})

	it("doesn't open a file that isn't the player's again, until what tells it changes", async () => {
		const { folder, opened } = folderOf([file("theirs.json", '"not theirs"')])
		const { reader, take } = makeReader({ basis: "no veterans" })
		const poll = await watch(folder, reader)
		await nextLook()
		expect(opened).toHaveLength(1)
		// The player imported their veterans: now it is read, and it is theirs.
		poll.setReader("teamTrials", { ...reader, basis: "veterans", read: async () => "theirs after all" })
		await nextLook()
		expect(take).toHaveBeenCalledWith(["theirs after all"], expect.objectContaining({ first: false }))
	})

	it("settles a file the reader trips over, without dropping the folder", async () => {
		const { folder, opened } = folderOf([file("odd.json")])
		const { reader } = makeReader({ read: () => Promise.reject(new TypeError("no such field")) })
		await watch(folder, reader)
		await nextLook()
		expect(opened).toHaveLength(1)
		expect(onGrantLost).not.toHaveBeenCalled()
	})

	it("settles what the API refuses, says so once, and takes the next file", async () => {
		const files = [file("bad.json")]
		const { folder } = folderOf(files)
		const { reader, take } = makeReader()
		take.mockRejectedValueOnce(new HttpError(400, "That match file can't be saved."))
		await watch(folder, reader)
		expect(toast.error).toHaveBeenCalledWith("That match file can't be saved.")
		files.push(file("good.json"))
		await nextLook()
		expect(take).toHaveBeenLastCalledWith(["good.json"], expect.objectContaining({ first: false }))
		expect(toast.error).toHaveBeenCalledTimes(1)
	})

	it.each([["a 5xx", new HttpError(500, "Server error")], ["offline", new TypeError("Failed to fetch")], ["a rate limit", new HttpError(429, "Slow down.")]])(
		"tries again after a pause that doubles, with one notice (%s)",
		async (_name, error) => {
			const { folder } = folderOf([file("a.json")])
			const { reader, take } = makeReader()
			take.mockRejectedValueOnce(error).mockRejectedValueOnce(error)
			await watch(folder, reader)
			expect(take).toHaveBeenCalledTimes(1)
			await vi.advanceTimersByTimeAsync(RETRY_MS - POLL_MS)
			expect(take).toHaveBeenCalledTimes(1)
			await vi.advanceTimersByTimeAsync(POLL_MS)
			expect(take).toHaveBeenCalledTimes(2)
			// The second pause is twice the first.
			await vi.advanceTimersByTimeAsync(2 * RETRY_MS - POLL_MS)
			expect(take).toHaveBeenCalledTimes(2)
			await vi.advanceTimersByTimeAsync(POLL_MS)
			expect(take).toHaveBeenCalledTimes(3)
			expect(toast.error).toHaveBeenCalledTimes(1)
			await nextLook()
			expect(take).toHaveBeenCalledTimes(3)
		}
	)

	it("goes on for the others when a reader switched off mid-save throws a 401", async () => {
		const { folder } = folderOf([file("a.json")])
		const { reader, take } = makeReader()
		const poll = makePoll({ folder, memory, report, onGrantLost, onUnauthorized })
		take.mockImplementationOnce(async () => {
			poll.setReader("teamTrials", null)
			throw new HttpError(401, "That run wasn't saved.")
		})
		poll.setReader("teamTrials", reader)
		stop = poll.start()
		await vi.advanceTimersByTimeAsync(0)
		expect(take).toHaveBeenCalledTimes(1)
		expect(onUnauthorized).not.toHaveBeenCalled()
		expect(toast.error).not.toHaveBeenCalled()
	})

	it("stops for a 401 without a notice, and settles nothing", async () => {
		const { folder } = folderOf([file("a.json")])
		const { reader, take } = makeReader()
		take.mockRejectedValueOnce(new HttpError(401, "Invalid token."))
		await watch(folder, reader)
		expect(onUnauthorized).toHaveBeenCalledTimes(1)
		expect(toast.error).not.toHaveBeenCalled()
		expect(memory.get("teamTrials")?.settled.size).toBe(0)
	})

	it.each([["signed out", () => clearAuthToken()], ["another account", () => setAuthToken("theirs")]])(
		"takes nothing once the sign-in changed while a file was read (%s)",
		async (_name, change) => {
			const { folder } = folderOf([file("a.json")])
			const { reader, take } = makeReader({
				read: async () => {
					change()
					return "a.json"
				},
			})
			await watch(folder, reader)
			await nextLook()
			expect(take).not.toHaveBeenCalled()
		}
	)

	it("slows down while the tab is hidden", async () => {
		const files: FakeFile[] = []
		const { folder } = folderOf(files)
		const { reader, take } = makeReader()
		await watch(folder, reader)
		Object.defineProperty(document, "hidden", { configurable: true, get: () => true })
		await nextLook()
		files.push(file("a.json"))
		await vi.advanceTimersByTimeAsync(HIDDEN_POLL_MS - 1_000)
		expect(take).not.toHaveBeenCalled()
		await vi.advanceTimersByTimeAsync(1_000)
		expect(take).toHaveBeenCalledTimes(1)
	})

	it("says so when the browser took the grant back", async () => {
		const { folder, permission } = folderOf([])
		await watch(folder, makeReader().reader)
		expect(onGrantLost).not.toHaveBeenCalled()
		permission.state = "prompt"
		await nextLook()
		expect(onGrantLost).toHaveBeenCalledTimes(1)
	})

	it("remembers what it settled across a dropped and renewed grant", async () => {
		const { folder } = folderOf([file("a.json")])
		const { reader, take } = makeReader()
		await watch(folder, reader)
		stop?.()
		await watch(folder, reader)
		expect(take).toHaveBeenCalledTimes(1)
	})
})

describe("a save the watch stopped halfway", () => {
	it("isn't settled: the file comes again once the grant is back", async () => {
		const { folder } = folderOf([file("a.json")])
		const { reader, take } = makeReader()
		let loaded = () => {}
		// Loading what the save needs, as CM Runs does; `still` then says no, so nothing is sent.
		take.mockImplementationOnce(() => new Promise<void>((resolve) => (loaded = resolve)))
		await watch(folder, reader)
		stop?.()
		loaded()
		await vi.advanceTimersByTimeAsync(0)
		expect(memory.get("teamTrials")?.settled.size).toBe(0)
		await watch(folder, reader)
		expect(take).toHaveBeenCalledTimes(2)
	})
})

describe("a reader like the Collection's: files written again in place", () => {
	it("reads a file again only once umadump has rewritten it", async () => {
		const files = [file("card_data.json", '"ten umas"', 1)]
		const { folder, opened } = folderOf(files)
		const { reader, take } = makeReader({ rewritten: true, wants: (names) => names.filter((name) => name === "card_data.json") })
		await watch(folder, reader)
		await nextLook()
		expect(opened).toHaveLength(1)
		files[0] = file("card_data.json", '"eleven umas"', 2)
		await nextLook()
		await nextLook()
		expect(take.mock.calls).toEqual([[["ten umas"], expect.objectContaining({ first: true })], [["eleven umas"], expect.objectContaining({ first: false })]])
	})
})

describe("a change held back", () => {
	it("settles nothing, says nothing, and comes again with what the file holds then", async () => {
		const files = [file("card_data.json", '"ten umas"', 1)]
		const { folder, opened } = folderOf(files)
		const { reader, take } = makeReader({ rewritten: true, wants: (names) => names })
		const HOLD = 5 * 60_000
		take.mockResolvedValueOnce({ again: HOLD })
		await watch(folder, reader)
		expect(memory.get("teamTrials")?.settled.size).toBe(0)
		// Written twice while it waits: nothing is opened until the wait is over.
		files[0] = file("card_data.json", '"eleven umas"', 2)
		await nextLook()
		files[0] = file("card_data.json", '"twelve umas"', 3)
		await vi.advanceTimersByTimeAsync(HOLD - 2 * POLL_MS)
		expect(opened).toHaveLength(1)
		await vi.advanceTimersByTimeAsync(2 * POLL_MS)
		expect(take.mock.calls.map(([items]) => items)).toEqual([["ten umas"], ["twelve umas"]])
		expect([...(memory.get("teamTrials")?.settled ?? [])]).toEqual(["card_data.json:3"])
		await vi.advanceTimersByTimeAsync(HOLD)
		expect(take).toHaveBeenCalledTimes(2)
		expect(toast.error).not.toHaveBeenCalled()
	})

	it("comes again unchanged too, and through a dropped and renewed grant", async () => {
		const { folder } = folderOf([file("card_data.json")])
		const { reader, take } = makeReader()
		take.mockResolvedValueOnce({ again: 60_000 })
		await watch(folder, reader)
		stop?.()
		await watch(folder, reader)
		expect(take).toHaveBeenCalledTimes(1)
		await vi.advanceTimersByTimeAsync(60_000)
		expect(take).toHaveBeenCalledTimes(2)
	})
})

describe("a reader like CM Runs': files there first are never saved", () => {
	it("tells what was there from what landed, though the folder came later", async () => {
		const files: FakeFile[] = [file("old.json")]
		const { folder } = folderOf(files)
		let there = false
		const { reader, take } = makeReader({ folderOf: async (picked) => (there ? picked : null) })
		await watch(folder, reader)
		expect(take).not.toHaveBeenCalled()
		there = true
		await nextLook()
		expect(take).toHaveBeenLastCalledWith(["old.json"], expect.objectContaining({ first: true }))
		files.push(file("new.json"))
		await nextLook()
		expect(take).toHaveBeenLastCalledWith(["new.json"], expect.objectContaining({ first: false }))
		// By name, on every look: a retry or a rewrite never makes an old race a new one.
		const { before } = take.mock.lastCall?.[1] as Look
		expect([before.has("old.json"), before.has("new.json")]).toEqual([true, false])
	})

	it("doesn't open what the reader has no use for", async () => {
		const files = [file("old.json", undefined, 1), file("now.json", undefined, 9)]
		const { folder, opened } = folderOf(files)
		const { reader } = makeReader({ opens: (each) => each.lastModified > 5 })
		await watch(folder, reader)
		await nextLook()
		expect(opened).toEqual(["now.json"])
	})

	it("tells a save that waits for more that the reader was switched off meanwhile", async () => {
		const { folder } = folderOf([file("a.json")])
		const { reader, take } = makeReader()
		const poll = await watch(folder, reader)
		const { still } = take.mock.lastCall?.[1] as Look
		expect(still()).toBe(true)
		poll.setReader("teamTrials", null)
		expect(still()).toBe(false)
	})
})

describe("what the panel hears", () => {
	it("no folder of the reader's files, until umadump writes one", async () => {
		const { folder } = folderOf([])
		let there = false
		await watch(folder, makeReader({ folderOf: async (picked) => (there ? picked : null) }).reader)
		expect(report).toHaveBeenLastCalledWith("teamTrials", { missing: true })
		there = true
		await nextLook()
		expect(report).toHaveBeenLastCalledWith("teamTrials", { missing: false })
	})

	it("a save that fails, in the site's words, until one goes through", async () => {
		const { folder } = folderOf([file("a.json")])
		const { reader, take } = makeReader()
		take.mockRejectedValueOnce(new TypeError("Failed to fetch"))
		await watch(folder, reader)
		expect(report).toHaveBeenLastCalledWith("teamTrials", { failing: "It wasn't saved." })
		expect(toast.error).toHaveBeenCalledWith("It wasn't saved.")
		await vi.advanceTimersByTimeAsync(RETRY_MS)
		expect(report).toHaveBeenLastCalledWith("teamTrials", { failing: null })
	})
})

describe("a file too large for the page, and a round", () => {
	it("leaves the parsing to the reader, and tries a file it throws on again once that moves", async () => {
		const files = [file("a.json", "whole"), file("b.json", "half")]
		const { folder, opened } = folderOf(files)
		const parse = vi.fn(async (each: File) => {
			if (each.size === 4) throw new Error("not whole yet")
			return each.name
		})
		const { reader, take } = makeReader({ parse })
		await watch(folder, reader)
		await nextLook()
		expect(take.mock.calls.map(([items]) => items)).toEqual([["a.json"]])
		expect(parse).toHaveBeenCalledTimes(2)
		files[1] = file("b.json", "whole", 2)
		await nextLook()
		expect(take).toHaveBeenLastCalledWith(["b.json"], expect.anything())
		expect(opened).toEqual([])
	})

	it("opens every file again at once when the round changes, held back or not", async () => {
		const { folder } = folderOf([file("a.json"), file("b.json", '"not theirs"')])
		const { reader, take } = makeReader({ round: "asking", take: vi.fn(async (): Promise<HeldBack> => ({ again: 300_000 })) })
		const poll = await watch(folder, reader)
		poll.setReader("teamTrials", { ...reader })
		await nextLook()
		expect(reader.take).toHaveBeenCalledTimes(1)
		poll.setReader("teamTrials", { ...reader, round: "saving", take } as unknown as UmadumpReader)
		await vi.advanceTimersByTimeAsync(0)
		expect(take).toHaveBeenCalledTimes(1)
	})
})
