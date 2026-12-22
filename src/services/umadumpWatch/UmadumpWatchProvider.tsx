/**
 * The one umadump watch for every /app page, mounted once in AppShell behind
 * the loading gate (notes/umadump-watch-plan.md). Draws nothing: the panel
 * (components/umadump/) starts, stops and switches it with `useUmadumpWatch()`
 * (watchStore.ts).
 *
 * It keeps reading while the player moves between /app pages and while the tab
 * is hidden. A page outside /app doesn't mount the shell, so the watch ends
 * there and picks up again on the way back, with no click when the browser
 * kept the grant.
 *
 * WHO. Signed-in accounts a reader is open to, each reader by its own rule
 * (openReaders.ts).
 * Signing out or into another account closes it. A page still holding one
 * account while the browser holds another's token never opens it
 * (`tokenReplaced`): what it saved would land on the wrong account.
 *
 * WHAT IT COSTS EVERYONE ELSE. One look in IndexedDB for a kept folder. The
 * timer and the readers are fetched only once there is a granted folder.
 */

import { useCallback, useEffect, useState } from "react"
import { useAccount } from "../AuthContext"
import { tokenReplaced } from "../authToken"
import { canWatchFolder } from "../replayFolder"
import { loadWatchRunner } from "./loadWatchRunner"
import { useOpenReaders } from "./openReaders"
import type { WatchRunner as Runner } from "./WatchRunner"
import { haltWatch, openWatch, useWatchSnapshot } from "./watchStore"

/** The chunk didn't arrive (offline): tried again after this. */
const CHUNK_RETRY_MS = 60_000

export function UmadumpWatchProvider() {
	const { account, refresh } = useAccount()
	const open = useOpenReaders()
	const owner = open.length > 0 ? (account?.username ?? null) : null
	useEffect(() => {
		if (owner && canWatchFolder() && !tokenReplaced()) return openWatch(owner)
	}, [owner])

	const { state, folder, readers, options, memory, started } = useWatchSnapshot()
	const on = open.filter((key) => readers[key])
	const wanted = owner !== null && state === "watching" && folder !== null && on.length > 0

	// By hand, not lazy(): a chunk that doesn't arrive must never take the page down.
	const [runner, setRunner] = useState<{ Runner: typeof Runner } | null>(null)
	const [tries, setTries] = useState(0)
	const loaded = runner !== null
	useEffect(() => {
		if (!wanted || loaded) return
		let left = false
		let timer = 0
		loadWatchRunner().then(
			(module) => {
				if (!left) setRunner({ Runner: module.WatchRunner })
			},
			() => {
				if (!left) timer = window.setTimeout(() => setTries((count) => count + 1), CHUNK_RETRY_MS)
			}
		)
		return () => {
			left = true
			window.clearTimeout(timer)
		}
	}, [wanted, loaded, tries])

	// The API refused this sign-in: stop, and let the account's own read sign the player out.
	const onUnauthorized = useCallback(() => {
		haltWatch()
		refresh()
	}, [refresh])

	if (!wanted || !runner) return null
	// Keyed by the start: another tab may have stopped and picked another folder between two reads of the record.
	return <runner.Runner key={started} folder={folder} memory={memory} readers={on} options={options} owner={owner} onUnauthorized={onUnauthorized} />
}
