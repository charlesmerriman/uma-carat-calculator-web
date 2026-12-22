import { vi } from "vitest"

const none = () => Promise.reject(new DOMException("none", "NotFoundError"))

/**
 * A umadump folder as the File System Access API hands it over, faked: its
 * race_replays/team_stadium holds `files`, read live, so a test can add one.
 * `queryPermission` answers `query` until a request changes it.
 */
export function fakeFolder(files: File[], permission: { query: PermissionState; request?: PermissionState } = { query: "granted" }) {
	const stadium = {
		kind: "directory" as const,
		name: "team_stadium",
		getDirectoryHandle: none,
		values: async function* () {
			for (const file of files) yield { kind: "file" as const, name: file.name, getFile: async () => file }
		},
	}
	const replays = { ...stadium, name: "race_replays", getDirectoryHandle: async () => stadium, values: async function* () {} }
	const state = { ...permission }
	return {
		kind: "directory" as const,
		name: "umadump",
		getDirectoryHandle: async (name: string) => (name === "race_replays" ? replays : none()),
		values: async function* () {},
		queryPermission: vi.fn(async () => state.query),
		requestPermission: vi.fn(async () => {
			state.query = state.request ?? "granted"
			return state.query
		}),
	}
}
