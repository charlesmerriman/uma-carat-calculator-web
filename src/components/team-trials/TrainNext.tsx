/**
 * The Train next tab, "From your lineup": the places to train for first
 * (utils/teamTrialsTrainNext.ts `trainPlaces`), why each is there, and umas
 * from the catalogue to train for it.
 *
 * WHAT A CARD HOLDS, AND NOTHING ELSE (the team, 2026-12-18: too cluttered,
 * unclear what it showed, and it suggested umas only out in Japan). Two kinds
 * since the team's note of 2026-12-21 (Team Rank alone never said who scores
 * badly, or what could be better):
 *
 *   - A place judged by her MATCH AVERAGE: her average and over how many
 *     matches, drawn as the match review draws it, with her Team Rank as the
 *     smaller figure under her name; then the skills that fire in under half
 *     her matches, each with its own count. None, and the card says nothing
 *     about skills. No gain in the head: a low scorer can have a high Team Rank.
 *   - A place judged by TEAM RANK (no averages for it): the gain in its green
 *     head, who holds it now and what she adds. The usual level is the same
 *     figure for every such card, so it is said once, above them ("Top 15
 *     average"), and left out when no card uses it.
 *
 * Her letters, the race's letters and the four strategies are the race page's
 * business and are not repeated here.
 *
 * LOADING. The cards wait for the stored matches (they decide the order), and,
 * when a card has averages, for the skill counts, so nothing moves once drawn.
 * Matches that fail to load leave the Team Rank cards. Skill counts that fail
 * to load are said above the cards: a card with no skills on it would read as
 * "none fail".
 *
 * THE UMAS read ONE of the race's two letters at A or better, the race's own
 * first (Sprint, Mile, Medium, Long; Dirt on the Dirt race), and each card's
 * switch offers the other (`raceLetters`, the uma picker's rule). The list
 * follows one Global filter for the whole tab, on "Global and next 6 months"
 * to start like the picker's (utils/globalAvailability.ts); an uma not out
 * yet says when she is due. "Show all" opens a card's full list and "Show
 * fewer", in its place, closes it.
 *
 * No sentence explains the screen (copy.md): the band, the figure's label and
 * the switch name it.
 *
 * Once a match has been read the tab opens on "From your last match"
 * (MatchReview.tsx) instead, with a switch to this view.
 */

import { useMemo, useState, type ReactNode } from "react"
import { Loader2 } from "lucide-react"
import type { AptitudeKey, CatalogueUma } from "../../types/pvpTeam"
import type { TrialsRaces } from "../../types/teamTrials"
import { useGlobalAvailability, type GlobalCheck } from "../../hooks/useGlobalAvailability"
import { DEFAULT_GLOBAL_FILTER, GLOBAL_FILTER_OPTIONS, availabilityTag, type GlobalFilter } from "../../utils/globalAvailability"
import { slotSubject, type TrialsBook } from "../../utils/teamTrialsLineup"
import { formatPoints, raceLetters } from "../../utils/teamTrialsRating"
import { statsKey, type SkillFire } from "../../utils/teamTrialsStats"
import { FITS_SHOWN, failingSkills, umasFor, type TrainPlace } from "../../utils/teamTrialsTrainNext"
import { EmptyPortrait, RoundPortrait } from "./RoundPortrait"

/** Why the place adds nothing, when it doesn't hold a veteran with an evaluation. */
function stateOf(gap: TrainPlace, book: TrialsBook): string | null {
	if (!gap.slot) return null
	const subject = slotSubject(gap.slot, book)
	if (subject.kind === "plan") return "Planned, not trained yet"
	if (subject.score == null) return "No evaluation"
	return null
}

function Gap({ gap, failing, book, umas, races, filter, global, onShowAll }: {
	gap: TrainPlace
	/** On an averaged card, the skills that fire in under half her matches (failingSkills). */
	failing: SkillFire[]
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
	/** Open the full list, or close it with its button still on the screen. */
	const toggleAll = (button: HTMLButtonElement) => {
		setAll(!all)
		// Closing takes up to a screen of umas from above the button. Chrome holds the page still by
		// itself; a browser that doesn't would leave the reader a few cards further down.
		// (Optional call: jsdom has no scrollIntoView.)
		if (all) requestAnimationFrame(() => button.scrollIntoView?.({ block: "nearest" }))
	}
	const subject = gap.slot ? slotSubject(gap.slot, book) : null
	const state = stateOf(gap, book)
	return (
		<section className="g-col g-gap" aria-label={`${gap.race.label}, slot ${gap.index + 1}`}>
			<header className="g-col__tab">
				<h2>
					{gap.race.label}, slot {gap.index + 1}
				</h2>
				{!gap.stats && <b>+{formatPoints(gap.gain)}</b>}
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
						{gap.stats ? <small>Team Rank {formatPoints(gap.counts)}</small> : state && <small>{state}</small>}
					</span>
					{gap.stats ? (
						<span className="g-review__pts">
							<b>{formatPoints(gap.stats.average)}</b>
							<small>{gap.stats.matches} match average</small>
						</span>
					) : (
						<span className="g-gap__pts">
							<b>{formatPoints(gap.counts)}</b>
							<small>Team Rank</small>
						</span>
					)}
				</div>
				{failing.length > 0 && (
					<div>
						<h3 className="g-sub g-gap__sub">Fired in under half</h3>
						<ul className="g-lines g-lines--offer">
							{failing.map(({ skill, fired, of }) => (
								<li key={skill.id} data-fire="low">
									<span className="g-lines__text">
										<b>{skill.name}</b>
									</span>
									<em>
										{fired} of {of}
									</em>
								</li>
							))}
						</ul>
					</div>
				)}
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
					{fits.length > FITS_SHOWN && (
						<li className="g-gap__none">
							<button type="button" className="g-link" aria-expanded={all} onClick={(press) => toggleAll(press.currentTarget)}>
								{all ? "Show fewer" : `Show all ${fits.length}`}
							</button>
						</li>
					)}
				</ul>
			</div>
		</section>
	)
}

type Fires = ReadonlyMap<string, SkillFire[]> | null | "loading"

/** The "From your lineup" view: the lowest match averages, then the Team Rank gaps. */
function FromLineup({ places, fires, onRetrySkills, book, average, averaged, umas, races }: {
	places: TrainPlace[] | null
	fires: Fires
	onRetrySkills: () => void
	book: TrialsBook
	average: number | null
	averaged: number
	umas: CatalogueUma[]
	races: TrialsRaces
}) {
	const global = useGlobalAvailability()
	const [filter, setFilter] = useState<GlobalFilter>(DEFAULT_GLOBAL_FILTER)
	// Only a card with averages lists skills: without one, nothing waits for the counts or misses them.
	const listsSkills = places !== null && places.some((place) => place.stats)
	if (average === null && !listsSkills) {
		return <p className="g-card g-empty">Add a veteran with an evaluation to your Collection first.</p>
	}
	const loading = places === null || (listsSkills && fires === "loading")
	const failingAt = ({ stats }: TrainPlace) =>
		stats && fires !== null && fires !== "loading" ? failingSkills(fires.get(statsKey(stats.importKey, stats.race))) : []
	return (
		<>
			<div className="g-listhead g-gap__head">
				<h2 className="g-band">Weakest slots</h2>
				{average !== null && places?.some((place) => !place.stats) && (
					<div className="g-gap__level">
						<small>Top {averaged} average</small>
						<b>{formatPoints(average)}</b>
					</div>
				)}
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
			{listsSkills && fires === null && (
				<p className="g-card g-empty">
					The skills didn't load.{" "}
					<button type="button" className="g-link" onClick={onRetrySkills}>
						Try again
					</button>
				</p>
			)}
			{loading ? (
				<p className="g-loading" role="status">
					<Loader2 aria-hidden="true" />
					Loading…
				</p>
			) : (
				<div className="g-grid2">
					{places.map((place) => (
						<Gap
							key={`${place.race.key}-${place.index}`}
							gap={place}
							failing={failingAt(place)}
							book={book}
							umas={umas}
							races={races}
							filter={filter}
							global={global}
							onShowAll={() => setFilter("all")}
						/>
					))}
					{places.length === 0 && <p className="g-card g-empty">No gaps.</p>}
				</div>
			)}
		</>
	)
}

export function TrainNext({ places, fires, onRetrySkills, book, average, averaged, umas, races, review }: {
	/** `trainPlaces` over the Current lineup; null while the stored matches load. */
	places: TrainPlace[] | null
	/** How often each veteran's skills fired (`skillFires`): "loading" while they load, null when the read failed. */
	fires: Fires
	onRetrySkills: () => void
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
	const lineup = <FromLineup places={places} fires={fires} onRetrySkills={onRetrySkills} book={book} average={average} averaged={averaged} umas={umas} races={races} />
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
