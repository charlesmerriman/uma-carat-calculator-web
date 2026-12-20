/**
 * Two veterans side by side for one slot: the runner in it now, and one the
 * player picked from the picker ("Compare with ..."). Only what is on record
 * for each: what she adds to Team Rank here, her "If all activate" here (the
 * race page's figure, `ifAllActivate`: her skills before any bonus, the Ace's
 * 10% included, so it is the same figure in the Ace's slot as in any other),
 * her unique, and her five stats, boxed with the game's icons.
 *
 * The comparison is the PLAYER'S OWN MOVE. The page never opens it and never
 * says which of the two is better; stats are shown and never judged
 * (notes/team-trials-plan.md, "Compare is the player's own move").
 * "Swap her in" does exactly what picking her does.
 */

import type { ReactNode } from "react"
import { ArrowLeftRight } from "lucide-react"
import type { CatalogueSkill, CatalogueUma } from "../../types/pvpTeam"
import type { TeamTrialsRules, TrialsPlace, TrialsRaces, TrialsStyle } from "../../types/teamTrials"
import type { TrainedUma } from "../../types/trainedUma"
import { whereOnTeam, type TrialsBook } from "../../utils/teamTrialsLineup"
import { ifAllActivate, slotOffer, type SkillGates, type SlotOffer } from "../../utils/teamTrialsOffer"
import { formatPoints, ratingOf, trialsRace } from "../../utils/teamTrialsRating"
import { STAT_KEYS, STAT_LABELS } from "../../utils/trainedUmas"
import { STAT_ICON_PATHS } from "../../utils/statIcons"
import { gradeLabel } from "../../utils/veteranGrade"
import { AptitudeRow, GameButton, GameWindow } from "./gamePieces"
import { RoundPortrait } from "./RoundPortrait"

export interface CompareSide {
	veteran: TrainedUma
	uma: CatalogueUma | undefined
	style: TrialsStyle
}

interface Side extends CompareSide {
	label: string
	rating: number
	offer: SlotOffer | "unknown"
}

export function CompareWindow({ rules, book, races, place, current, other, skillsById, gates, lastMatchLine, onSwap, onClose }: {
	rules: TeamTrialsRules
	book: TrialsBook
	races: TrialsRaces
	place: TrialsPlace
	/** The runner in the slot now. */
	current: CompareSide
	/** The veteran picked to compare with her. */
	other: CompareSide
	skillsById: Map<number, CatalogueSkill>
	gates?: SkillGates
	/** What each ran in the last match read ("3rd, 40,778 points"), when there is one. */
	lastMatchLine?: (veteran: TrainedUma) => string
	onSwap: () => void
	onClose: () => void
}) {
	const race = trialsRace(place.race)
	const elsewhere = whereOnTeam(races, other.veteran.uma, book, place)
	const side = (each: CompareSide, label: string): Side => ({
		...each,
		label,
		rating: ratingOf(rules, each.veteran.rank_score, each.veteran.apt, race, each.style),
		offer: slotOffer(rules, each.veteran, race, each.style, skillsById, gates),
	})
	const sides = [
		side(current, "In the slot now"),
		side(other, elsewhere ? `In ${trialsRace(elsewhere.race).label} now` : "On your bench"),
	]
	const row = (label: string, cell: (each: Side) => ReactNode) => (
		<tr>
			<th scope="row">{label}</th>
			{sides.map((each) => (
				<td key={each.veteran.id}>{cell(each)}</td>
			))}
		</tr>
	)
	const known = (each: Side, cell: (offer: SlotOffer) => ReactNode) => (each.offer === "unknown" ? "Not on record" : cell(each.offer))

	return (
		<GameWindow
			title={`${race.label} · Slot ${place.index + 1}${place.index === 0 ? " · Ace" : ""}`}
			wide
			onClose={onClose}
			foot={
				<>
					<GameButton onClick={onClose}>Close</GameButton>
					<GameButton icon={ArrowLeftRight} go onClick={onSwap}>
						Swap her in
					</GameButton>
				</>
			}
		>
			<div className="g-dialog__body g-dialog__body--flush">
				<table className="g-table g-cmp">
					<thead>
						<tr>
							<td />
							{sides.map((each) => (
								<th key={each.veteran.id} scope="col">
									<small>{each.label}</small>
									<RoundPortrait size="md" src={each.uma?.portrait ?? each.uma?.image} trained={each.uma?.trained_icon} grade={gradeLabel(each.veteran.rank_grade)} style={each.style} />
									<b>{each.uma?.name ?? "Unknown uma"}</b>
									<AptitudeRow apt={each.veteran.apt} race={race} style={each.style} />
								</th>
							))}
						</tr>
					</thead>
					<tbody>
						{row("Adds to Team Rank", (each) => (each.veteran.rank_score == null ? "No score" : <b>{formatPoints(each.rating)}</b>))}
						{row(gates ? "Skills that can fire here" : "Skills on record", (each) =>
							known(each, (offer) => (gates ? <><b>{offer.counted}</b> of {offer.owned}</> : <b>{offer.counted}</b>))
						)}
						{row("If all activate", (each) => known(each, (offer) => <b>{formatPoints(ifAllActivate(offer))}</b>))}
						{gates && row("Of those, need the right day", (each) => known(each, (offer) => offer.day.length))}
						{gates &&
							row("Cannot fire here", (each) =>
								known(each, (offer) =>
									offer.locked.length ? (
										<>
											{offer.locked.length}
											<small>{offer.locked.map((skill) => skill.name).join(" · ")}</small>
										</>
									) : (
										"None"
									)
								)
							)}
						{row("Her unique", (each) =>
							known(each, (offer) => (offer.unique ? `Level ${offer.unique.level}, ${formatPoints(offer.unique.points)}` : gates ? "Cannot fire here" : "Not on record"))
						)}
						{row("Stats", (each) => (
							<span className="g-stats">
								{STAT_KEYS.map((key) => (
									<span key={key} title={STAT_LABELS[key]}>
										<img alt={STAT_LABELS[key]} src={STAT_ICON_PATHS[key]} />
										{formatPoints(each.veteran[key])}
									</span>
								))}
							</span>
						))}
						{lastMatchLine && row("Your last match", (each) => lastMatchLine(each.veteran))}
					</tbody>
				</table>
			</div>
		</GameWindow>
	)
}
