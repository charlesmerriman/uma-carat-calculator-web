/**
 * CM Runs' "Fill from replays" (notes/cm-runs-plan-2.md, PR 5): umadump's race
 * replay files, dropped or chosen, read in the browser, previewed per day,
 * then saved through useSaveRun, the path every tap takes: every ticket the
 * files fill in one request (services/pvpRunQueries.ts, "MANY TICKETS AT ONCE").
 *
 * Read: utils/gameImport/umadumpReplays.ts (only the player's own three and
 * the winning uma ever leave a file). Slotted and merged:
 * utils/replayTickets.ts (a tapped result is never overwritten; a ticket that
 * disagrees is shown and left as it is).
 *
 * The site never tells a player to run umadump (it reads game memory, at the
 * player's own risk): the copy says "if you use umadump" and links it as a
 * community tool, like the Collection import.
 *
 * Folders: "Choose the folder" uses `webkitdirectory`, which every desktop
 * browser has; any file in it that isn't a CM race replay is counted and
 * skipped, so picking umadump's whole folder works too, and so does dropping
 * it (droppedFiles walks a dropped folder).
 */

import { useEffect, useMemo, useRef, useState, type DragEvent } from "react"
import { useQueryClient } from "@tanstack/react-query"
import { toast } from "sonner"
import { ChevronDown, FileUp, FolderOpen } from "lucide-react"
import { failureText } from "../../services/galleryQueries"
import { knownAccountId } from "../../services/gameAccount"
import { readReplayFile, type ReplayRace } from "../../utils/gameImport/umadumpReplays"
import { UMADUMP_URL } from "../../utils/gameImport/umadumpLink"
import { mergeReplays, planReplays, type PlannedGroup, type ReplayContext } from "../../utils/replayTickets"
import { ACTION_BUTTON, PRIMARY_BUTTON } from "./gallery/galleryStyles"
import type { SlotChange } from "../../services/pvpRunQueries"
import type { PvpRun, PvpRunSlot } from "../../types/pvpRun"

/** What the chosen files held. */
interface ReadReplays {
	races: ReplayRace[]
	/** Replays of other race types (League of Heroes, room matches...). */
	otherRaces: number
	/** CM races of another game account than the Collection's. */
	otherAccounts: number
	/** Files that aren't race replays, or aren't JSON. */
	notReplays: number
}

const plural = (count: number, one: string, many = `${one}s`) => `${count} ${count === 1 ? one : many}`

/** The folding body's id, for the title's aria-controls; one panel on the page. */
const BODY_ID = "replay-import-body"

// `webkitdirectory` isn't in React's input types; every desktop browser has it.
const FOLDER_PICKER = { webkitdirectory: "" } as Record<string, string>

export function ReplayImport({ open, onToggle, ctx, runs, folderFiles, onSave, onSaved, onClear }: {
	/** Unfolded (the player's choice, kept per device by the CM Runs view; open to start). */
	open: boolean
	onToggle: () => void
	/** The game's ids to the site's (replayContext). */
	ctx: ReplayContext
	runs: PvpRun[]
	/** The files of the folder the umadump watch keeps: the preview opens on them, no files to pick. */
	folderFiles?: () => Promise<File[]>
	/** Every ticket the files fill, saved together. */
	onSave: (changes: SlotChange[]) => void
	/** After saving: the first day written, to show it. */
	onSaved: (day: number | "final") => void
	/** Start over: the view remounts the panel empty (after Save, or Clear). */
	onClear: () => void
}) {
	const client = useQueryClient()
	const [read, setRead] = useState<ReadReplays | null>(null)
	const [problem, setProblem] = useState("")
	const [reading, setReading] = useState(false)
	const [dragging, setDragging] = useState(false)

	// Worked out against the runs as they are now, so a tap meanwhile shows.
	const plan = useMemo(() => (read ? planReplays(read.races, runs, ctx) : null), [read, runs, ctx])
	const saving = plan?.groups.filter((group) => group.slot && (group.outcome.status === "new" || group.outcome.status === "fill")) ?? []
	const savedRaces = saving.reduce((sum, group) => sum + group.races.length, 0)

	const readFiles = async (files: FileList | File[] | null) => {
		const list = Array.from(files ?? [])
		if (list.length === 0) return
		setReading(true)
		setProblem("")
		let account: number | null
		try {
			account = await knownAccountId(client)
		} catch (error) {
			setProblem(failureText(error, "Your veterans didn't load."))
			setReading(false)
			return
		}
		const next: ReadReplays = { races: [], otherRaces: 0, otherAccounts: 0, notReplays: 0 }
		for (const file of list) {
			if (!file.name.toLowerCase().endsWith(".json")) {
				next.notReplays += 1
				continue
			}
			let json: unknown
			try {
				json = JSON.parse(await file.text())
			} catch {
				next.notReplays += 1
				continue
			}
			// The file's own time is when the race was seen; nothing inside says.
			const result = readReplayFile(json, file.lastModified, account)
			if (result.kind === "race") next.races.push(result.race)
			else if (result.kind === "other-race") next.otherRaces += 1
			else if (result.kind === "other-account") next.otherAccounts += 1
			else next.notReplays += 1
		}
		setRead(next)
		setReading(false)
	}

	// Once: the view mounts a fresh panel each time the player asks.
	useEffect(() => {
		// A folder that can't be read any more leaves the panel as it is, to pick files by hand.
		void folderFiles?.().then(readFiles, () => undefined)
		// eslint-disable-next-line react-hooks/exhaustive-deps
	}, [])

	// Asked for from the umadump panel, on any page: the preview is under the drop
	// area, below the first screen, so it is brought into view (its scroll margin
	// brings the Save row under it too).
	const previewRef = useRef<HTMLElement>(null)
	const fromFolder = folderFiles !== undefined
	useEffect(() => {
		// jsdom has no scrollIntoView.
		if (fromFolder && read) previewRef.current?.scrollIntoView?.({ block: "nearest" })
	}, [fromFolder, read])

	const drop = (dropped: DragEvent<HTMLElement>) => {
		dropped.preventDefault()
		setDragging(false)
		// The entries are taken now, inside the event: after it the list is empty.
		void droppedFiles(dropped.dataTransfer).then(readFiles)
	}

	const save = () => {
		onSave(
			saving.map((group) => {
				const slot = group.slot as PvpRunSlot
				// Merged again on the ticket as it is when the save runs: a tap still wins.
				return { slot, change: (current) => mergeReplays(current, group.races, ctx, slot.stage === "final").content ?? current }
			})
		)
		toast.success(`Filled ${plural(saving.length, "ticket")} from ${plural(savedRaces, "race")}.`)
		if (saving[0]) onSaved(saving[0].day)
		onClear()
	}

	return (
		<section className={`card-panel flex flex-col gap-3 ${open ? "p-4" : "px-4 py-2.5"}`} aria-label="Fill from replays">
			{/* The title folds the panel (owner, 2026-11-25: open, it took a lot of room). */}
			<h3>
				<button
					type="button"
					aria-expanded={open}
					aria-controls={BODY_ID}
					onClick={onToggle}
					className="flex min-h-9 w-full items-center justify-between gap-3 text-left text-sm font-semibold text-gray-100 hover:text-brand"
				>
					<span className="flex items-center gap-2">
						<FileUp className="h-4 w-4 shrink-0" aria-hidden="true" />
						Fill from replays
						{!open && read && <span className="text-xs font-normal text-gray-400">{plural(read.races.length, "race")} read</span>}
					</span>
					<ChevronDown className={`h-4 w-4 shrink-0 text-gray-400 transition ${open ? "rotate-180" : ""}`} aria-hidden="true" />
				</button>
			</h3>
			{open && (
				<div id={BODY_ID} className="flex flex-col gap-3">
					<p className="text-xs leading-relaxed text-gray-400">
						If you use{" "}
						<a href={UMADUMP_URL} target="_blank" rel="noreferrer" className="text-brand hover:text-brand/75">
							umadump
						</a>{" "}
						(a community tool we don&apos;t make, for the Steam version), its daemon mode writes a file for each race you run, in{" "}
						<code className="text-gray-300">race_replays/champions_race</code> inside the folder umadump ran from. Run as administrator,
						that&apos;s <code className="text-gray-300">C:\Windows\System32</code>. The files are read here, in your browser. Only your own
						umas&apos; places, running styles and why they lost, and the uma that won each race, are saved. Other players&apos; names and builds stay on your
						device.
					</p>

					<div
						onDragOver={(over) => {
							over.preventDefault()
							setDragging(true)
						}}
						onDragLeave={() => setDragging(false)}
						onDrop={drop}
						className={`flex flex-col items-center gap-2.5 rounded-xl border-2 border-dashed px-4 py-5 text-center text-sm ${
							dragging ? "border-brand text-gray-100" : "border-gray-600 text-gray-300"
						}`}
					>
						Drop the replay files or their folder here, or
						<span className="flex flex-wrap justify-center gap-2">
							<label className={`${ACTION_BUTTON} cursor-pointer`}>
								<FileUp className="h-4 w-4" aria-hidden="true" />
								Choose files
								<input type="file" multiple accept=".json,application/json" className="sr-only" onChange={(change) => void readFiles(change.target.files)} />
							</label>
							<label className={`${ACTION_BUTTON} cursor-pointer`}>
								<FolderOpen className="h-4 w-4" aria-hidden="true" />
								Choose the folder
								<input type="file" {...FOLDER_PICKER} className="sr-only" onChange={(change) => void readFiles(change.target.files)} />
							</label>
						</span>
				</div>

					{reading && <p className="text-sm text-gray-400" role="status">Reading the files…</p>}

					{problem && (
						<p className="text-sm text-highlight" role="alert">
							{problem}
						</p>
					)}

					{read && plan && (
						<section ref={previewRef} className="flex scroll-mb-20 flex-col gap-2" aria-label="What the replays fill">
							{read.races.length === 0 && read.otherAccounts > 0 ? null : read.races.length === 0 ? (
								<p className="text-sm text-highlight" role="alert">
									None of these files is a Champions Meeting race replay.
								</p>
							) : (
								<p className="text-sm text-gray-300">{plural(read.races.length, "CM race")} in the files.</p>
							)}
							<Preview groups={plan.groups} />
							<ul className="flex flex-col gap-0.5 text-xs text-gray-400">
								{plan.outside > 0 && <li>{plural(plan.outside, "race isn't", "races aren't")} from this CM&apos;s days, left out.</li>}
								{read.otherRaces > 0 && <li>{plural(read.otherRaces, "replay is", "replays are")} of another kind of race, left out.</li>}
								{read.otherAccounts > 0 && <li>{plural(read.otherAccounts, "race is", "races are")} from a different account, left out.</li>}
								{read.notReplays > 0 && <li>{plural(read.notReplays, "file isn't a race replay", "files aren't race replays")}, skipped.</li>}
							</ul>
							<p className="text-xs text-gray-400">
								Races are grouped by when each file was written: five to a ticket, or a new ticket when your three change. Each group
								goes to the ticket you logged that matches it, or else the next free one. Anything you already logged stays as you
								logged it. The replays only add what&apos;s missing.
							</p>
						</section>
					)}

					{/* Nothing to save or clear until files are read. */}
					{read && (
						<div className="flex justify-end gap-2">
							<button type="button" className={ACTION_BUTTON} onClick={onClear}>
								Clear
							</button>
							<button type="button" className={PRIMARY_BUTTON} disabled={saving.length === 0} onClick={save}>
								{/* Mock 06's label: the races the save writes. */}
								{savedRaces > 1 ? `Save ${savedRaces} races` : "Save"}
							</button>
						</div>
					)}
				</div>
			)}
		</section>
	)
}

/**
 * Every file in what was dropped: files as they are, and a folder walked
 * through its entries (umadump's whole folder works; what isn't a replay is
 * counted and skipped). The entries are read synchronously, while the drop
 * event lasts; each file keeps its own modified time.
 */
function droppedFiles(transfer: DataTransfer): Promise<File[]> {
	const entries = Array.from(transfer.items)
		.map((item) => item.webkitGetAsEntry?.() ?? null)
		.filter((entry): entry is FileSystemEntry => entry !== null)
	if (entries.length === 0) return Promise.resolve(Array.from(transfer.files))
	const files: File[] = []
	const walk = async (entry: FileSystemEntry): Promise<void> => {
		if (entry.isFile) {
			files.push(await new Promise<File>((resolve, reject) => (entry as FileSystemFileEntry).file(resolve, reject)))
		} else if (entry.isDirectory) {
			const reader = (entry as FileSystemDirectoryEntry).createReader()
			// readEntries hands a folder over in batches; an empty one is the end.
			for (;;) {
				const batch = await new Promise<FileSystemEntry[]>((resolve, reject) => reader.readEntries(resolve, reject))
				if (batch.length === 0) break
				for (const child of batch) await walk(child)
			}
		}
	}
	return entries.reduce((chain, entry) => chain.then(() => walk(entry)), Promise.resolve()).then(() => files)
}

/** Per day: each group's ticket and what saving does there. */
function Preview({ groups }: { groups: PlannedGroup[] }) {
	const days = [...new Set(groups.map((group) => group.day))]
	return (
		<div className="flex flex-col gap-2">
			{days.map((day) => {
				const inDay = groups.filter((group) => group.day === day)
				const races = inDay.reduce((sum, group) => sum + group.races.length, 0)
				return (
					<div key={day} className="rounded-lg border border-edge bg-gray-900/40 px-3 py-2">
						<div className="text-xs font-semibold text-gray-100">
							{day === "final" ? "Finals" : `Day ${day}`}: {plural(races, "race")}
						</div>
						<ul className="mt-1 flex flex-col gap-0.5 text-xs">
							{inDay.map((group, index) => (
								<li key={index} className={group.outcome.status === "mismatch" ? "text-highlight" : "text-gray-300"}>
									{slotName(group)} · {plural(group.races.length, "race")} · {outcomeText(group)}
								</li>
							))}
						</ul>
					</div>
				)
			})}
		</div>
	)
}

function slotName(group: PlannedGroup): string {
	if (!group.slot) return "No ticket left"
	return group.slot.stage === "final" ? "Finals" : `Ticket ${group.slot.ticket}`
}

function outcomeText({ outcome }: PlannedGroup): string {
	switch (outcome.status) {
		case "new":
			return "new"
		case "same":
			return "nothing to add"
		case "mismatch":
			return `left out: ${outcome.reason}`
		case "fill": {
			const parts = [
				outcome.added > 0 && `${plural(outcome.added, "race")} added`,
				outcome.placed > 0 && `places on ${plural(outcome.placed, "race")}`,
				outcome.named > 0 && `who won ${plural(outcome.named, "loss", "losses")}`,
			].filter(Boolean)
			return parts.join(", ")
		}
	}
}
