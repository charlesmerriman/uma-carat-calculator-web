/**
 * A borrowed parent's sparks, typed by hand (notes/team-trials-plan-2.md,
 * "Gated add-ons" 3), in Team Trials and on My team, each in its own look
 * (parentSkin.ts). A parent who is not one of the player's veterans (a
 * friend's or a rental uma) has no game file here, so the player copies what
 * the game's screen shows: her stat (blue), aptitude (pink) and unique
 * (green) spark, each with its stars, and any white ones.
 *
 * Every tap is an edit, saved the way the page saves the rest of the plan or
 * the team, so the window has no draft and no Cancel:
 * closing it keeps what was set. The rules are the server's
 * (parents.sparks_refusal), applied by utils/typedSparks.ts as the
 * buttons are pressed: one of each colour, each spark once, and the green
 * offered is her own unique skill.
 */

import { useState } from "react"
import { Loader2, X } from "lucide-react"
import type { CatalogueUma } from "../../types/pvpTeam"
import { findWhites, sparkFamily, sparkOf, typedSparks, withSpark, TYPED_SPARKS_MAX, type SparkBook, type SparkFamily } from "../../utils/typedSparks"
import type { ParentSkin } from "./parentSkin"

type Stars = 1 | 2 | 3
const STARS: Stars[] = [1, 2, 3]

/**
 * The stars a newly picked spark starts at. A blue, pink or green is what a
 * rental is chosen for, so it starts at 3; a white starts at 1. One tap on
 * the star buttons changes either.
 */
const START: Record<"colour" | "white", Stars> = { colour: 3, white: 1 }

export function SparkWindow({ skin, book, failed, uma, sparks, onChange, onClose }: {
	skin: ParentSkin
	/** The game's spark list; null while it loads, or when it failed (`failed`). */
	book: SparkBook | null
	failed: boolean
	/** The parent's outfit: her name heads the window, and her game id finds her unique skill. */
	uma: CatalogueUma
	sparks: number[] | undefined
	onChange: (sparks: number[]) => void
	onClose: () => void
}) {
	const { Window, Button, classes } = skin
	return (
		<Window
			title={`${uma.name}'s sparks`}
			onClose={onClose}
			foot={
				<Button go onClick={onClose}>
					Done
				</Button>
			}
		>
			{book ? (
				<SparkChoices skin={skin} book={book} uma={uma} sparks={sparks} onChange={onChange} />
			) : (
				// Nothing to choose from without the list: the window opens anyway and says why.
				<div className={classes.body}>
					{failed ? (
						<p className={classes.note}>Didn&apos;t load</p>
					) : (
						<p className={classes.loading} role="status">
							<Loader2 aria-hidden="true" />
							Loading…
						</p>
					)}
				</div>
			)}
		</Window>
	)
}

/** The window's body once the list is in: each colour's row, then the white ones and the search for more. */
function SparkChoices({ skin, book, uma, sparks, onChange }: {
	skin: ParentSkin
	book: SparkBook
	uma: CatalogueUma
	sparks: number[] | undefined
	onChange: (sparks: number[]) => void
}) {
	const { SearchBox, classes } = skin
	const [query, setQuery] = useState("")
	const unique = uma.game_id != null ? book.uniques.get(uma.game_id) : undefined
	const set = (family: SparkFamily, stars: Stars | null) => onChange(withSpark(sparks, book, family, stars))
	const whites = typedSparks(sparks, book).filter((spark) => spark.kind !== "stat" && spark.kind !== "aptitude" && spark.kind !== "unique")
	// At the server's cap nothing new is offered: no search, and no colour where she has none.
	// Changing stars, swapping a colour or removing one adds nothing, so those stay.
	const full = (sparks?.length ?? 0) >= TYPED_SPARKS_MAX
	const found = full ? [] : findWhites(book, query, sparks)

	return (
		<div className={classes.sparkBody}>
			<ColourRow classes={classes} label="Stat" kind="stat" families={book.stats} sparks={sparks} full={full} onSet={set} />
			<ColourRow classes={classes} label="Aptitude" kind="aptitude" families={book.aptitudes} sparks={sparks} full={full} onSet={set} />
			{unique && <ColourRow classes={classes} label="Unique" kind="unique" families={[unique]} sparks={sparks} full={full} onSet={set} />}

			<h3 className={classes.heading}>Skills and races</h3>
			{whites.length > 0 && (
				<ul className={classes.whites}>
					{whites.map((spark) => {
						const family = book.whites.find((each) => each.family === sparkFamily(spark.id))
						return (
							<li key={spark.id}>
								<span>{spark.name}</span>
								{family && <StarButtons classes={classes} name={spark.name} value={spark.stars as Stars} onPick={(stars) => set(family, stars)} />}
								<button type="button" className={classes.drop} aria-label={`Remove ${spark.name}`} onClick={() => family && set(family, null)}>
									<X aria-hidden="true" />
								</button>
							</li>
						)
					})}
				</ul>
			)}
			{!full && (
				<SearchBox label="Add a skill or race" hint="Add a skill or race" value={query} onChange={setQuery} />
			)}
			{found.length > 0 && (
				<div className={classes.found}>
					{found.map((family) => (
						<button
							key={family.family}
							type="button"
							className={classes.chip}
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
	)
}

/** One colour's names as buttons, the chosen one pressed (press it again to take it off), and its stars. */
function ColourRow({ classes, label, kind, families, sparks, full, onSet }: {
	classes: ParentSkin["classes"]
	label: string
	kind: "stat" | "aptitude" | "unique"
	families: SparkFamily[]
	sparks: number[] | undefined
	/** She holds the most sparks a parent can: a row with none chosen can't add one. */
	full: boolean
	onSet: (family: SparkFamily, stars: Stars | null) => void
}) {
	const chosen = families.find((family) => sparkOf(sparks, family.family) !== null)
	const id = chosen ? sparkOf(sparks, chosen.family) : null
	const stars = chosen ? (STARS.find((each) => chosen.ids[each] === id) ?? null) : null
	return (
		<>
			<h3 className={classes.heading}>{label}</h3>
			<div className={classes.row}>
				<div className={classes.chips} role="group" aria-label={label}>
					{families.map((family) => {
						const on = family === chosen
						return (
							<button
								key={family.family}
								type="button"
								className={classes.chip}
								data-spark={kind}
								aria-pressed={on}
								disabled={full && !chosen}
								onClick={() => onSet(family, on ? null : (stars ?? START.colour))}
							>
								{family.name}
							</button>
						)
					})}
				</div>
				{chosen && stars !== null && <StarButtons classes={classes} name={chosen.name} value={stars} onPick={(next) => onSet(chosen, next)} />}
			</div>
		</>
	)
}

function StarButtons({ classes, name, value, onPick }: { classes: ParentSkin["classes"]; name: string; value: Stars; onPick: (stars: Stars) => void }) {
	return (
		<div className={classes.stars} role="group" aria-label={`${name} stars`}>
			{STARS.map((stars) => (
				<button key={stars} type="button" aria-pressed={stars === value} aria-label={`${stars} ${stars === 1 ? "star" : "stars"}`} onClick={() => onPick(stars)}>
					{"★".repeat(stars)}
				</button>
			))}
		</div>
	)
}
