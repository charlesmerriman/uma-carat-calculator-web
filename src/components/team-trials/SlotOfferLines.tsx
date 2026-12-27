/**
 * A runner's "Base score" on the race page (RacePage.tsx): what her own
 * skills add in one race in THIS slot if all of them activate, then the same
 * with the match's bonuses. Labelled as what it is ("If all activate"),
 * never a forecast (utils/teamTrialsOffer.ts).
 *
 * WHAT IS LISTED (the team, 2026-12-19; notes/team-trials-plan-3.md, item 12):
 * her unique, her gold skills with the evolved ones among them (one line, the
 * evolved ones named under it), and her white skills, a line that opens to
 * their names. Strong Start and Good
 * Positioning are not listed; whether they still count is one switch in
 * teamTrialsOffer.ts, applied to `offer.total`, and every bonus below is
 * taken on that same figure. "If all activate" is `ifAllActivate`, the figure
 * the picker and the Compare window show too: her skills alone, before any
 * bonus, so it reads the same in the Ace's column as in any other and two
 * columns' base figures compare directly.
 *
 * Under it, the bonuses (owner, 2026-12-16): the Ace's 10% in the Ace's slot
 * (moved down from the base list on 2026-12-20, a revision to web #696, so
 * the base is the same in every slot and the Ace's share sits with the other
 * shares taken on that base), the Support Bonus from the last match file read
 * on this device, and the Opponent Rating Bonus worked out from the player's
 * own Team Rank (`offerBonuses` says why that needs nothing about an
 * opponent). A bonus that isn't known yet shows an en dash and adds nothing.
 * "With bonuses" is the pink band, "If all activate" the gold one: the red
 * draws the eye to the figure that matters more (the team's call).
 *
 * TWO ROWS OF THE COLUMN'S GRID. The list and its band are one block, the
 * bonuses and theirs another (`g-lane__base`, `g-lane__bonus`), each a row of
 * the race page's subgrid (KitRows), so in a row of columns both start on one
 * line, and each list box stretches to its row: the Ace's extra bonus line
 * never pushes her "With bonuses" below its neighbours'.
 *
 * The two lists after the bonuses (needs the right day; cannot fire in this
 * slot) are drawn only when the API reads skills per slot; without that they
 * are empty.
 */

import { useState, type ReactNode } from "react"
import { ChevronDown } from "lucide-react"
import type { TeamTrialsRules } from "../../types/teamTrials"
import { aceBonus, goldLine, ifAllActivate, offerBonuses, type SlotOffer } from "../../utils/teamTrialsOffer"
import { formatPoints } from "../../utils/teamTrialsRating"

function Line({ name, sub, note, points }: { name: string; sub?: string; note?: string; points: ReactNode }) {
	return (
		<li>
			<span className="g-lines__text">
				<b>{name}</b>
				{sub && <small>{sub}</small>}
			</span>
			<small>{note}</small>
			<em>{points}</em>
		</li>
	)
}

/** Her white skills: one line, pressed to name them (there can be sixteen). */
function WhiteSkillsLine({ names, note, points }: { names: readonly string[]; note: string; points: string }) {
	const [open, setOpen] = useState(false)
	return (
		<li className="g-lines__open">
			<button type="button" aria-expanded={open} onClick={() => setOpen(!open)}>
				<span className="g-lines__text">
					<b>
						White skills
						<ChevronDown aria-hidden="true" />
					</b>
				</span>
				<small>{note}</small>
				<em>{points}</em>
			</button>
			{open && <p className="g-names">{names.join(" · ")}</p>}
		</li>
	)
}

/** 0.2941 as "29.41%", 1.61585 as "162%": two places only where a whole number would hide them. */
function percentText(rate: number, places: number): string {
	return `${Number((rate * 100).toFixed(places))}%`
}

export function SlotOfferLines({ rules, offer, ace, support, teamRank }: {
	rules: TeamTrialsRules
	offer: SlotOffer | "unknown"
	ace: boolean
	/** The last match file's support card bonus, hundredths of a percent; null when none was read. */
	support: number | null
	/** The player's Team Rank, from the Current lineup. */
	teamRank: number
}) {
	if (offer === "unknown") {
		return (
			<div className="g-lane__base">
				<h3 className="g-sub">Base score</h3>
				<p className="g-names">No skills</p>
			</div>
		)
	}
	const bonus = aceBonus(rules)
	const bonuses = offerBonuses(rules, offer.total, { ace, support, teamRank })
	const times = (count: number, each: number) => `${count} × ${formatPoints(each)}`
	const gold = goldLine(offer)
	return (
		<>
			<div className="g-lane__base">
				<h3 className="g-sub">Base score</h3>
				<ul className="g-lines g-lines--offer">
					{offer.unique && <Line name={offer.unique.name} note={`Unique, level ${offer.unique.level}`} points={formatPoints(offer.unique.points)} />}
					{gold.count > 0 && (
						<Line
							name="Gold skills"
							// The evolved ones count with the gold (the team: a note, not a row of their own).
							sub={gold.evolved > 0 ? `${gold.evolved} evolved` : undefined}
							note={gold.each != null ? times(gold.count, gold.each) : `${times(offer.gold, offer.each.gold)} + ${times(offer.evolved, offer.each.evolved)}`}
							points={formatPoints(gold.points)}
						/>
					)}
					{offer.white > 0 && <WhiteSkillsLine names={offer.whiteNames} note={times(offer.white, offer.each.white)} points={formatPoints(offer.white * offer.each.white)} />}
				</ul>
				<p className="g-total">
					If all activate
					<b>{formatPoints(ifAllActivate(offer))}</b>
				</p>
			</div>
			<div className="g-lane__bonus">
				<ul className="g-lines g-lines--offer g-lines--bonus">
					{/* First, in the order `offerBonuses` adds them: the Ace's share is a bonus on the base, never part of it. */}
					{ace && bonus > 0 && <Line name="Ace Bonus" note={`${Math.round(bonus * 100)}% more`} points={`+${formatPoints(bonuses.ace)}`} />}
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
				<p className="g-total" data-tone="pink">
					With bonuses
					<b>{formatPoints(bonuses.total)}</b>
				</p>
				{offer.day.length > 0 && (
					<>
						<h3 className="g-sub">Needs the right day</h3>
						<p className="g-names">{offer.day.join(" · ")}</p>
					</>
				)}
				{offer.locked.length > 0 && (
					<>
						<h3 className="g-sub">Can&apos;t fire here</h3>
						<ul className="g-lines g-lines--offer g-lines--dead">
							{offer.locked.map((skill) => (
								<Line key={skill.name} name={skill.name} note={skill.why} points={formatPoints(skill.points)} />
							))}
						</ul>
					</>
				)}
			</div>
		</>
	)
}
