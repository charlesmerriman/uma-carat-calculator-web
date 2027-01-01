/**
 * "Read a match file": one of umadump's Team Trials match files, read here in
 * the browser (utils/gameImport/umadumpTeamTrials.ts). The window shows what
 * the file says about the player's own side and offers three things, each a
 * tick box, all on to start:
 *
 *   set the Current lineup to this team   (a runner not in the Collection
 *                                          becomes a plan)
 *   add the match to the Weekly log       (stores it on the account; off when
 *                                          the match is saved already)
 *   use it for Train next                 (the review, kept on this device)
 *
 * The window only reads and asks. What each tick DOES is the caller's
 * (TrialsPlanner `applyMatch`), so the Collection's import can do the first
 * without this window.
 *
 * With a folder already picked (the one the site watches,
 * services/umadumpWatch/) the newest match in its `team_stadium` folder is
 * one press away, no second picker, and so is every match newer than the
 * newest the account stored.
 *
 * SEVERAL FILES AT ONCE (notes/team-trials-plan-2.md, PR 8). One file keeps
 * the view above. Two or more show a short list instead, and one Save stores
 * them all (`onSaveMany`); a batch never touches the lineup. A batch skips a
 * file whose name has no umadump stamp: the stamp is the match's address on
 * the account, and a file's modified time changes when it is copied.
 *
 * "Already saved" is the server's list of stored matches, or the device's
 * list of matches it logged before matches were stored (either one).
 */

import { useEffect, useId, useMemo, useState } from "react"
import { useQueryClient } from "@tanstack/react-query"
import { Check, FileUp, FolderOpen, FolderSync } from "lucide-react"
import { OguriLoading } from "../OguriLoading"
import { failureText } from "../../services/galleryQueries"
import { knownAccountId } from "../../services/gameAccount"
import { canWatchFolder, folderPermission, listReplayFiles, teamStadiumFolderOf, type DirectoryHandle } from "../../services/replayFolder"
import { watchSnapshot } from "../../services/umadumpWatch/watchStore"
import type { StoredMatch, TeamTrialsRules, TrialsWeeksPayload } from "../../types/teamTrials"
import { formatDate } from "../../utils/dateFormat"
import { hasMatchStamp, isTeamTrialsMatch, matchFileTime, readTeamTrialsMatch, type TrialsMatch } from "../../utils/gameImport/umadumpTeamTrials"
import { knownRunners, lineupFromMatch, matchPlayedText, ordinal, veteranOf, type MatchBook } from "../../utils/teamTrialsMatch"
import { TRIALS_RACES, formatPoints } from "../../utils/teamTrialsRating"
import { RACES_PER_MATCH, weekStart } from "../../utils/teamTrialsWeeks"
import { Chip, GameButton, GameWindow } from "./gamePieces"
import { RoundPortrait } from "./RoundPortrait"
import { useAddsUpCode } from "./useAddsUp"

/** What the player ticked, with the match it is about. */
export interface MatchChoice {
	match: TrialsMatch
	lineup: boolean
	log: boolean
	review: boolean
}

interface ReadFile {
	name: string
	match: TrialsMatch
}

/** Why the files of a batch that were not read were skipped, by count. */
interface Skipped {
	notJson: number
	notMatch: number
	notTheirs: number
	/** Of another game account than the Collection's. */
	otherAccount: number
	noStamp: number
	/** A second file of a match already in the batch (a copy): the API refuses one `played_at` twice. */
	twice: number
}

interface Batch {
	/** Newest first, one per moment. */
	matches: TrialsMatch[]
	skipped: Skipped
}

const plural = (count: number, one: string, many: string) => (count === 1 ? one : many)

/** "Skipped 3 files: 1 not JSON, 2 not match files." Empty when nothing was skipped. */
function skippedText(skipped: Skipped): string {
	const parts = [
		skipped.notJson > 0 && `${skipped.notJson} not JSON`,
		skipped.notMatch > 0 && `${skipped.notMatch} not ${plural(skipped.notMatch, "a match file", "match files")}`,
		skipped.notTheirs > 0 && `${skipped.notTheirs} with none of your veterans`,
		skipped.otherAccount > 0 && `${skipped.otherAccount} from a different account`,
		skipped.noStamp > 0 && `${skipped.noStamp} with no date in the name`,
		skipped.twice > 0 && `${skipped.twice} read twice`,
	].filter(Boolean)
	const total = skipped.notJson + skipped.notMatch + skipped.notTheirs + skipped.otherAccount + skipped.noStamp + skipped.twice
	return total > 0 ? `Skipped ${total} ${plural(total, "file", "files")}: ${parts.join(", ")}.` : ""
}

export function MatchFileWindow({ rules, book, log, logged, stored, saving, onSave, onSaveMany, onClose }: {
	/** The game's score table: the match's Victory line reads its points from it. */
	rules: TeamTrialsRules
	book: MatchBook
	/** The Weekly log as loaded, to say what adding the match would do. Null while it loads. */
	log: TrialsWeeksPayload | null
	/** The matches this device logged before the account stored matches, by when they were played. */
	logged: number[]
	/** The account's stored matches; undefined while they load. */
	stored: StoredMatch[] | undefined
	saving: boolean
	onSave: (choice: MatchChoice) => void
	/** Store every match of a batch. */
	onSaveMany: (matches: TrialsMatch[]) => void
	onClose: () => void
}) {
	const client = useQueryClient()
	useAddsUpCode()
	const [file, setFile] = useState<ReadFile | null>(null)
	const [batch, setBatch] = useState<Batch | null>(null)
	const [reading, setReading] = useState(false)
	const [problem, setProblem] = useState("")
	// `log` stays null until the player touches it, and while null the tick
	// follows whether the match is saved already: the stored list can land
	// after the file is read.
	const [ticks, setTicks] = useState<{ lineup: boolean; log: boolean | null; review: boolean }>({ lineup: true, log: null, review: true })
	// The folder the site watches (services/umadumpWatch/), when this browser kept its permission.
	const [folder, setFolder] = useState<DirectoryHandle | null>(null)
	const inputId = useId()

	// Every match the account or this device has, by when it was played (ms).
	const savedAt = useMemo(
		() => new Set([...logged, ...(stored ?? []).map((match) => new Date(match.played_at).getTime())]),
		[logged, stored]
	)

	useEffect(() => {
		let live = true
		const { folder: watched } = watchSnapshot()
		if (!canWatchFolder() || !watched) return
		void folderPermission(watched).then((permission) => {
			if (live && permission === "granted") setFolder(watched)
		})
		return () => {
			live = false
		}
	}, [])

	const importKeys = new Set(book.veteransByKey.keys())

	/** Whose matches are the player's: their Collection's game account. Null, and the problem said, when it can't be read. */
	const readAccount = async (): Promise<{ id: number | null } | null> => {
		try {
			return { id: await knownAccountId(client) }
		} catch (error) {
			setProblem(failureText(error, "Your veterans didn't load."))
			return null
		}
	}

	const open = async (picked: File | undefined) => {
		if (!picked) return
		setProblem("")
		let json: unknown
		try {
			json = JSON.parse(await picked.text())
		} catch {
			setProblem(`${picked.name} isn't JSON.`)
			return
		}
		const known = await readAccount()
		if (!known) return
		const result = await readTeamTrialsMatch(json, importKeys, matchFileTime(picked.name, picked.lastModified), rules, known.id)
		if (!result.ok) {
			setProblem(result.error)
			return
		}
		setBatch(null)
		setFile({ name: picked.name, match: result.match })
		// A match saved already starts with the log tick off (`ticks.log` null follows that).
		setTicks({ lineup: true, log: null, review: true })
	}

	/** Read many files into one batch, each skipped one counted by why. */
	const openMany = async (files: File[]) => {
		setProblem("")
		setReading(true)
		const known = await readAccount()
		if (!known) return setReading(false)
		const skipped: Skipped = { notJson: 0, notMatch: 0, notTheirs: 0, otherAccount: 0, noStamp: 0, twice: 0 }
		const byMoment = new Map<number, TrialsMatch>()
		for (const picked of files) {
			let json: unknown
			try {
				json = JSON.parse(await picked.text())
			} catch {
				skipped.notJson += 1
				continue
			}
			if (!isTeamTrialsMatch(json)) {
				skipped.notMatch += 1
				continue
			}
			// No stamp, no stable address for the match (the header comment).
			if (!hasMatchStamp(picked.name)) {
				skipped.noStamp += 1
				continue
			}
			const result = await readTeamTrialsMatch(json, importKeys, matchFileTime(picked.name, picked.lastModified), rules, known.id)
			if (!result.ok) {
				if (result.notTheirs) skipped.notTheirs += 1
				else if (result.otherAccount) skipped.otherAccount += 1
				else skipped.notMatch += 1
				continue
			}
			if (byMoment.has(result.match.playedAt)) {
				skipped.twice += 1
				continue
			}
			byMoment.set(result.match.playedAt, result.match)
		}
		setReading(false)
		setFile(null)
		setBatch({ matches: [...byMoment.values()].sort((a, b) => b.playedAt - a.playedAt), skipped })
	}

	/** The `team_stadium` folder's match files, or null (and the problem said) when there are none. */
	const folderFiles = async (): Promise<File[] | null> => {
		if (!folder) return null
		setProblem("")
		const matches = await teamStadiumFolderOf(folder)
		const files = matches ? await listReplayFiles(matches).catch(() => []) : []
		if (files.length === 0) {
			setProblem("No match files in your umadump folder. Choose the file instead.")
			return null
		}
		return files
	}

	const openNewest = async () => {
		const files = await folderFiles()
		if (!files) return
		const newest = files.reduce((best, each) => (matchFileTime(each.name, each.lastModified) > matchFileTime(best.name, best.lastModified) ? each : best))
		await open(newest)
	}

	/** Every file newer than the newest stored match, or all of them when none is stored. */
	const openAllNew = async () => {
		if (!stored) return
		const files = await folderFiles()
		if (!files) return
		const newestStored = stored.reduce((newest, match) => Math.max(newest, new Date(match.played_at).getTime()), -Infinity)
		// A file with no stamp has no stable time to compare: it goes through, and openMany counts it as skipped.
		const fresh = files.filter((each) => !hasMatchStamp(each.name) || matchFileTime(each.name, each.lastModified) > newestStored)
		if (fresh.length === 0) {
			setProblem("No new match files in your umadump folder.")
			return
		}
		await openMany(fresh)
	}

	const choose = (
		<>
			<label htmlFor={inputId} className="g-btn g-btn--go g-btn--sm">
				<FileUp aria-hidden="true" />
				<span>Choose a match file</span>
			</label>
			{folder && (
				<>
					<GameButton icon={FolderOpen} small disabled={reading} onClick={() => void openNewest()}>
						Newest in my umadump folder
					</GameButton>
					{/* Waits for the stored list: without it "newer than the newest stored" would read the whole folder. */}
					<GameButton icon={FolderSync} small disabled={reading || !stored} onClick={() => void openAllNew()}>
						All new matches
					</GameButton>
				</>
			)}
		</>
	)
	const input = (
		<input
			id={inputId}
			type="file"
			accept=".json,application/json"
			multiple
			className="sr-only"
			onChange={(change) => {
				// Copied first: clearing the input empties its live FileList.
				const picked = Array.from(change.target.files ?? [])
				// The same file can be picked again after a fix.
				change.target.value = ""
				if (picked.length === 1) void open(picked[0])
				else if (picked.length > 1) void openMany(picked)
			}}
		/>
	)
	const problemLine = problem && (
		<p className="g-names" role="alert">
			{problem}
		</p>
	)
	const readingLine = reading && (
		<OguriLoading in="row" className="g-names">Reading the files…</OguriLoading>
	)

	if (batch) {
		const { matches } = batch
		const skippedLine = skippedText(batch.skipped)
		return (
			<GameWindow
				title="Read a Match File"
				wide
				onClose={onClose}
				foot={
					<>
						<GameButton onClick={onClose}>Cancel</GameButton>
						<GameButton icon={Check} go disabled={saving || reading || matches.length === 0} onClick={() => onSaveMany(matches)}>
							Save
						</GameButton>
					</>
				}
			>
				<div className="g-dialog__body g-mf">
					{input}
					<p className="g-file">
						<FileUp aria-hidden="true" />
						<span>
							{matches.length === 0 ? "No matches read." : `${matches.length} ${plural(matches.length, "match", "matches")} read`}
						</span>
						<label htmlFor={inputId} className="g-link">
							Choose other files
						</label>
					</p>
					{skippedLine && <p className="g-names">{skippedLine}</p>}
					{readingLine}
					{problemLine}
					{matches.length > 0 && (
						<div className="g-scroll g-card">
							<table className="g-table g-mf__batch">
								<thead>
									<tr>
										<th>Played</th>
										<th className="num">Points</th>
										<th className="num">Races won</th>
										<th>
											<span className="sr-only">Saved</span>
										</th>
									</tr>
								</thead>
								<tbody>
									{matches.map((match) => (
										<tr key={match.playedAt}>
											<th scope="row">{matchPlayedText(match.playedAt)}</th>
											<td className="num">{formatPoints(match.total)}</td>
											<td className="num">
												{match.won} of {RACES_PER_MATCH}
											</td>
											<td>{savedAt.has(match.playedAt) && <Chip tone="info">Already saved</Chip>}</td>
										</tr>
									))}
								</tbody>
							</table>
						</div>
					)}
				</div>
			</GameWindow>
		)
	}

	if (!file) {
		return (
			<GameWindow title="Read a Match File" onClose={onClose} foot={<GameButton onClick={onClose}>Cancel</GameButton>}>
				<div className="g-dialog__body g-mf">
					{input}
					<p className="g-names">
						A match file is one umadump wrote after a Team Trials match. They are in its <code>race_replays\team_stadium</code> folder,
						named TT and the date. If umadump runs as administrator, that folder is under <code>C:\Windows\System32</code>, away from
						your veteran file.
					</p>
					<div className="g-pick">{choose}</div>
					{readingLine}
					{problemLine}
				</div>
			</GameWindow>
		)
	}

	const { match } = file
	const { plans } = lineupFromMatch(match, book)
	const runners = match.races.reduce((count, race) => count + race.runners.length, 0)
	const week = weekStart(new Date(match.playedAt))
	const row = log?.weeks.find((entry) => entry.week_start === week)
	const alreadyLogged = savedAt.has(match.playedAt)
	const logTicked = ticks.log ?? !alreadyLogged
	const ticked = { lineup: ticks.lineup, log: logTicked, review: ticks.review }
	const weekText = log && week === log.this_week ? "this week" : `the week of ${formatDate(week)}`
	const logNote = alreadyLogged
		? "This match is already in your Weekly Log."
		: row && match.total <= row.best_score
			? `The best for ${weekText} stays ${formatPoints(row.best_score)}.`
			: `It becomes the best for ${weekText}: ${formatPoints(match.total)}.`
	const byKey = new Map(match.races.map((race) => [race.key, race]))
	const tick = (key: keyof typeof ticked, label: string, note: string) => (
		<label className="g-tick g-tick--row">
			<input type="checkbox" checked={ticked[key]} onChange={(change) => setTicks({ ...ticks, [key]: change.target.checked })} />
			<span>
				{label}
				{note && <small>{note}</small>}
			</span>
		</label>
	)

	return (
		<GameWindow
			title="Read a Match File"
			wide
			onClose={onClose}
			foot={
				<>
					<GameButton onClick={onClose}>Cancel</GameButton>
					<GameButton icon={Check} go disabled={saving || !(ticked.lineup || ticked.log || ticked.review)} onClick={() => onSave({ match, ...ticked })}>
						Save
					</GameButton>
				</>
			}
		>
			<div className="g-dialog__body g-mf">
				{input}
				<p className="g-file">
					<FileUp aria-hidden="true" />
					<code>{file.name}</code>
					<span>played {matchPlayedText(match.playedAt)}</span>
					<label htmlFor={inputId} className="g-link">
						Choose another
					</label>
				</p>
				{readingLine}
				{problemLine}
				<div className="g-split g-split--4">
					<div className="g-box">
						<small>Your points</small>
						<b>{formatPoints(match.total)}</b>
						{/* The race rows below don't hold Victory, so say where the rest of the total is. */}
						{match.victory > 0 && <small>Victory +{formatPoints(match.victory)}</small>}
					</div>
					<div className="g-box">
						<small>Races won</small>
						<b>
							{match.won} of {RACES_PER_MATCH}
						</b>
					</div>
					<div className="g-box">
						<small>Support bonus</small>
						<b>+{match.support / 100}%</b>
					</div>
					<div className="g-box">
						<small>In Collection</small>
						<b>
							{knownRunners(match, book)} of {runners}
						</b>
					</div>
				</div>
				<div className="g-scroll g-card">
					{/* The roles are spelled out because a narrow window lays these rows out as grids
					    (teamTrials.css, "The match file window"), and Safari drops a table's own
					    semantics once its parts change display. */}
					<table className="g-table g-mf__races" role="table">
						<thead role="rowgroup">
							<tr role="row">
								<th role="columnheader">Race</th>
								<th role="columnheader">Ace</th>
								<th role="columnheader">Slot 2</th>
								<th role="columnheader">Slot 3</th>
							</tr>
						</thead>
						<tbody role="rowgroup">
							{TRIALS_RACES.map((race) => {
								const played = byKey.get(race.key)
								if (!played) return null
								return (
									<tr key={race.key} role="row">
										<th scope="row" role="rowheader">
											{race.label}
											<small data-won={played.won ? "1" : "0"}>
												{played.won ? "WIN" : "LOSE"} · {formatPoints(played.total)}
											</small>
										</th>
										{played.runners.map((runner) => {
											const uma = book.umasByGameId.get(runner.card)
											return (
												<td key={runner.card} role="cell">
													<span className="g-runner">
														<RoundPortrait size="xs" src={uma?.portrait ?? uma?.image} trained={uma?.trained_icon} />
														<span>
															<b>{uma?.name ?? "Unknown uma"}</b>
															<small>
																{ordinal(runner.place)} · {formatPoints(runner.total)}
																{veteranOf(runner, book) ? "" : " · not in your Collection"}
															</small>
														</span>
													</span>
												</td>
											)
										})}
									</tr>
								)
							})}
						</tbody>
					</table>
				</div>
				{tick(
					"lineup",
					"Set my Current Lineup to this team",
					plans > 0
						? `${plans} of these runners ${plural(plans, "is", "are")} not in your Collection. ${plural(plans, "She is", "They are")} placed as ${plural(plans, "a plan", "plans")} and ${plural(plans, "counts", "count")} once you import your veterans again.`
						: ""
				)}
				{tick("log", "Add the match to the Weekly Log", logNote)}
				{tick("review", "Use it for Train Next", "Which skills fired, and who scored least.")}
			</div>
		</GameWindow>
	)
}
