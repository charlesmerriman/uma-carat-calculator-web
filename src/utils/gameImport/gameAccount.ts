/**
 * Which game account a umadump file belongs to: the game writes the player's
 * own id (`viewer_id`) on every row of the veteran file and the support card
 * file, and on the runners of their own side in a race. The uma file has none.
 *
 * THE ID IS ONLY EVER COMPARED (notes/umadump-watch-plan.md, "A second game
 * account"). It is never shown, logged, or sent anywhere an import doesn't
 * already take it. What the device keeps of one is `accountKey`, a hash.
 */

/** `value` as an account's id, else null: the game writes 0 for "nobody". */
export const accountId = (value: unknown): number | null => (typeof value === "number" && Number.isSafeInteger(value) && value > 0 ? value : null)

/** Every account these values name. More than one is no file umadump writes. */
export const accountsIn = (values: unknown[]): number[] => [...new Set(values.map(accountId))].filter((id) => id !== null)

/**
 * Whether these ids, of one side of a race, say somebody else's: the known
 * account is on none of them. No id found, or no account known, says nothing:
 * the file is then judged as it was before ids were compared.
 */
export const saysAnother = (values: unknown[], account: number | null): boolean => {
	const ids = accountsIn(values)
	return account !== null && ids.length > 0 && !ids.includes(account)
}

/** How much of a file is read for its id: the first row has it, 12 bytes in. */
export const HEAD_BYTES = 64 * 1024

/** The exact key: `owner_viewer_id`, beside it, is somebody else's. */
const ID = /"viewer_id"\s*:\s*(\d+)\s*[,}\r\n]/g

/** The first account id in the head of a file's text, or null. */
export function accountInHead(text: string): number | null {
	for (const [, digits] of text.matchAll(ID)) {
		const id = accountId(Number(digits))
		if (id !== null) return id
	}
	return null
}

/** What the device may remember of an account: a hash of its id, told apart by the site's account too. */
export async function accountKey(owner: string, id: number): Promise<string> {
	const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(`umadump:${owner}:${id}`))
	return [...new Uint8Array(digest)].map((byte) => byte.toString(16).padStart(2, "0")).join("")
}

/**
 * Whether the umas read are the same account's as the veterans read. Their file
 * names no account, but it must have every outfit the player trained (not a
 * borrowed veteran's). One that lacks some is another account's, or an old one.
 */
export const umasFit = (veterans: { outfits: number[] } | undefined, umas: { outfits: number[] } | undefined): boolean =>
	!veterans || !umas || veterans.outfits.every((outfit) => umas.outfits.includes(outfit))
