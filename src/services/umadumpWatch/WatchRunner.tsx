/**
 * The umadump watch at work, in the one tab that does it: the lock, the timer
 * (pollFolder.ts) and the readers that are on. Draws nothing. A chunk of its
 * own (loadWatchRunner.ts), mounted by UmadumpWatchProvider while a granted
 * folder is watched.
 *
 * ONE TAB AT A TIME. The browser's Web Locks hand the watch to one tab and
 * queue the rest; closing it, or leaving /app there, hands it to the next. So
 * nothing is read, saved or announced twice. The queued tabs load no reader:
 * they ask the working tab to look when they come into view, and read again
 * what it saved (tabs.ts). What the working tab says of each reader reaches
 * them too (watchStatus.ts).
 */

import { useEffect, useState, type ComponentType } from "react"
import { useQueryClient } from "@tanstack/react-query"
import type { DirectoryHandle } from "../replayFolder"
import { CmRunsReader } from "./CmRunsReader"
import { CollectionReader } from "./CollectionReader"
import { TeamTrialsReader } from "./TeamTrialsReader"
import { makePoll } from "./pollFolder"
import { READER_KEYS, memoryOf, type ReaderKey, type ReaderOptions, type ReaderProps, type WatchMemory } from "./reader"
import { onTabs, tellTabs } from "./tabs"
import { reportStatus, workStatus } from "./watchStatus"
import { loseGrant, type WatchOptions } from "./watchStore"

const LOCK = "uma-umadump-watch"
const NO_OPTIONS: ReaderOptions = {}

const READERS: Record<ReaderKey, ComponentType<ReaderProps>> = { teamTrials: TeamTrialsReader, cmRuns: CmRunsReader, collection: CollectionReader }

/** Whether this tab is the one that watches. Every browser with the folder API has locks; without them it just watches. */
function useWatchLock(): boolean {
	const [held, setHeld] = useState(() => navigator.locks === undefined)
	useEffect(() => {
		if (navigator.locks === undefined) return
		let left = false
		let release = () => {}
		const until = new Promise<void>((resolve) => {
			release = resolve
		})
		const queue = new AbortController()
		void navigator.locks
			.request(LOCK, { signal: queue.signal }, () => {
				if (left) return undefined
				setHeld(true)
				return until
			})
			// Left the queue: unmounted before its turn.
			.catch(() => undefined)
		return () => {
			left = true
			queue.abort()
			release()
		}
	}, [])
	return held
}

export interface WatchRunnerProps {
	folder: DirectoryHandle
	memory: WatchMemory
	/** The readers that are on and open to this account. */
	readers: ReaderKey[]
	options: WatchOptions
	owner: string
	onUnauthorized: () => void
}

export function WatchRunner(props: WatchRunnerProps) {
	const held = useWatchLock()
	const client = useQueryClient()

	useEffect(
		() =>
			onTabs((message) => {
				if (message.kind === "saved") for (const queryKey of message.keys) void client.invalidateQueries({ queryKey })
			}),
		[client]
	)
	useEffect(() => {
		if (held) return
		const onVisible = () => {
			if (!document.hidden) tellTabs({ kind: "look" })
		}
		document.addEventListener("visibilitychange", onVisible)
		return () => document.removeEventListener("visibilitychange", onVisible)
	}, [held])

	return held ? <Watching {...props} /> : null
}

function Watching({ folder, memory, readers, options, owner, onUnauthorized }: WatchRunnerProps) {
	// Made once: the runner unmounts between one folder, account or grant and the next.
	const [poll] = useState(() => makePoll({ folder, memory, report: reportStatus, onGrantLost: loseGrant, onUnauthorized }))
	// Before the poll starts: its first look reports.
	useEffect(() => workStatus(), [])
	useEffect(() => poll.start(), [poll])
	useEffect(
		() =>
			onTabs((message) => {
				if (message.kind === "look") poll.look()
			}),
		[poll]
	)
	// One switched off is not looked for again.
	useEffect(() => {
		for (const key of READER_KEYS) if (!readers.includes(key)) poll.setReader(key, null)
	}, [poll, readers])
	return readers.map((key) => {
		const Reader = READERS[key]
		return (
			<Reader
				key={key}
				owner={owner}
				kept={memoryOf(memory, key).own}
				options={options[key] ?? NO_OPTIONS}
				report={(change) => reportStatus(key, change)}
				onReader={(reader) => poll.setReader(key, reader)}
				onUnauthorized={onUnauthorized}
			/>
		)
	})
}
