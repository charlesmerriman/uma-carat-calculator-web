import { vi } from "vitest"

const none = () => Promise.reject(new DOMException("none", "NotFoundError"))

/** A folder of the umadump dump holding `files`, read live, so a test can add one. */
const leaf = (name: string, files: File[]) => ({
	kind: "directory" as const,
	name,
	getDirectoryHandle: none,
	getFileHandle: none,
	values: async function* () {
		for (const file of files) yield { kind: "file" as const, name: file.name, getFile: async () => file }
	},
})

/**
 * A umadump folder as the File System Access API hands it over, faked: its
 * race_replays/team_stadium holds `files` (null: no such folder), and
 * race_replays/champions_race holds `champions` when a test gives them. `loose`
 * are the files beside race_replays, found by name and read live. `gacha` is
 * gacha_history: a folder of files for each game account, read live too.
 * `queryPermission` answers `query` until a request changes it.
 */
export function fakeFolder(
	files: File[] | null,
	permission: { query: PermissionState; request?: PermissionState } = { query: "granted" },
	champions: File[] | null = null,
	loose: File[] = [],
	gacha: Record<string, File[]> | null = null
) {
	const inside = new Map([...(files ? [leaf("team_stadium", files)] : []), ...(champions ? [leaf("champions_race", champions)] : [])].map((each) => [each.name, each]))
	const replays = { ...leaf("race_replays", []), getDirectoryHandle: async (name: string) => inside.get(name) ?? none() }
	const byName = (files: File[]) => async (name: string) => {
		const file = files.find((each) => each.name === name)
		return file ? { kind: "file" as const, name, getFile: async () => file } : none()
	}
	const account = (name: string) => ({ ...leaf(name, []), getFileHandle: byName(gacha?.[name] ?? []) })
	const histories = {
		...leaf("gacha_history", []),
		getDirectoryHandle: async (name: string) => (gacha?.[name] ? account(name) : none()),
		values: async function* () {
			yield* Object.keys(gacha ?? {}).map(account)
		},
	}
	const state = { ...permission }
	return {
		kind: "directory" as const,
		name: "umadump",
		getDirectoryHandle: async (name: string) => (name === "race_replays" ? replays : gacha && name === "gacha_history" ? histories : none()),
		getFileHandle: async (name: string) =>
			loose.some((file) => file.name === name)
				? { kind: "file" as const, name, getFile: async () => loose.find((file) => file.name === name) as File }
				: none(),
		values: async function* () {},
		queryPermission: vi.fn(async () => state.query),
		requestPermission: vi.fn(async () => {
			state.query = state.request ?? "granted"
			return state.query
		}),
		/** The browser takes the grant back. */
		drop: () => {
			state.query = "prompt"
		},
	}
}
