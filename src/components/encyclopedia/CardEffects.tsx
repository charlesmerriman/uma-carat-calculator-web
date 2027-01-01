/**
 * A support card's training effects at any level, on its page
 * (notes/encyclopedia-plan.md, Phase 2): pick a limit break or step the level,
 * and every effect shows its value there, with the game's own help text under
 * its name. An effect the card doesn't have yet at that level is greyed and
 * says when it unlocks; so is the unique effect below its level. A card Global
 * doesn't have yet has no level we know, so its unique effect says none and is
 * never greyed.
 *
 * The numbers come ready from the API (backend support_effects.py, where the
 * growth rule and its check are): `values` holds one per level from 1 to the
 * card's top cap, so this component only looks one up. It never works a value
 * out, and it writes a unit only where the API names a format.
 *
 * It never adds the unique effect to a row either: a unique Friendship Bonus
 * or Specialty Priority multiplies with the card's own (35 with a unique 40
 * acts like (100 + 35) x 1.4 = 189, so 89, not 75; our game-data expert, 2026-11-13). The
 * API names which of the two apply (`unique.multiplies`); the page used to
 * say so in a line under the unique effect, cut as noise (the team, same day).
 *
 * Opens at the level the owner's copy can reach (their limit break's cap)
 * when they own the card, else at the top level.
 */

import { useRef, useState, type CSSProperties, type ReactNode } from "react"
import { Lock, Minus, Plus } from "lucide-react"
import type { CardEffect, CardUniqueEffect } from "../../types/encyclopedia"
import { useLimitBreak } from "../../motion/library/useLimitBreak"
import { effectValue, unlockLevel } from "../../utils/encyclopedia"

/**
 * "Speed Bonus 1, Skill Point Bonus 1": a unique effect's numbers, which no
 * sentence of the game's states. Each part's phrase comes whole from the API
 * (`line`, backend support_effects.py), because a scaling effect needs more
 * than a name and a number ("Training Effectiveness 1% per 10,000 fans, up to
 * 20%"); an older cached body without it falls back to name and value. Null
 * when the text was built from these same parts (`from_amounts`), so the
 * numbers aren't written twice.
 */
function uniqueAmounts(unique: CardUniqueEffect): string | null {
	const parts = unique.amounts ?? []
	if (parts.length === 0 || unique.from_amounts) return null
	return parts.map((part) => part.line ?? `${part.name} ${effectValue(part.value, part.format)}`).join(", ")
}
import { Figure } from "../Figure"
import { Section, Switch } from "./pieces"

/** The limit break switch's words, by index: 0 to 3, then the game's "MLB" for all four. */
const LIMIT_BREAK_WORDS = ["0", "1", "2", "3", "MLB"]

const STEPS = [-5, -1, 1, 5]

export function CardEffects({ id, accent, effects, caps, unique, limitBreak, action }: {
	id?: string
	/** The card's type colour: what its level track, unique effect and effect rules are drawn in. */
	accent?: string
	effects: CardEffect[]
	/** The level cap at each limit break, 0 to 4. */
	caps: number[]
	unique: CardUniqueEffect | null
	/** The owner's limit break (0..4) when they own the card. */
	limitBreak?: number
	/** Beside the limit break switch: the card page's "Compare". */
	action?: ReactNode
}) {
	const top = caps[caps.length - 1]
	// Until the reader picks a level, follow what they own. The Collection
	// loads after the page, so this is derived, not copied into state once.
	const [picked, setPicked] = useState<number | null>(null)
	const level = picked ?? (limitBreak !== undefined ? caps[Math.min(limitBreak, caps.length - 1)] : top)
	// The fewest limit breaks a copy needs to reach this level: how many caps sit below it.
	const breaksNeeded = caps.filter((cap) => cap < level).length
	const unlock = unique && unlockLevel(unique)
	const uniqueLocked = unlock !== null && level < unlock
	const rootRef = useRef<HTMLDivElement>(null)
	const beforePick = useLimitBreak(rootRef, ".enc-section", level)
	/** A press. The slider sets the level itself: its numbers follow the thumb, with nothing to play. */
	const pick = (next: number) => {
		if (next === level) return
		beforePick()
		setPicked(next)
	}
	const step = (by: number) => pick(Math.min(top, Math.max(1, level + by)))
	// Where a level sits along the track, 0 to 1 (level 1 is the left end).
	const portion = (at: number) => (top > 1 ? (at - 1) / (top - 1) : 1)

	return (
		<Section
			id={id}
			title="Effects"
			count={effects.length}
			aside={
				<div className="flex flex-wrap items-center gap-2">
					{action}
					<Switch
						label="Limit break"
						options={caps.map((cap, index) => ({ value: cap, label: LIMIT_BREAK_WORDS[index] ?? String(index) }))}
						value={level}
						onChange={pick}
					/>
				</div>
			}
		>
			{/* The effects are the card's TYPE at work, so they take its colour (the
			    page's own is the character's). `display: contents`: only the variable. */}
			<div ref={rootRef} className="enc-fx" style={accent ? ({ "--fx": accent } as CSSProperties) : undefined}>
			{/* The level three ways: read it, drag it along a track that marks each
			    limit break's cap, or step it. The arrow keys move the track by one. */}
			<div className="enc-level">
				<p className="enc-level__now" aria-live="polite">
					<span>Level <b data-figure="">{level}{null}</b></span>
					<span className="enc-level__breaks">
						{breaksNeeded === 0 ? "No limit break needed" : breaksNeeded === caps.length - 1 ? "Needs max limit break" : `Needs limit break ${breaksNeeded}`}
					</span>
				</p>
				<div className="enc-level__track" style={{ "--p": portion(level) } as CSSProperties}>
					<input
						type="range" min={1} max={top} step={1} value={level} aria-label="Level"
						onChange={(event) => setPicked(Number(event.target.value))}
					/>
					{caps.map((cap, index) => (
						<span key={cap} className="enc-level__cap" data-reached={cap <= level} style={{ "--p": portion(cap) } as CSSProperties} aria-hidden="true">
							{LIMIT_BREAK_WORDS[index] ?? index}
						</span>
					))}
				</div>
				<div className="enc-level__steps">
					{STEPS.map((by) => (
						<button
							key={by} type="button" className="btn btn-sm" onClick={() => step(by)} disabled={by < 0 ? level <= 1 : level >= top}
							aria-label={`${Math.abs(by)} ${Math.abs(by) === 1 ? "level" : "levels"} ${by < 0 ? "down" : "up"}`}
						>
							{by < 0 ? <Minus aria-hidden="true" /> : <Plus aria-hidden="true" />}{Math.abs(by)}
						</button>
					))}
				</div>
			</div>

			{unique && (
				<div className="enc-unique" data-locked={uniqueLocked}>
					<span className="enc-unique__label">
						{uniqueLocked && <Lock aria-hidden="true" />}
						Unique effect
					</span>
					<span className="enc-unique__text">
						{unique.text}
						{uniqueAmounts(unique) && <span className="enc-unique__amounts">{uniqueAmounts(unique)}</span>}
					</span>
					{unlock !== null && <span className="enc-unique__level">{uniqueLocked ? "Unlocks at" : "From"} level {unlock}</span>}
				</div>
			)}

			<ul className="enc-effects">
				{effects.map((effect) => {
					const value = effect.values[level - 1] ?? null
					return (
						<li key={effect.type} className="enc-effect" data-locked={value === null}>
							<b className="enc-effect__value">{value === null ? <Lock aria-label="Locked" /> : <Figure>{effectValue(value, effect.format)}</Figure>}</b>
							<span className="enc-effect__text">
								<span className="enc-effect__name">{effect.name}</span>
								<span className="enc-effect__help">{value === null ? `Unlocks at level ${effect.unlock}` : effect.help}</span>
							</span>
						</li>
					)
				})}
			</ul>
			</div>
		</Section>
	)
}
