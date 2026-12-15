/**
 * The Score check tab: what the game's tables can say about the lineup, in
 * up to three groups (skills that cannot fire, Team Rank, worth knowing),
 * with the score table beside it. The lines themselves are
 * utils/teamTrialsFindings.ts; this only draws them.
 *
 * A line has its runners' portraits, its figure and at most ONE button, which
 * only opens the slot the line is about. A fact has no button. Nothing here
 * puts a veteran forward (notes/team-trials-plan.md, "The Score check").
 */

import type { TeamTrialsRules, TrialsPlace } from "../../types/teamTrials"
import type { Finding, FindingKind } from "../../utils/teamTrialsFindings"
import type { TrialsBook } from "../../utils/teamTrialsLineup"
import { scoreTable } from "../../utils/teamTrialsScoreTable"
import { GameButton, GameWindow } from "./gamePieces"
import { EmptyPortrait, RoundPortrait } from "./RoundPortrait"

const GROUPS: Array<{ kind: FindingKind; title: string; tone: string }> = [
	{ kind: "skill", title: "Skills that cannot fire", tone: "warn" },
	{ kind: "rank", title: "Team Rank", tone: "slate" },
	{ kind: "note", title: "Worth knowing", tone: "note" },
]

/** The game's score table in plain lines, every figure from the API's tables. */
export function ScoreTable({ rules }: { rules: TeamTrialsRules }) {
	return (
		<table className="g-table g-table--rules">
			<tbody>
				{scoreTable(rules).map(([label, text]) => (
					<tr key={label}>
						<th scope="row">{label}</th>
						<td>{text}</td>
					</tr>
				))}
			</tbody>
		</table>
	)
}

/** The (i) on the title bar: the score table, from any tab. */
export function RulesWindow({ rules, onClose }: { rules: TeamTrialsRules; onClose: () => void }) {
	return (
		<GameWindow title="What scores in a race" onClose={onClose} foot={<GameButton onClick={onClose}>Close</GameButton>}>
			<div className="g-dialog__body g-dialog__body--flush">
				<ScoreTable rules={rules} />
			</div>
		</GameWindow>
	)
}

export function ScoreCheck({ rules, book, found, onOpen }: {
	rules: TeamTrialsRules
	book: TrialsBook
	found: Finding[]
	onOpen: (place: TrialsPlace) => void
}) {
	return (
		<div className="g-check">
			<section className="g-card" aria-label="Score check">
				{found.length === 0 && <p className="g-empty">Nothing to look at. Every slot is filled and every letter is A or better.</p>}
				{GROUPS.map(({ kind, title, tone }) => {
					const rows = found.filter((finding) => finding.kind === kind)
					if (rows.length === 0) return null
					return (
						<div key={kind} className="g-group">
							<h2 className="g-band" data-tone={tone}>
								{title}
							</h2>
							<ul className="g-finds">
								{rows.map((finding) => (
									<li key={`${finding.race.key}|${finding.title}`} className="g-find">
										<span className="g-find__who">
											{finding.who.length === 0 && <EmptyPortrait size="sm" />}
											{finding.who.map((umaId) => {
												const uma = book.umasById.get(umaId)
												return <RoundPortrait key={umaId} size="sm" src={uma?.portrait ?? uma?.image} />
											})}
										</span>
										<span className="g-find__text">
											<b>{finding.title}</b>
											<small>
												<strong>{finding.race.label}</strong> · {finding.text}
											</small>
										</span>
										<span className="g-find__amt">
											<b className={finding.amount.startsWith("-") ? "g-down" : undefined}>{finding.amount}</b>
											<small>{finding.sub}</small>
										</span>
										{finding.place && finding.action ? (
											<GameButton small onClick={() => finding.place && onOpen(finding.place)}>
												{finding.action}
											</GameButton>
										) : (
											// Keeps the row's four columns when a fact has no button.
											<span />
										)}
									</li>
								))}
							</ul>
						</div>
					)
				})}
			</section>
			<aside className="g-card g-rules" aria-label="What scores in a race">
				<h2 className="g-band" data-tone="slate">
					What scores in a race
				</h2>
				<ScoreTable rules={rules} />
			</aside>
		</div>
	)
}
