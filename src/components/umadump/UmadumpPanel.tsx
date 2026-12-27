/**
 * The umadump panel: the one place the app's folder watch
 * (services/umadumpWatch/) is started, switched, resumed and stopped, and where
 * each reader says what it last saved and what waits for the player. Opened from
 * the profile menu's row and from the small button of each page that reads
 * umadump's files (UmadumpButton.tsx).
 *
 * A WINDOW OVER THE PAGE, the team window's frame and manners (pvp/TeamDrawer.tsx):
 * it floats at the right, never pushes the page aside, has no backdrop, takes
 * the focus on opening, and Escape inside it closes it and hands the focus back.
 *
 * STARTING. The switches are there before the folder is picked, all on: picking
 * the folder starts saving to the account, so what will be saved is on screen,
 * and can be turned off, first. The browser opens its picker only from a click.
 *
 * PAUSED FOR ANOTHER GAME ACCOUNT (services/umadumpWatch/accountCheck.ts): the
 * line under the folder says so, with the way back to the question, or how an
 * overwrite goes. The readers' own lines are the known account's, and step back.
 *
 * The site never tells a player to run umadump, a community tool it doesn't
 * make, and says so where someone who never heard of it lands.
 */

import { useEffect, useRef, useState } from "react"
import { Link } from "react-router-dom"
import { motion, useReducedMotion } from "framer-motion"
import { Folder, FolderSync, Loader2, X } from "lucide-react"
import { useOpenReaders } from "../../services/umadumpWatch/openReaders"
import { closeUmadumpPanel } from "../../services/umadumpWatch/panelStore"
import type { ReaderKey } from "../../services/umadumpWatch/reader"
import { openAccountQuestion } from "../../services/umadumpWatch/questionStore"
import { heldSign } from "../../services/umadumpWatch/useWatchSign"
import { reviewState, useWatchStatus, type Held, type ReaderStatus } from "../../services/umadumpWatch/watchStatus"
import { setAccounts, useUmadumpWatch, useWatchSnapshot } from "../../services/umadumpWatch/watchStore"
import { UMADUMP_URL } from "../../utils/gameImport/umadumpLink"
import { formatDate, formatTime } from "../../utils/dateFormat"
import { ToggleSwitch } from "../ToggleSwitch"
import { ACTION_BUTTON, PRIMARY_BUTTON } from "../pvp/gallery/galleryStyles"
import { SignDot } from "./SignDot"

const NAMES: Record<ReaderKey, string> = { teamTrials: "Team Trials", cmRuns: "CM Runs", collection: "Collection", pulls: "Pulls" }

/** "2:05 PM" today, the date after that. */
function savedAt(at: number): string {
	const when = new Date(at)
	return when.toDateString() === new Date().toDateString() ? formatTime(when.toISOString()) : formatDate(when.toISOString())
}

export function UmadumpPanel() {
	const watch = useUmadumpWatch()
	const open = useOpenReaders()
	const { readers: status, held: holding } = useWatchStatus()
	const reduceMotion = useReducedMotion()
	const windowRef = useRef<HTMLElement>(null)
	const headingRef = useRef<HTMLHeadingElement>(null)
	// The switches before a folder is picked: every reader on, until turned off here.
	const [leftOut, setLeftOut] = useState<ReaderKey[]>([])
	// Collection's "Ask first" before a folder is picked, and after: on until turned off.
	const [askAtStart, setAskAtStart] = useState(true)
	const off = watch.state === "off"
	const askFirst = off ? askAtStart : watch.options.collection?.askFirst !== false
	const setAskFirst = (on: boolean) => (off ? setAskAtStart(on) : watch.setOption("collection", "askFirst", on))
	const isOn = (key: ReaderKey) => (off ? !leftOut.includes(key) : Boolean(watch.readers[key]))
	const flip = (key: ReaderKey, on: boolean) => {
		if (!off) watch.switchReader(key, on)
		else setLeftOut((keys) => (on ? keys.filter((each) => each !== key) : [...keys, key]))
	}
	const chosen = open.filter(isOn)
	const held = watch.state === "watching" && chosen.length > 0 ? holding : null

	useEffect(() => {
		headingRef.current?.focus()
	}, [])

	return (
		<motion.aside
			ref={windowRef}
			id="umadump-panel"
			aria-label="Umadump"
			initial={reduceMotion ? { opacity: 0 } : { opacity: 0, x: 24 }}
			animate={reduceMotion ? { opacity: 1 } : { opacity: 1, x: 0 }}
			exit={reduceMotion ? { opacity: 0 } : { opacity: 0, x: 24 }}
			transition={{ duration: 0.16, ease: "easeOut" }}
			onKeyDown={(keydown) => {
				if (keydown.key === "Escape" && windowRef.current?.contains(keydown.target as Node)) closeUmadumpPanel(true)
			}}
			// From desktop-nav up it starts under the pages' own bars, so the button that opened it stays in reach.
			className="fixed inset-x-2 top-2 z-50 flex max-h-[calc(100dvh-1rem)] flex-col overflow-hidden rounded-xl border border-edge bg-gray-900 shadow-2xl desktop-nav:inset-auto desktop-nav:right-4 desktop-nav:top-32 desktop-nav:z-40 desktop-nav:max-h-[calc(100dvh-9rem)] desktop-nav:w-[22rem]"
		>
			<header className="flex items-center gap-2 border-b border-gray-700 px-3 py-2">
				<h2 ref={headingRef} tabIndex={-1} className="flex flex-1 items-center gap-1.5 text-sm font-semibold text-gray-100 outline-none">
					<FolderSync className="h-4 w-4 text-brand" aria-hidden="true" />
					Umadump
				</h2>
				<button
					type="button"
					aria-label="Close umadump"
					onClick={() => closeUmadumpPanel(true)}
					className="flex h-8 w-8 items-center justify-center rounded-md text-gray-400 transition hover:bg-gray-700 hover:text-gray-100"
				>
					<X className="h-4 w-4" />
				</button>
			</header>

			{!watch.known ? (
				<p className="flex justify-center p-4 text-gray-400" role="status" aria-label="Loading">
					<Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
				</p>
			) : (
				<div className="flex min-h-0 flex-1 flex-col gap-3 overflow-y-auto p-3">
					{!off && (
						<div className="flex flex-wrap items-center gap-2">
							<span className="flex min-w-0 flex-1 flex-col gap-0.5">
								<span className="flex items-center gap-1.5 text-sm text-gray-100">
									<Folder className="h-4 w-4 shrink-0 text-gray-400" aria-hidden="true" />
									<code className="truncate">{watch.folderName}</code>
								</span>
								{!held && (watch.state === "needs-grant" || chosen.length > 0) && (
									<span className="flex items-center gap-1.5 text-xs text-gray-300">
										<SignDot needsPlayer={watch.state === "needs-grant"} />
										{watch.state === "needs-grant" ? "Paused" : "Watching"}
									</span>
								)}
							</span>
							{watch.state === "needs-grant" && (
								<button type="button" className={PRIMARY_BUTTON} onClick={watch.regrant}>
									Resume
								</button>
							)}
							<button type="button" className={ACTION_BUTTON} onClick={watch.stop}>
								Stop
							</button>
							{held && <HeldLine held={held} />}
						</div>
					)}
					<ul className="flex flex-col divide-y divide-gray-700 rounded-lg border border-edge bg-gray-800/60">
						{open.map((key) => (
							<li key={key} className="flex flex-col gap-1 px-3 py-2.5">
								<span className="flex items-center justify-between gap-3 text-sm font-semibold text-gray-100">
									{NAMES[key]}
									<ToggleSwitch checked={isOn(key)} onChange={(on) => flip(key, on)} ariaLabel={NAMES[key]} />
								</span>
								{key === "collection" && isOn(key) && (
									<span className="mt-1 flex items-center justify-between gap-3 pl-3 text-xs text-gray-300">
										Ask first
										<ToggleSwitch checked={askFirst} onChange={setAskFirst} ariaLabel="Ask first" />
									</span>
								)}
								{!off && isOn(key) && <ReaderLines reader={key} status={status[key]} held={held !== null} />}
							</li>
						))}
					</ul>
					{off && (
						<>
							<button type="button" className={PRIMARY_BUTTON} disabled={chosen.length === 0} onClick={() => watch.start(chosen, { collection: { askFirst } })}>
								Choose your umadump folder
							</button>
							<p className="text-xs text-gray-400">
								<a href={UMADUMP_URL} target="_blank" rel="noreferrer" className="text-brand hover:text-brand/75">
									umadump
								</a>{" "}
								is a community tool we don&apos;t make.
							</p>
						</>
					)}
				</div>
			)}
		</motion.aside>
	)
}

/** Why nothing is saved, and what the player can do about it. */
function HeldLine({ held }: { held: Held }) {
	const { different } = useWatchSnapshot().accounts
	const { why, replace } = held
	if (replace === "busy") {
		return (
			<p className="flex w-full items-center gap-1.5 text-xs text-gray-300" role="status">
				<Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
				Overwriting your Collection
			</p>
		)
	}
	const sign = heldSign(held, different)
	const again = () => setAccounts((was) => (was.replacing ? { ...was, replacing: { ...was.replacing, at: Date.now() } } : was))
	return (
		<div className="flex w-full flex-col gap-2 text-xs">
			<span className="flex items-center justify-between gap-3">
				<span className="flex items-center gap-1.5 text-gray-300">
					<SignDot needsPlayer={sign.needsPlayer} paused />
					{why === "mixed" ? "Paused: files from two accounts" : "Paused: different account"}
				</span>
				{why === "different" && !replace && (
					<button type="button" className={ACTION_BUTTON} onClick={() => openAccountQuestion()}>
						Resume
					</button>
				)}
			</span>
			{replace && (
				<>
					<p className="text-highlight">{replace.said}</p>
					<span className="flex gap-2">
						<button type="button" className={ACTION_BUTTON} onClick={again}>
							Try again
						</button>
						{!replace.half && (
							<button type="button" className={ACTION_BUTTON} onClick={() => setAccounts((was) => ({ ...was, replacing: null, asked: held.key }))}>
								Cancel
							</button>
						)}
					</span>
				</>
			)}
		</div>
	)
}

/** What one reader has to say, most pressing first; nothing until there is something. */
function ReaderLines({ reader, status, held }: { reader: ReaderKey; status: ReaderStatus | undefined; held: boolean }) {
	if (!status) return null
	const { missing, last } = status
	const { failing, waiting } = held ? { failing: null, waiting: null } : status
	return (
		<>
			{failing && <p className="text-xs text-highlight">{failing}</p>}
			{waiting && (
				<p className="flex items-center justify-between gap-3 text-xs font-semibold text-gray-100">
					<span className="flex items-center gap-1.5">
						<SignDot needsPlayer />
						{waiting.text}
					</span>
					{/* The panel closes: on a phone it covers the page the link opens. */}
					<Link to={waiting.to} state={reviewState(reader)} onClick={() => closeUmadumpPanel()} className="shrink-0 text-brand hover:text-brand/75">
						{waiting.action}
					</Link>
				</p>
			)}
			{last && (
				<p className="text-xs text-gray-300">
					Last saved: {last.text}, {savedAt(last.at)}
				</p>
			)}
			{missing && <p className="text-xs text-gray-300">Not in this folder</p>}
		</>
	)
}
