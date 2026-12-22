import { describe, expect, it, vi } from "vitest"
import { championsFolderOf, collectionFiles, collectionFolderOf, folderPermission, listReplayFiles, teamStadiumFolderOf, type DirectoryHandle } from "../services/replayFolder"

vi.mock("idb-keyval", () => ({ get: vi.fn(), set: vi.fn(), del: vi.fn() }))

/**
 * services/replayFolder.ts with the File System Access API faked: a folder is
 * a name, its children and its files.
 */
function folder(name: string, children: DirectoryHandle[] = [], files: string[] = []): DirectoryHandle {
	return {
		kind: "directory",
		name,
		getDirectoryHandle: async (child: string) => {
			const found = children.find((entry) => entry.name === child)
			if (!found) throw new DOMException("not found", "NotFoundError")
			return found
		},
		getFileHandle: async (child: string) => {
			if (!files.includes(child)) throw new DOMException("not found", "NotFoundError")
			return { kind: "file" as const, name: child, getFile: async () => new File(["{}"], child, { lastModified: 1 }) }
		},
		values: async function* () {
			yield* children
			for (const file of files) yield { kind: "file" as const, name: file, getFile: async () => new File(["{}"], file, { lastModified: 1 }) }
		},
	}
}

describe("the folders of umadump's races", () => {
	it("finds the replays whichever folder the player picked", async () => {
		const champions = folder("champions_race")
		// umadump's own folder: race_replays/champions_race (the owner's 2026-11-25 files).
		expect(await championsFolderOf(folder("umadump", [folder("race_replays", [champions])]))).toBe(champions)
		// An older layout, and the replay folder itself.
		const older = folder("champions_race")
		expect(await championsFolderOf(folder("umadump", [older]))).toBe(older)
		expect(await championsFolderOf(champions)).toBe(champions)
	})

	it("says there is none, so the panel can", async () => {
		const stadium = folder("team_stadium")
		const umadump = folder("umadump", [folder("race_replays", [stadium])])
		expect(await championsFolderOf(umadump)).toBeNull()
		expect(await teamStadiumFolderOf(umadump)).toBe(stadium)
		expect(await championsFolderOf(folder("somewhere else", [], ["a.json"]))).toBeNull()
	})
})

describe("listReplayFiles", () => {
	it("lists the .json files only, with their times", async () => {
		const files = await listReplayFiles(folder("champions_race", [folder("old")], ["a.json", "notes.txt", "B.JSON"]))
		expect(files.map((file) => file.name)).toEqual(["a.json", "B.JSON"])
		expect(files[0].lastModified).toBe(1)
	})
})

describe("folderPermission", () => {
	it("asks only when told to, and reads a refusal as denied", async () => {
		const query = vi.fn(async () => "prompt" as PermissionState)
		const request = vi.fn(async () => "granted" as PermissionState)
		const handle = { ...folder("umadump"), queryPermission: query, requestPermission: request }
		expect(await folderPermission(handle)).toBe("prompt")
		expect(request).not.toHaveBeenCalled()
		expect(await folderPermission(handle, true)).toBe("granted")
		expect(await folderPermission({ ...handle, queryPermission: async () => Promise.reject(new Error("gone")) })).toBe("denied")
	})
})

describe("the Collection's three files", () => {
	it("are asked for by name, and the folder is never listed", async () => {
		const system32 = folder("System32", [], ["card_data.json", "other.json", "trained_chara_data.json"])
		const list = vi.spyOn(system32, "values")
		const found = await collectionFolderOf(system32)
		expect((await listReplayFiles(found as DirectoryHandle)).map((file) => file.name)).toEqual(["trained_chara_data.json", "card_data.json"])
		expect(list).not.toHaveBeenCalled()
	})

	it("are none in a folder without them", async () => {
		expect(await collectionFolderOf(folder("champions_race", [], ["a.json"]))).toBeNull()
		expect(await collectionFiles(folder("champions_race"))).toEqual([])
	})
})
