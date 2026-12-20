/**
 * The Train next tab, "From your lineup": per race, the slot that adds least
 * to Team Rank, what a veteran at the player's own usual level would add
 * there, and umas from the catalogue to train for it
 * (utils/teamTrialsTrainNext.ts).
 *
 * WHAT A CARD HOLDS, AND NOTHING ELSE (Daptrius, 2026-12-18: "there is a lot
 * of clutter in the ui, it is unclear what it is showing, it is recommending
 * JP Umas"): which slot and the gain, in its green head; who holds it now
 * and what she adds; the umas. The usual level is the same figure for every
 * card, so it is said once, above them ("Top 15 average"). Her letters, the
 * race's letters and the four strategies are the race page's business and
 * are not repeated here.
 *
 * THE UMAS read ONE of the race's two letters at A or better, the race's own
 * first (Sprint, Mile, Medium, Long; Dirt on the Dirt race), and each card's
 * switch offers the other (`raceLetters`, the uma picker's rule). The list
 * follows one Global filter for the whole tab, on "Global and next 6 months"
 * to start like the picker's (utils/globalAvailability.ts); an uma not out
 * yet says when she is due. "Show all" opens a card's full list.
 *
 * No sentence explains the screen (copy.md): the band, the figure's label and
 * the switch name it.
 *
 * Once a match has been read the tab opens on "From your last match"
 * (MatchReview.tsx) instead, with a switch to this view.
 */

import { useMemo, useState, type ReactNode } from "react"
import type { AptitudeKey, CatalogueUma } from "../../types/pvpTeam"
import type { TrialsRaces } from "../../types/teamTrials"
import { useGlobalAvailability, type GlobalCheck } from "../../hooks/useGlobalAvailability"
import { DEFAULT_GLOBAL_FILTER, GLOBAL_FILTER_OPTIONS, availabilityTag, type GlobalFilter } from "../../utils/globalAvailability"
import { slotSubject, type TrialsBook } from "../../utils/teamTrialsLineup"
import { formatPoints, raceLetters } from "../../utils/teamTrialsRating"
import { FITS_SHOWN, umasFor, type TrainGap } from "../../utils/teamTrialsTrainNext"
import { EmptyPortrait, RoundPortrait } from "./RoundPortrait"

/** Why the place adds nothing, when it doesn't hold a veteran with an evaluation. */
function stateOf(gap: TrainGap, book: TrialsBook): string | null {
	if (!gap.slot) return null
	const subject = slotSubject(gap.slot, book)
	if (subject.kind === "plan") return "Planned, not trained yet"
	if (subject.score == null) return "No evaluation"
	return null
}

function Gap({ gap, book, umas, races, filter, global, onShowAll }: {
	gap: TrainGap
	book: TrialsBook
	umas: CatalogueUma[]
	races: TrialsRaces
	filter: GlobalFilter
	global: GlobalCheck
	/** Sets the tab's Global filter to All, when this card's list is empty without it. */
	onShowAll: () => void
}) {
	const letters = raceLetters(gap.race)
	const [letter, setLetter] = useState<AptitudeKey>(letters[0].key)
	const [all, setAll] = useState(false)
	const fits = useMemo(
		() => umasFor({ letter, umas, races, book, filter, standing: global.uma }),
		[letter, umas, races, book, filter, global]
	)
	// Empty only because of the Global filter: offer the rest, the uma picker's way.
	const hidden = fits.length === 0 && filter !== "all" && umasFor({ letter, umas, races, book, filter: "all", standing: global.uma }).length > 0
	const shown = all ? fits : fits.slice(0, FITS_SHOWN)
	const subject = gap.slot ? slotSubject(gap.slot, book) : null
	const state = stateOf(gap, book)
	return (
		<section className="g-col g-gap" aria-label={`${gap.race.label}, slot ${gap.index + 1}`}>
			<header className="g-col__tab">
				<h2>
					{gap.race.label}, slot {gap.index + 1}
				</h2>
				<b>+{formatPoints(gap.gain)}</b>
			</header>
			<div className="g-col__body g-gap__body">
				<div className="g-gap__now">
					{subject ? (
						<RoundPortrait size="sm" src={subject.uma?.portrait ?? subject.uma?.image} trained={subject.uma?.trained_icon} plan={subject.kind === "plan"} />
					) : (
						<EmptyPortrait size="sm" />
					)}
					<span className="g-gap__who">
						<b>{subject ? subject.uma?.name ?? "Unknown uma" : "Empty"}</b>
						{state && <small>{state}</small>}
					</span>
					<span className="g-gap__pts">
						<b>{formatPoints(gap.counts)}</b>
						<small>Team Rank</small>
					</span>
				</div>
				<div className="g-seg g-gap__letters" role="group" aria-label={`Umas for ${gap.race.label}`}>
					{letters.map(({ key, name }) => (
						<button key={key} type="button" aria-pressed={letter === key} onClick={() => setLetter(key)}>
							{name} A or better
						</button>
					))}
				</div>
				<ul className="g-gap__fits">
					{shown.map((uma) => {
						const tag = availabilityTag(global.uma(uma), global.releases.umas.get(uma.id), global.now)
						return (
							<li key={uma.id}>
								<RoundPortrait size="md" src={uma.portrait ?? uma.image} trained={uma.trained_icon} />
								<span>{uma.name}</span>
								{tag && <small>{tag}</small>}
							</li>
						)
					})}
					{fits.length === 0 && (
						<li className="g-gap__none">
							{hidden ? (
								<>
									No match.{" "}
									<button type="button" className="g-link" onClick={onShowAll}>
										Show all
									</button>
								</>
							) : (
								"None that aren't on the team already"
							)}
						</li>
					)}
					{!all && fits.length > FITS_SHOWN && (
						<li className="g-gap__none">
							<button type="button" className="g-link" onClick={() => setAll(true)}>
								Show all {fits.length}
							</button>
						</li>
					)}
				</ul>
			</div>
		</section>
	)
}

/** The "From your lineup" view: each race's weakest slot against the player's own usual level. */
function FromLineup({ gaps, book, average, averaged, umas, races }: {
	gaps: TrainGap[]
	book: TrialsBook
	average: number | null
	averaged: number
	umas: CatalogueUma[]
	races: TrialsRaces
}) {
	const global = useGlobalAvailability()
	const [filter, setFilter] = useState<GlobalFilter>(DEFAULT_GLOBAL_FILTER)
	if (average === null) {
		return <p className="g-card g-empty">Add a veteran with an evaluation to your Collection first.</p>
	}
	return (
		<>
			<div className="g-listhead g-gap__head">
				<h2 className="g-band">Weakest slots</h2>
				<div className="g-gap__level">
					<small>Top {averaged} average</small>
					<b>{formatPoints(average)}</b>
				</div>
				<label className="g-sort">
					Show
					<select className="g-input" value={filter} onChange={(change) => setFilter(change.target.value as GlobalFilter)}>
						{GLOBAL_FILTER_OPTIONS.map((option) => (
							<option key={option.value} value={option.value}>
								{option.label}
							</option>
						))}
					</select>
				</label>
			</div>
			<div className="g-grid2">
				{gaps.map((gap) => (
					<Gap key={gap.race.key} gap={gap} book={book} umas={umas} races={races} filter={filter} global={global} onShowAll={() => setFilter("all")} />
				))}
				{gaps.length === 0 && <p className="g-card g-empty">No gaps.</p>}
			</div>
		</>
	)
}

export function TrainNext({ gaps, book, average, averaged, umas, races, review }: {
	gaps: TrainGap[]
	book: TrialsBook
	/** The player's usual level (utils/teamTrialsTrainNext.ts usualLevel), null with no evaluation on record. */
	average: number | null
	/** How many veterans that is the average of (usualCount): 15, or fewer. */
	averaged: number
	/** The catalogue's umas: what each gap lists from. */
	umas: CatalogueUma[]
	/** The CURRENT lineup: a character on it is never listed. */
	races: TrialsRaces
	/** The last match's review (MatchReview), when one has been read: it shows first, with a switch to the lineup's gaps. */
	review?: ReactNode
}) {
	const [view, setView] = useState<"match" | "lineup">("match")
	const lineup = <FromLineup gaps={gaps} book={book} average={average} averaged={averaged} umas={umas} races={races} />
	if (!review) return lineup
	return (
		<>
			<div className="g-seg" role="group" aria-label="Train next">
				<button type="button" aria-pressed={view === "match"} onClick={() => setView("match")}>
					From your last match
				</button>
				<button type="button" aria-pressed={view === "lineup"} onClick={() => setView("lineup")}>
					From your lineup
				</button>
			</div>
			{view === "match" ? review : lineup}
		</>
	)
}
