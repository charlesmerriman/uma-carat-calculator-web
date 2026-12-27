/**
 * "Import from the game": read umadump's files in the browser, preview them,
 * save. Any of them at once, each recognised by its shape, never by its name
 * (utils/gameImport):
 *
 *   trained_chara_data.json   veterans      (umadumpVeterans.ts)
 *   card_data.json            umas owned    (umadumpRoster.ts)
 *   support_card_data.json    cards owned   (umadumpRoster.ts)
 *   gacha_history.json        pulls         (umadumpGacha.ts)
 *   TT-<date>_<time>.json     a Team Trials match (umadumpTeamTrials.ts),
 *                             while the planner is open to the account
 *
 * An inline panel on the Collection page, like the add form. Everything the
 * first three say is sent, the player's own game account id and memos included;
 * other players' account ids are stripped first (owner, 2026-10-26).
 *
 * Veterans: the preview ticks every one, newest first, borrowed ones marked,
 * and saving REPLACES the last import (one imported before and unticked now is
 * removed, unless a logged CM run uses her). Umas and cards: each file REPLACES
 * that list, hand edits included, and what the file lacks is removed (owner,
 * 2026-10-26: "if it doesn't exist in the file, it doesn't exist"); a list with
 * no file is left alone. The panel says both before Save. No limit on how many
 * an account keeps.
 *
 * FILLED FROM THE FOLDER (`fromFolder`): the umadump watch's "Review" opens the
 * same preview on the watched folder's three files, where a veteran left unticked
 * in the last import starts unticked. While the watch is on, Save remembers the
 * ones left out, whichever way the files came: a save by itself must not bring
 * them back (services/umadumpWatch/watchStore.ts, `noteImport`).
 *
 * ANOTHER GAME ACCOUNT'S FILES (notes/umadump-watch-plan.md, "A second game
 * account"). The API refuses them (409); the panel then asks the watch's last two
 * questions (OverwriteQuestions.tsx) and sends them again as an overwrite. All
 * three files are needed for that, or half of the account before would stay.
 * Files of two accounts are never sent, and a uma file that lacks an outfit the
 * veterans were trained in is left out: it names no account.
 *
 * PULLS (pulls/PullsPreview.tsx) are added, never replaced: a file read twice
 * changes nothing. A record the player typed stays, and isn't sent for, unless they
 * switch that banner to the file. The file doesn't say whose it is, so with the
 * others it goes after them: a refusal stops it too, and an overwrite adds no
 * pulls to the account before's. One history at a time.
 *
 * The files are parsed, and the requests packed, in a worker: the veteran
 * file is megabytes (services/collectionWorker.ts).
 *
 * A match file is not kept on the account. It sets the Team Trials Current
 * lineup (services/trialsMatchImport.ts), AFTER the veterans are saved so its
 * runners are found among them; with several picked, the newest one does.
 */

import { useEffect, useEffectEvent, useRef, useState } from "react"
import { useQueryClient } from "@tanstack/react-query"
import { toast } from "sonner"
import { FileUp, Loader2 } from "lucide-react"
import { useAccount } from "../../services/AuthContext"
import { trainedUmaKeys, useImportVeterans } from "../../services/trainedUmaQueries"
import { fillLineupFromMatch, type PickedMatchFile } from "../../services/trialsMatchImport"
import { isDifferentAccount } from "../../services/importRefusal"
import { rosterKeys, useImportRoster } from "../../services/rosterQueries"
import { gameGachasQuery, importPulls, pullRecordKeys, pullRecordsQuery } from "../../services/pullRecordQueries"
import { failureText } from "../../services/galleryQueries"
import { NOT_READ, openCollectionWork, type CollectionWork } from "../../services/collectionWorker"
import { COLLECTION_FILES, collectionFiles } from "../../services/replayFolder"
import { tellTabs } from "../../services/umadumpWatch/tabs"
import { markPulls, noteImport, watchSnapshot } from "../../services/umadumpWatch/watchStore"
import { umasFit } from "../../utils/gameImport/gameAccount"
import { gameIdsOf } from "../../utils/gameImport/gameIds"
import { pullIdsOf } from "../../utils/gameImport/umadumpGacha"
import type { FileReport, PackedBody, PullsReport } from "../../utils/gameImport/collectionWork"
import type { ExportKind } from "../../utils/gameImport/umadumpRoster"
import { UMADUMP_URL } from "../../utils/gameImport/umadumpLink"
import { isTeamTrialsMatch, matchFileTime } from "../../utils/gameImport/umadumpTeamTrials"
import { matchPlayedText } from "../../utils/teamTrialsMatch"
import { typedRecords } from "../../utils/pullHistory"
import { statLine } from "../../utils/trainedUmas"
import type { GameGacha, PullRecord } from "../../types/pullRecord"
import type { TrainedUma } from "../../types/trainedUma"
import { useTeamTrialsOpen } from "../pvp/pvpTabs"
import { ACTION_BUTTON, PRIMARY_BUTTON } from "../pvp/gallery/galleryStyles"
import { OverwriteQuestions } from "../umadump/OverwriteQuestions"
import type { PvpCatalogueIndex } from "../../hooks/usePvpCatalogue"
import { PullsPreview } from "./pulls/PullsPreview"

type Report<Kind extends ExportKind> = Extract<FileReport, { kind: Kind }>

/** What the chosen files held, by kind; a kind is absent until its file is chosen. */
interface ReadFiles {
	veterans?: Report<"veterans">
	umas?: Report<"umas">
	supportCards?: Report<"support_cards">
	/** A gacha history, with the banner list and the records it was read against. */
	pulls?: PullsReport & { leftOut: number; gachas: GameGacha[]; records: PullRecord[] }
	/** The newest Team Trials match among the files, when there is one. */
	match?: PickedMatchFile
	/** One sentence per file this doesn't read. */
	problems: string[]
	/** The veteran file and the card file name two game accounts: nothing is sent. */
	mixed: boolean
	/** They came from the watched folder, not from a pick. */
	review: boolean
}

/** Said when the API gave no reason of its own. */
const UNSAVED = "The import wasn't saved."
const HALF = "Only your veterans were overwritten."
const PULLS_UNSAVED = "Your pulls weren't saved."
const OTHER_PULLS = "Pulls: not added, since the ones here are your other account's. Start over on the Pulls tab first."

const plural = (count: number, one: string, many: string) => `${count} ${count === 1 ? one : many}`

export function ImportPanel({ index, fromFolder = false, onDone }: {
	index: PvpCatalogueIndex
	/** Open already filled from the folder the umadump watch keeps (its "Review"). */
	fromFolder?: boolean
	onDone: () => void
}) {
	const saveVeterans = useImportVeterans()
	const saveRoster = useImportRoster()
	const [read, setRead] = useState<ReadFiles>({ problems: [], mixed: false, review: false })
	const [filling, setFilling] = useState(fromFolder)
	const [ticked, setTicked] = useState<Set<number>>(new Set())
	/** Typed banners the player switched to the file. */
	const [useFile, setUseFile] = useState<Set<number>>(new Set())
	const [saving, setSaving] = useState(false)
	/** Why the pulls or the match's lineup weren't saved. */
	const [otherError, setOtherError] = useState("")
	/** The API said these are another game account's: asking whether to overwrite. */
	const [asking, setAsking] = useState(false)
	/** They said yes, for these files: a Save tried again overwrites too. "half": the veterans went through before something failed. */
	const [overwrite, setOverwrite] = useState<false | "yes" | "half">(false)
	const client = useQueryClient()
	const { account } = useAccount()
	// A match file is read only for an account the Team Trials planner is open to (every one, since it opened).
	const teamTrialsOpen = useTeamTrialsOpen()

	// The files are read, and the import packed, off the page (services/collectionWorker.ts).
	const workRef = useRef<CollectionWork | null>(null)
	const startWork = (): CollectionWork => {
		workRef.current?.close()
		return (workRef.current = openCollectionWork())
	}

	const open = async (files: File[], review: boolean) => {
		if (files.length === 0) return
		// A new worker each time: what an earlier pick held is not saved with this one.
		const work = startWork()
		const next: ReadFiles = { problems: [], mixed: false, review }
		try {
			await work.know(gameIdsOf(index.catalogue))
			for (const file of files) {
				const report = await work.read(file, review ? COLLECTION_FILES[file.name as keyof typeof COLLECTION_FILES] : undefined)
				if (report.kind === "veterans") next.veterans = report
				else if (report.kind === "umas") next.umas = report
				else if (report.kind === "support_cards") next.supportCards = report
				else if (report.kind === "pulls") {
					if (next.pulls) next.problems.push(`${file.name}: one gacha history at a time.`)
					else next.pulls = { ...(await readPulls(work)), leftOut: report.leftOut }
				} else if (!report.whole) next.problems.push(`${file.name} couldn't be read. It may have been cut short.`)
				else if (report.error) next.problems.push(`${file.name}: ${report.error}`)
				else if (!(await readMatch(file, next))) {
					next.problems.push(
						`${file.name} isn't one of the files this reads. Pick trained_chara_data.json, card_data.json, support_card_data.json or gacha_history.json.`
					)
				}
			}
			next.mixed = new Set([...(next.veterans?.accounts ?? []), ...(next.supportCards?.accounts ?? [])]).size > 1
			if (next.mixed) next.problems.push("These files are from two different accounts.")
			else if (!umasFit(next.veterans, next.umas)) {
				delete next.umas
				next.problems.push("card_data.json doesn't match your veterans, so it's left out.")
			}
		} catch {
			next.problems.push(NOT_READ)
		}
		// Others were picked while these were read, or the panel closed.
		if (workRef.current !== work) return
		const unticked = new Set(review ? watchSnapshot().collection.unticked : [])
		setRead(next)
		setOverwrite(false)
		setUseFile(new Set())
		setTicked(new Set((next.veterans?.veterans ?? []).map((veteran) => veteran.import_key).filter((key) => !unticked.has(key))))
	}

	/** The gacha history the worker just read, against the banners and the records as they are now. */
	const readPulls = async (work: CollectionWork) => {
		const [gachas, records] = await Promise.all([client.fetchQuery(gameGachasQuery), client.fetchQuery({ ...pullRecordsQuery, staleTime: 0 })])
		await work.knowPulls(pullIdsOf(index.catalogue, gachas))
		return { ...(await work.pulls()), gachas, records }
	}

	/** Whether the file is a Team Trials match, kept when it is the newest of those picked: the team as it is now. */
	const readMatch = async (file: File, next: ReadFiles): Promise<boolean> => {
		if (!teamTrialsOpen) return false
		const json: unknown = JSON.parse(await file.text())
		if (!isTeamTrialsMatch(json)) return false
		const playedAt = matchFileTime(file.name, file.lastModified)
		if (!next.match || playedAt > next.match.playedAt) next.match = { name: file.name, playedAt, json }
		return true
	}

	// The watch's Review: filled from its folder as the panel opens.
	const fill = useEffectEvent(async (files: File[]) => {
		await open(files, true)
		setFilling(false)
	})
	useEffect(() => {
		let left = false
		const { folder } = watchSnapshot()
		if (fromFolder) void (folder ? collectionFiles(folder) : Promise.resolve([])).then((files) => (left ? undefined : fill(files)))
		return () => {
			left = true
			workRef.current?.close()
			workRef.current = null
		}
	}, [fromFolder])

	const toggle = (key: number) =>
		setTicked((current) => {
			const next = new Set(current)
			if (next.has(key)) next.delete(key)
			else next.add(key)
			return next
		})

	const typedKept = read.pulls ? typedRecords(read.pulls.records).flatMap(({ gacha }) => (gacha !== null && !useFile.has(gacha) ? [gacha] : [])) : []
	const hasSomething = Boolean(read.veterans || read.umas || read.supportCards || read.match || read.pulls?.banners.some(({ gacha }) => !typedKept.includes(gacha)))

	/** Veterans first, then the roster, then the pulls; each says how it went in one toast. */
	const submit = async (replace: boolean) => {
		setSaving(true)
		setOtherError("")
		saveVeterans.reset()
		saveRoster.reset()
		const lines: string[] = []
		try {
			// The Collection after this import: what a match file's runners are looked up in.
			let collection = client.getQueryData<TrainedUma[]>(trainedUmaKeys.all) ?? []
			const work = workRef.current
			if (read.veterans && work) {
				const unticked = read.veterans.veterans.map((veteran) => veteran.import_key).filter((key) => !ticked.has(key))
				const outcome = await saveVeterans.mutateAsync((await work.packVeterans(unticked, replace)) as PackedBody)
				collection = outcome.veterans
				if (replace) setOverwrite("half")
				noteImport({ ticked, unticked, saved: read.review ? { veterans: read.veterans.key } : undefined, replaced: replace })
				tellTabs({ kind: "saved", keys: [trainedUmaKeys.all] })
				const parts = [
					outcome.created && `${outcome.created} added`,
					outcome.updated && `${outcome.updated} updated`,
					outcome.removed && `${outcome.removed} removed`,
					outcome.kept && `${outcome.kept} kept for your CM runs`,
				].filter(Boolean)
				lines.push(`Veterans: ${parts.length ? parts.join(", ") : "no change"}.`)
			}
			if ((read.umas || read.supportCards) && work) {
				// Only the lists with a file: a list left out is not replaced.
				const outcome = await saveRoster.mutateAsync((await work.packRoster({ replace, only: [...(read.umas ? ["umas" as const] : []), ...(read.supportCards ? ["support_cards" as const] : [])] })) as PackedBody)
				if (read.review) noteImport({ saved: { umas: read.umas?.key, support_cards: read.supportCards?.key } })
				tellTabs({ kind: "saved", keys: [rosterKeys.all] })
				for (const [label, counts] of [
					["Umas", outcome.umas],
					["Support cards", outcome.support_cards],
				] as const) {
					if (!counts) continue
					const parts = [
						counts.added && `${counts.added} added`,
						counts.updated && `${counts.updated} updated`,
						counts.removed && `${counts.removed} removed`,
					].filter(Boolean)
					lines.push(`${label}: ${parts.length ? parts.join(", ") : "no change"}.`)
				}
			}
			const fromFile = read.pulls?.records.some((record) => record.source === "file")
			if (read.pulls && fromFile && (replace || watchSnapshot().pulls.replaced)) {
				if (!read.veterans && !read.umas && !read.supportCards && !read.match) {
					setOtherError(OTHER_PULLS)
					return
				}
				lines.push(OTHER_PULLS)
			} else if (read.pulls && work) {
				const { banners, records } = await importPulls(await work.packPulls({ useFile: [...useFile], without: typedKept }))
				if (banners.length > 0) client.setQueryData<PullRecord[]>(pullRecordKeys.all, records)
				tellTabs({ kind: "saved", keys: [pullRecordKeys.all] })
				// The first pulls from a file since any overwrite: this account's, so the watch may add to them.
				if (!fromFile) markPulls((marks) => ({ ...marks, replaced: false }))
				const updated = banners.filter((banner) => banner.new > 0).length
				lines.push(`Pulls: ${updated ? `${plural(updated, "banner", "banners")} updated` : "no change"}.`)
			}
			if (read.match && account) {
				// Last, so the veterans it names are already in the Collection.
				const filled = await fillLineupFromMatch({ client, owner: account.username, file: read.match, umas: index.catalogue.umas, veterans: collection })
				lines.push(filled.ok ? `Team Trials: lineup filled from your match of ${matchPlayedText(filled.playedAt)}.` : `Team Trials: ${filled.error}`)
			}
			toast.success("Imported from the game.", { description: lines.join(" ") })
			onDone()
		} catch (failure) {
			if (isDifferentAccount(failure)) {
				saveVeterans.reset()
				saveRoster.reset()
				if (read.veterans && read.umas && read.supportCards) setAsking(true)
				else setOtherError("These files are from a different account. To overwrite your Collection, choose all three.")
				return
			}
			// A veteran or roster mutation's error is shown below the preview. These two have no mutation to hold it.
			setOtherError(failureText(failure, read.pulls ? PULLS_UNSAVED : "Your Team Trials lineup wasn't saved."))
		} finally {
			setSaving(false)
		}
	}

	const error = saveVeterans.error ?? saveRoster.error
	const reason = failureText(error, UNSAVED)
	// "half" already says what wasn't saved: only the API's own reason is added.
	const failure = overwrite !== "half" ? reason : reason === UNSAVED ? HALF : `${HALF} ${reason}`

	return (
		<section className="card-panel flex flex-col gap-3 p-4" aria-label="Import from the game">
			<h3 className="text-sm font-semibold text-gray-100">Import from the game</h3>
			<p className="text-xs text-gray-400">
				Pick the files that{" "}
				<a href={UMADUMP_URL} target="_blank" rel="noreferrer" className="text-brand hover:text-brand/75">
					umadump
				</a>{" "}
				wrote (a community tool we don&apos;t make, for the Steam version): <code className="text-gray-300">trained_chara_data.json</code>{" "}
				for veterans, <code className="text-gray-300">card_data.json</code> for your umas,{" "}
				<code className="text-gray-300">support_card_data.json</code> for your cards, <code className="text-gray-300">gacha_history.json</code> in
				the <code className="text-gray-300">gacha_history</code> folder for your pulls. One or more.{" "}
				{teamTrialsOpen && (
					<>
						A Team Trials match file can go in with them and sets your Team Trials lineup. Those are in umadump&apos;s{" "}
						<code className="text-gray-300">race_replays\team_stadium</code> folder, named TT and the date. If umadump runs as
						administrator, both folders are under <code className="text-gray-300">C:\Windows\System32</code>, away from your veteran
						file.{" "}
					</>
				)}
				The files are read here, in
				your browser. Everything the first three say is kept on your account, your memos and game account id included. Other
				players&apos; account ids are removed before anything is sent.
			</p>

			<label className={`${ACTION_BUTTON} w-fit cursor-pointer`}>
				<FileUp className="h-4 w-4" aria-hidden="true" />
				Choose the files
				<input
					type="file"
					multiple
					accept=".json,application/json"
					disabled={saving}
					className="sr-only"
					onChange={(change) => void open(Array.from(change.target.files ?? []), false)}
				/>
			</label>

			{filling && (
				<p role="status" aria-label="Loading">
					<Loader2 className="h-4 w-4 animate-spin text-gray-400" aria-hidden="true" />
				</p>
			)}

			{read.problems.map((problem) => (
				<p key={problem} className="text-sm text-highlight" role="alert">
					{problem}
				</p>
			))}

			{read.veterans && (
				<section className="flex flex-col gap-2" aria-label="Veterans in the files">
					<p className="text-sm text-gray-300">{plural(read.veterans.veterans.length, "veteran", "veterans")} in the file.</p>
					{(read.veterans.unknownUmas > 0 || read.veterans.unknownSkills > 0) && (
						<p className="text-xs text-gray-400">
							{[
								read.veterans.unknownUmas > 0 && `${plural(read.veterans.unknownUmas, "uma", "umas")} the site doesn't have yet, left out`,
								read.veterans.unknownSkills > 0 && `${plural(read.veterans.unknownSkills, "skill", "skills")} the site doesn't know yet, left off`,
							]
								.filter(Boolean)
								.join(". ")}
							.
						</p>
					)}
					<ul className="flex max-h-80 flex-col gap-1 overflow-y-auto pr-1">
						{read.veterans.veterans.map((veteran) => {
							const uma = index.umasById.get(veteran.uma)
							return (
								<li key={veteran.import_key}>
									<label className="flex items-center gap-2 rounded-md px-1 py-0.5 text-sm text-gray-200 hover:bg-gray-800">
										<input type="checkbox" checked={ticked.has(veteran.import_key)} onChange={() => toggle(veteran.import_key)} />
										<span className="min-w-0 flex-1 truncate">
											{uma?.name ?? "Unknown uma"}
											{veteran.borrowed && <span className="ml-1.5 text-[10px] uppercase tracking-wide text-gray-500">Borrowed</span>}
										</span>
										<span className="text-xs text-gray-400">{statLine(veteran)}</span>
										<span className="w-16 text-right text-xs text-gray-500">{plural(veteran.skillCount, "skill", "skills")}</span>
									</label>
								</li>
							)
						})}
					</ul>
					<p className="text-xs text-gray-400">
						Saving replaces your last veteran import. A veteran you imported before and don&apos;t tick now is removed, unless a CM
						run you logged used her. Veterans you added by hand stay.
					</p>
				</section>
			)}

			{(read.umas || read.supportCards) && (
				<section className="flex flex-col gap-1 text-sm text-gray-300" aria-label="Umas and cards in the files">
					{read.umas && (
						<p>
							{plural(read.umas.count, "uma", "umas")} you own.
							{read.umas.unknown > 0 && ` ${plural(read.umas.unknown, "is", "are")} not on the site yet, left out.`}
						</p>
					)}
					{read.supportCards && (
						<p>
							{plural(read.supportCards.count, "support card", "support cards")} you own, {read.supportCards.maxed} at MLB.
							{read.supportCards.unknown > 0 && ` ${plural(read.supportCards.unknown, "is", "are")} not on the site yet, left out.`}
						</p>
					)}
					<p className="text-xs text-gray-400">
						Saving replaces {read.umas && read.supportCards ? "both lists" : read.umas ? "your umas list" : "your support cards list"} with
						the file, including anything you set by hand. Anything not in the file is removed. You can edit after.
					</p>
				</section>
			)}

			{read.pulls && (
				<PullsPreview
					report={read.pulls}
					umas={index.catalogue.umas}
					cards={index.catalogue.support_cards}
					gachas={read.pulls.gachas}
					records={read.pulls.records}
					useFile={useFile}
					onUseFile={(gacha, use) =>
						setUseFile((current) => {
							const next = new Set(current)
							if (use) next.add(gacha)
							else next.delete(gacha)
							return next
						})
					}
				/>
			)}

			{read.match && (
				<section className="flex flex-col gap-1 text-sm text-gray-300" aria-label="Team Trials match in the files">
					<p>A Team Trials match, played {matchPlayedText(read.match.playedAt)}.</p>
					<p className="text-xs text-gray-400">
						Saving sets your Team Trials current lineup to this team. The Team Trials page can undo it. The match itself is not kept
						on your account.
					</p>
				</section>
			)}

			{error ? (
				<p className="text-sm text-highlight" role="alert">
					{failure}
				</p>
			) : (
				otherError && (
					<p className="text-sm text-highlight" role="alert">
						{otherError}
					</p>
				)
			)}
			<div className="flex justify-end gap-2">
				<button type="button" className={ACTION_BUTTON} onClick={onDone}>
					Cancel
				</button>
				<button type="button" className={PRIMARY_BUTTON} disabled={!hasSomething || read.mixed || saving} onClick={() => void submit(overwrite !== false)}>
					{saving && <Loader2 className="h-4 w-4 animate-spin" />}
					Save
				</button>
			</div>
			{asking && (
				<OverwriteQuestions
					onBack={() => setAsking(false)}
					onOverwrite={() => {
						setAsking(false)
						setOverwrite("yes")
						void submit(true)
					}}
				/>
			)}
		</section>
	)
}
