/**
 * "Read a match file": one of umadump's Team Trials match files, read here in
 * the browser (utils/gameImport/umadumpTeamTrials.ts). The window shows what
 * the file says about the player's own side and offers three things, each a
 * tick box, all on to start:
 *
 *   set the Current lineup to this team   (a runner not in the Collection
 *                                          becomes a plan)
 *   add the match to the Weekly log       (off when this file was logged before)
 *   use it for Train next                 (the review, kept on this device)
 *
 * The window only reads and asks. What each tick DOES is the caller's
 * (TrialsPlanner `applyMatch`), so the Collection's import can do the first
 * without this window.
 *
 * With a folder already picked for CM Runs (services/replayFolder.ts) the
 * newest match in its `team_stadium` folder is one press away, no second
 * picker.
 */

import { useEffect, useId, useState } from "react"
import { Check, FileUp, FolderOpen } from "lucide-react"
import { canWatchFolder, folderPermission, listReplayFiles, savedFolder, teamStadiumFolderOf, type DirectoryHandle } from "../../services/replayFolder"
import type { TeamTrialsRules, TrialsWeeksPayload } from "../../types/teamTrials"
import { formatDate } from "../../utils/dateFormat"
import { matchFileTime, readTeamTrialsMatch, type TrialsMatch } from "../../utils/gameImport/umadumpTeamTrials"
import { knownRunners, lineupFromMatch, matchPlayedText, ordinal, veteranOf, type MatchBook } from "../../utils/teamTrialsMatch"
import { TRIALS_RACES, formatPoints } from "../../utils/teamTrialsRating"
import { RACES_PER_MATCH, weekStart } from "../../utils/teamTrialsWeeks"
import { GameButton, GameWindow } from "./gamePieces"
import { RoundPortrait } from "./RoundPortrait"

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

const plural = (count: number, one: string, many: string) => (count === 1 ? one : many)

export function MatchFileWindow({ rules, book, log, logged, saving, onSave, onClose }: {
	/** The game's score table: the match's Victory line reads its points from it. */
	rules: TeamTrialsRules
	book: MatchBook
	/** The Weekly log as loaded, to say what adding the match would do. Null while it loads. */
	log: TrialsWeeksPayload | null
	/** The matches this device already added to the log, by when they were played. */
	logged: number[]
	saving: boolean
	onSave: (choice: MatchChoice) => void
	onClose: () => void
}) {
	const [file, setFile] = useState<ReadFile | null>(null)
	const [problem, setProblem] = useState("")
	const [ticks, setTicks] = useState({ lineup: true, log: true, review: true })
	// The folder picked for CM Runs, when this browser kept its permission.
	const [folder, setFolder] = useState<DirectoryHandle | null>(null)
	const inputId = useId()

	useEffect(() => {
		let live = true
		if (!canWatchFolder()) return
		void (async () => {
			const saved = await savedFolder()
			if (saved && live && (await folderPermission(saved)) === "granted") setFolder(saved)
		})()
		return () => {
			live = false
		}
	}, [])

	const importKeys = new Set(book.veteransByKey.keys())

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
		const result = await readTeamTrialsMatch(json, importKeys, matchFileTime(picked.name, picked.lastModified), rules)
		if (!result.ok) {
			setProblem(result.error)
			return
		}
		setFile({ name: picked.name, match: result.match })
		// A match this device already logged starts with that tick off.
		setTicks({ lineup: true, log: !logged.includes(result.match.playedAt), review: true })
	}

	const openNewest = async () => {
		if (!folder) return
		setProblem("")
		const matches = await teamStadiumFolderOf(folder)
		const files = matches ? await listReplayFiles(matches).catch(() => []) : []
		if (files.length === 0) {
			setProblem("No match files in the folder you picked for CM Runs. Choose the file instead.")
			return
		}
		const newest = files.reduce((best, each) => (matchFileTime(each.name, each.lastModified) > matchFileTime(best.name, best.lastModified) ? each : best))
		await open(newest)
	}

	const choose = (
		<>
			<label htmlFor={inputId} className="g-btn g-btn--go g-btn--sm">
				<FileUp aria-hidden="true" />
				<span>Choose a match file</span>
			</label>
			{folder && (
				<GameButton icon={FolderOpen} small onClick={() => void openNewest()}>
					Newest in my umadump folder
				</GameButton>
			)}
		</>
	)
	const input = (
		<input
			id={inputId}
			type="file"
			accept=".json,application/json"
			className="sr-only"
			onChange={(change) => {
				void open(change.target.files?.[0])
				// The same file can be picked again after a fix.
				change.target.value = ""
			}}
		/>
	)

	if (!file) {
		return (
			<GameWindow title="Read a match file" onClose={onClose} foot={<GameButton onClick={onClose}>Cancel</GameButton>}>
				<div className="g-dialog__body">
					{input}
					<p className="g-names">
						A match file is one umadump wrote after a Team Trials match. They are in its <code>race_replays\team_stadium</code> folder,
						named TT and the date. If umadump runs as administrator, that folder is under <code>C:\Windows\System32</code>, away from
						your veteran file.
					</p>
					<div className="g-pick">{choose}</div>
					{problem && (
						<p className="g-names" role="alert">
							{problem}
						</p>
					)}
				</div>
			</GameWindow>
		)
	}

	const { match } = file
	const { plans } = lineupFromMatch(match, book)
	const runners = match.races.reduce((count, race) => count + race.runners.length, 0)
	const week = weekStart(new Date(match.playedAt))
	const row = log?.weeks.find((entry) => entry.week_start === week)
	const alreadyLogged = logged.includes(match.playedAt)
	const weekText = log && week === log.this_week ? "this week" : `the week of ${formatDate(week)}`
	const logNote = alreadyLogged
		? "This match is already in your weekly log."
		: row && match.total <= row.best_score
			? `The best for ${weekText} stays ${formatPoints(row.best_score)}.`
			: `It becomes the best for ${weekText}: ${formatPoints(match.total)}.`
	const byKey = new Map(match.races.map((race) => [race.key, race]))
	const tick = (key: keyof typeof ticks, label: string, note: string) => (
		<label className="g-tick g-tick--row">
			<input type="checkbox" checked={ticks[key]} onChange={(change) => setTicks({ ...ticks, [key]: change.target.checked })} />
			<span>
				{label}
				{note && <small>{note}</small>}
			</span>
		</label>
	)

	return (
		<GameWindow
			title="Read a match file"
			wide
			onClose={onClose}
			foot={
				<>
					<GameButton onClick={onClose}>Cancel</GameButton>
					<GameButton icon={Check} go disabled={saving || !(ticks.lineup || ticks.log || ticks.review)} onClick={() => onSave({ match, ...ticks })}>
						Save
					</GameButton>
				</>
			}
		>
			<div className="g-dialog__body">
				{input}
				<p className="g-file">
					<FileUp aria-hidden="true" />
					<code>{file.name}</code>
					<span>played {matchPlayedText(match.playedAt)}</span>
					<label htmlFor={inputId} className="g-link">
						Choose another
					</label>
				</p>
				{problem && (
					<p className="g-names" role="alert">
						{problem}
					</p>
				)}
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
					<table className="g-table">
						<thead>
							<tr>
								<th>Race</th>
								<th>Ace</th>
								<th>Slot 2</th>
								<th>Slot 3</th>
							</tr>
						</thead>
						<tbody>
							{TRIALS_RACES.map((race) => {
								const played = byKey.get(race.key)
								if (!played) return null
								return (
									<tr key={race.key}>
										<th scope="row">
											{race.label}
											<small data-won={played.won ? "1" : "0"}>
												{played.won ? "WIN" : "LOSE"} · {formatPoints(played.total)}
											</small>
										</th>
										{played.runners.map((runner) => {
											const uma = book.umasByGameId.get(runner.card)
											return (
												<td key={runner.card}>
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
					"Set my current lineup to this team",
					plans > 0
						? `${plans} of these runners ${plural(plans, "is", "are")} not in your Collection. ${plural(plans, "She is", "They are")} placed as ${plural(plans, "a plan", "plans")} and ${plural(plans, "counts", "count")} once you import your veterans again.`
						: ""
				)}
				{tick("log", "Add the match to the weekly log", logNote)}
				{tick("review", "Use it for Train next", "Which skills fired, and who scored least.")}
			</div>
		</GameWindow>
	)
}
