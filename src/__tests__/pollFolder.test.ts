import { toast } from "sonner"
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"
import { clearAuthToken, setAuthToken } from "../services/authToken"
import { HttpError } from "../services/queryClient"
import type { DirectoryHandle } from "../services/replayFolder"
import { HIDDEN_POLL_MS, POLL_MS, RETRY_MS, makePoll } from "../services/umadumpWatch/pollFolder"
import type { UmadumpReader, WatchMemory } from "../services/umadumpWatch/reader"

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
	const take = vi.fn(async (_items: string[], _look: { first: boolean }) => undefined as void)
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
const onGrantLost = vi.fn()
const onUnauthorized = vi.fn()

/** Start watching, and let the first look finish. */
async function watch(folder: DirectoryHandle, reader: UmadumpReader) {
	const poll = makePoll({ folder, memory, onGrantLost, onUnauthorized })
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

describe("the watch's rules", () => {
	it("opens each file once, and marks what was there on the first look", async () => {
		const files = [file("a.json"), file("b.json")]
		const { folder, opened } = folderOf(files)
		const { reader, take } = makeReader()
		await watch(folder, reader)
		expect(take.mock.calls).toEqual([[["a.json", "b.json"], { first: true }]])
		files.push(file("c.json"))
		await nextLook()
		await nextLook()
		expect(take.mock.calls.slice(1)).toEqual([[["c.json"], { first: false }]])
		expect(opened).toEqual(["a.json", "b.json", "c.json"])
	})

	it("tries a half-written file again, and leaves the whole ones alone", async () => {
		const files = [file("a.json"), file("b.json", '{"race')]
		const { folder } = folderOf(files)
		const { reader, take } = makeReader()
		await watch(folder, reader)
		expect(take).toHaveBeenLastCalledWith(["a.json"], { first: true })
		files[1].text = '"b.json"'
		await nextLook()
		expect(take).toHaveBeenLastCalledWith(["b.json"], { first: false })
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
		expect(take).toHaveBeenCalledWith(["theirs after all"], { first: false })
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
		expect(take).toHaveBeenLastCalledWith(["good.json"], { first: false })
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
		expect(take.mock.calls).toEqual([[["ten umas"], { first: true }], [["eleven umas"], { first: false }]])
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
		expect(take).toHaveBeenLastCalledWith(["old.json"], { first: true })
		files.push(file("new.json"))
		await nextLook()
		expect(take).toHaveBeenLastCalledWith(["new.json"], { first: false })
	})
})
