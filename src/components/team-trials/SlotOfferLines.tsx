/**
 * A slot's "on offer" table, inside its window: what her own skills can add
 * in one race in THIS slot if all of them fire, with the start and position
 * lines and the Ace's bonus. Labelled as what it is ("If everything fires"),
 * never a forecast (utils/teamTrialsOffer.ts).
 *
 * Under it, the same points with the match's bonuses (owner, 2026-12-16):
 * the Support Bonus from the last match file read on this device, and the
 * Opponent Rating Bonus worked out from the player's own Team Rank
 * (`offerBonuses` says why that needs nothing about an opponent). A bonus
 * that isn't known yet shows an en dash and adds nothing.
 *
 * The two lists under it (needs the right day; cannot fire in this slot) are
 * drawn only when the API reads skills per slot; without that they are empty.
 */

import type { ReactNode } from "react"
import type { TeamTrialsRules } from "../../types/teamTrials"
import { aceBonus, offerBonuses, type SlotOffer } from "../../utils/teamTrialsOffer"
import { formatPoints, type TrialsRace } from "../../utils/teamTrialsRating"

function Line({ name, note, points }: { name: string; note?: string; points: ReactNode }) {
	return (
		<li>
			<span className="g-lines__text">
				<b>{name}</b>
			</span>
			<small>{note}</small>
			<em>{points}</em>
		</li>
	)
}

/** 0.2941 as "29.41%", 1.61585 as "162%": two places only where a whole number would hide them. */
function percentText(rate: number, places: number): string {
	return `${Number((rate * 100).toFixed(places))}%`
}

export function SlotOfferLines({ rules, offer, race, ace, support, teamRank }: {
	rules: TeamTrialsRules
	offer: SlotOffer | "unknown"
	race: TrialsRace
	ace: boolean
	/** The last match file's support card bonus, hundredths of a percent; null when none was read. */
	support: number | null
	/** The player's Team Rank, from the Current lineup. */
	teamRank: number
}) {
	if (offer === "unknown") {
		return (
			<>
				<h3 className="g-sub">On offer in one {race.label} race</h3>
				<p className="g-names">No skills on record.</p>
			</>
		)
	}
	const bonus = aceBonus(rules)
	const bonuses = offerBonuses(rules, offer.total, { ace, support, teamRank })
	const times = (count: number, each: number) => `${count} × ${formatPoints(each)}`
	return (
		<>
			<h3 className="g-sub">On offer in one {race.label} race</h3>
			<ul className="g-lines g-lines--offer">
				{offer.unique && <Line name={offer.unique.name} note={`Unique, level ${offer.unique.level}`} points={formatPoints(offer.unique.points)} />}
				{offer.gold > 0 && <Line name="Gold skills" note={times(offer.gold, offer.each.gold)} points={formatPoints(offer.gold * offer.each.gold)} />}
				{offer.evolved > 0 && <Line name="Evolved skills" note={times(offer.evolved, offer.each.evolved)} points={formatPoints(offer.evolved * offer.each.evolved)} />}
				{offer.white > 0 && <Line name="White skills" note={times(offer.white, offer.each.white)} points={formatPoints(offer.white * offer.each.white)} />}
				<Line name="Strong Start" points={formatPoints(offer.start)} />
				<Line name="Good Positioning" note="mid-race and late" points={formatPoints(offer.position)} />
				{ace && bonus > 0 && <Line name="As the Ace" note={`${Math.round(bonus * 100)}% more`} points={`+${formatPoints(bonuses.ace)}`} />}
			</ul>
			<p className="g-total" data-tone="pink">
				If everything fires, before placing
				<b>{formatPoints(offer.total + bonuses.ace)}</b>
			</p>
			<ul className="g-lines g-lines--offer g-lines--bonus">
				<Line
					name="Support Bonus"
					note={bonuses.supportRate != null ? percentText(bonuses.supportRate, 2) : "no match read"}
					points={bonuses.support != null ? `+${formatPoints(bonuses.support)}` : "–"}
				/>
				<Line
					name="Opponent Rating Bonus"
					note={bonuses.opponentRate != null ? `about ${percentText(bonuses.opponentRate, 0)}` : "no Team Rank yet"}
					points={bonuses.opponent != null ? `+${formatPoints(bonuses.opponent)}` : "–"}
				/>
			</ul>
			<p className="g-total">
				With bonuses
				<b>{formatPoints(bonuses.total)}</b>
			</p>
			{offer.day.length > 0 && (
				<>
					<h3 className="g-sub">Counted, and needs the right day</h3>
					<p className="g-names">{offer.day.join(" · ")}</p>
				</>
			)}
			{offer.locked.length > 0 && (
				<>
					<h3 className="g-sub">Cannot fire in this slot</h3>
					<ul className="g-lines g-lines--offer g-lines--dead">
						{offer.locked.map((skill) => (
							<Line key={skill.name} name={skill.name} note={skill.why} points={formatPoints(skill.points)} />
						))}
					</ul>
				</>
			)}
		</>
	)
}
