/**
 * A borrowed parent's sparks, typed by hand (notes/team-trials-plan-2.md,
 * "Gated add-ons" 3). A parent who is not one of the player's veterans (a
 * friend's or a rental uma) has no game file here, so the player copies what
 * the game's screen shows: her stat (blue), aptitude (pink) and unique
 * (green) spark, each with its stars, and any white ones.
 *
 * Every tap is an edit of the plan, saved the way the page saves the rest of
 * it (hooks/useTrialsLineups.ts), so the window has no draft and no Cancel:
 * closing it keeps what was set. The rules are the server's
 * (team_trials_plans._check_sparks), applied by utils/typedSparks.ts as the
 * buttons are pressed: one of each colour, each spark once, and the green
 * offered is her own unique skill.
 */

import { useState } from "react"
import { Search, X } from "lucide-react"
import type { CatalogueUma } from "../../types/pvpTeam"
import { findWhites, sparkFamily, sparkOf, typedSparks, withSpark, type SparkBook, type SparkFamily } from "../../utils/typedSparks"
import { GameButton, GameWindow } from "./gamePieces"

type Stars = 1 | 2 | 3
const STARS: Stars[] = [1, 2, 3]

/**
 * The stars a newly picked spark starts at. A blue, pink or green is what a
 * rental is chosen for, so it starts at 3; a white starts at 1. One tap on
 * the star buttons changes either.
 */
const START: Record<"colour" | "white", Stars> = { colour: 3, white: 1 }

export function SparkWindow({ book, uma, sparks, onChange, onClose }: {
	book: SparkBook
	/** The parent's outfit: her name heads the window, and her game id finds her unique skill. */
	uma: CatalogueUma
	sparks: number[] | undefined
	onChange: (sparks: number[]) => void
	onClose: () => void
}) {
	const [query, setQuery] = useState("")
	const unique = uma.game_id != null ? book.uniques.get(uma.game_id) : undefined
	const set = (family: SparkFamily, stars: Stars | null) => onChange(withSpark(sparks, book, family, stars))
	const whites = typedSparks(sparks, book).filter((spark) => spark.kind !== "stat" && spark.kind !== "aptitude" && spark.kind !== "unique")
	const found = findWhites(book, query, sparks)

	return (
		<GameWindow
			title={`${uma.name}'s sparks`}
			onClose={onClose}
			foot={
				<GameButton go onClick={onClose}>
					Done
				</GameButton>
			}
		>
			<div className="g-dialog__body g-sparks">
				<ColourRow label="Stat" kind="stat" families={book.stats} sparks={sparks} onSet={set} />
				<ColourRow label="Aptitude" kind="aptitude" families={book.aptitudes} sparks={sparks} onSet={set} />
				{unique && <ColourRow label="Unique" kind="unique" families={[unique]} sparks={sparks} onSet={set} />}

				<h3 className="g-sub">Skills and races</h3>
				{whites.length > 0 && (
					<ul className="g-sparks__whites">
						{whites.map((spark) => {
							const family = book.whites.find((each) => each.family === sparkFamily(spark.id))
							return (
								<li key={spark.id}>
									<span>{spark.name}</span>
									{family && <StarButtons name={spark.name} value={spark.stars as Stars} onPick={(stars) => set(family, stars)} />}
									<button type="button" className="g-sparks__drop" aria-label={`Remove ${spark.name}`} onClick={() => family && set(family, null)}>
										<X aria-hidden="true" />
									</button>
								</li>
							)
						})}
					</ul>
				)}
				<label className="g-search">
					<span className="sr-only">Add a skill or race</span>
					<Search aria-hidden="true" />
					<input className="g-input" type="search" placeholder="Add a skill or race" value={query} onChange={(change) => setQuery(change.target.value)} />
				</label>
				{found.length > 0 && (
					<div className="g-sparks__chips g-sparks__found">
						{found.map((family) => (
							<button
								key={family.family}
								type="button"
								className="g-sparks__chip"
								onClick={() => {
									set(family, START.white)
									setQuery("")
								}}
							>
								{family.name}
							</button>
						))}
					</div>
				)}
			</div>
		</GameWindow>
	)
}

/** One colour's names as buttons, the chosen one pressed (press it again to take it off), and its stars. */
function ColourRow({ label, kind, families, sparks, onSet }: {
	label: string
	kind: "stat" | "aptitude" | "unique"
	families: SparkFamily[]
	sparks: number[] | undefined
	onSet: (family: SparkFamily, stars: Stars | null) => void
}) {
	const chosen = families.find((family) => sparkOf(sparks, family.family) !== null)
	const id = chosen ? sparkOf(sparks, chosen.family) : null
	const stars = chosen ? (STARS.find((each) => chosen.ids[each] === id) ?? null) : null
	return (
		<>
			<h3 className="g-sub">{label}</h3>
			<div className="g-sparks__row">
				<div className="g-sparks__chips" role="group" aria-label={label}>
					{families.map((family) => {
						const on = family === chosen
						return (
							<button
								key={family.family}
								type="button"
								className="g-sparks__chip"
								data-spark={kind}
								aria-pressed={on}
								onClick={() => onSet(family, on ? null : (stars ?? START.colour))}
							>
								{family.name}
							</button>
						)
					})}
				</div>
				{chosen && stars !== null && <StarButtons name={chosen.name} value={stars} onPick={(next) => onSet(chosen, next)} />}
			</div>
		</>
	)
}

function StarButtons({ name, value, onPick }: { name: string; value: Stars; onPick: (stars: Stars) => void }) {
	return (
		<div className="g-seg g-sparks__stars" role="group" aria-label={`${name} stars`}>
			{STARS.map((stars) => (
				<button key={stars} type="button" aria-pressed={stars === value} aria-label={`${stars} ${stars === 1 ? "star" : "stars"}`} onClick={() => onPick(stars)}>
					{"★".repeat(stars)}
				</button>
			))}
		</div>
	)
}
