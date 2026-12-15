/**
 * A slot's "on offer" table, inside its window: what her own skills can add
 * in one race in THIS slot if all of them fire, with the start and position
 * lines and the Ace's bonus. Labelled as what it is ("If all of it fires"),
 * never a forecast (utils/teamTrialsOffer.ts).
 *
 * The two lists under it (needs the right day; cannot fire in this slot) are
 * drawn only when the API reads skills per slot; without that they are empty.
 */

import type { ReactNode } from "react"
import type { TeamTrialsRules } from "../../types/teamTrials"
import { aceBonus, type SlotOffer } from "../../utils/teamTrialsOffer"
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

export function SlotOfferLines({ rules, offer, race, ace }: { rules: TeamTrialsRules; offer: SlotOffer | "unknown"; race: TrialsRace; ace: boolean }) {
	if (offer === "unknown") {
		return (
			<>
				<h3 className="g-sub">On offer in one {race.label} race</h3>
				<p className="g-names">Her skills are not on record, so there is nothing to add up.</p>
			</>
		)
	}
	const bonus = aceBonus(rules)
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
				{ace && bonus > 0 && <Line name="As the Ace" note={`${Math.round(bonus * 100)}% more`} points={`+${formatPoints(offer.total * bonus)}`} />}
			</ul>
			<p className="g-total" data-tone="pink">
				If all of it fires, before her placing
				<b>{formatPoints(offer.total * (ace ? 1 + bonus : 1))}</b>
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
