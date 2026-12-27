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
 *
 * The question about a second game account (components/umadump/AccountQuestion.tsx)
 * is asked in whichever tab the player is at, so every tab draws it.
 */

import { useEffect, useState, type ComponentType } from "react"
import { useQueryClient } from "@tanstack/react-query"
import { toast } from "sonner"
import { AccountQuestion } from "../../components/umadump/AccountQuestion"
import type { DirectoryHandle } from "../replayFolder"
import { CmRunsReader } from "./CmRunsReader"
import { CollectionReader, NOTICE as COLLECTION_NOTICE } from "./CollectionReader"
import { PullsReader } from "./PullsReader"
import { TeamTrialsReader } from "./TeamTrialsReader"
import { makeAccountCheck } from "./accountCheck"
import { makePoll } from "./pollFolder"
import { READER_KEYS, memoryOf, type ReaderKey, type ReaderOptions, type ReaderProps, type WatchMemory } from "./reader"
import { onTabs, tellTabs } from "./tabs"
import { reportStatus, useHeld, workStatus } from "./watchStatus"
import { loseGrant, markPulls, useWatchSnapshot, type WatchOptions } from "./watchStore"

const LOCK = "uma-umadump-watch"
const NO_OPTIONS: ReaderOptions = {}

const READERS: Record<ReaderKey, ComponentType<ReaderProps>> = { teamTrials: TeamTrialsReader, cmRuns: CmRunsReader, collection: CollectionReader, pulls: PullsReader }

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

	return (
		<>
			{held && <Watching {...props} />}
			<AccountQuestion />
		</>
	)
}

function Watching({ folder, memory, readers, options, owner, onUnauthorized }: WatchRunnerProps) {
	const client = useQueryClient()
	// Raised when the player's game account changes: every reader is mounted anew, with a memory of its own.
	const [accounts, setAccounts] = useState(0)
	// Made once: the runner unmounts between one folder, account or grant and the next.
	const [{ poll, gate }] = useState(() => {
		const onStartOver = () => {
			for (const key of READER_KEYS) {
				poll.setReader(key, null)
				memory.delete(key)
				reportStatus(key, { missing: false, waiting: null, failing: null })
			}
			markPulls((marks) => ({ ...marks, replaced: true }))
			setAccounts((count) => count + 1)
		}
		const gate = makeAccountCheck({ client, folder, owner, memory, onStartOver, onUnauthorized })
		const poll = makePoll({ folder, memory, gate, report: reportStatus, onGrantLost: loseGrant, onUnauthorized })
		return { poll, gate }
	})
	// Before the poll starts: its first look reports.
	useEffect(() => workStatus(), [])
	useEffect(() => gate.start(poll.look), [gate, poll])
	useEffect(() => poll.start(), [poll])
	// An answer given in any tab, and an overwrite to begin.
	const { replacing } = useWatchSnapshot().accounts
	useEffect(() => {
		if (replacing) poll.look()
	}, [poll, replacing])
	// Its Review would open the other account's files.
	const held = useHeld()
	useEffect(() => {
		if (held) toast.dismiss(COLLECTION_NOTICE)
	}, [held])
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
				key={`${accounts}:${key}`}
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
