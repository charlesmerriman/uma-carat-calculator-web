/**
 * The sparks a list of the player's veterans is filtered by: SparkRows, the
 * panel's three rows, and SparkNeeds, a line for each spark asked for, under
 * the panel with the other active choices and in view with it folded.
 *
 * The rows only choose WHICH spark; how many stars and whose is set on its
 * line. Blue and pink are the game's fixed fifteen names. There are hundreds of
 * green and white ones, so those are searched, and only the ones these veterans
 * hold are found. The rules are utils/veteranFilters.ts.
 */

import { useState, type CSSProperties, type ReactNode } from "react"
import { Search, X } from "lucide-react"
import { OguriLoading } from "../OguriLoading"
import type { VeteranFilters } from "../../hooks/useVeteranFilters"
import type { SparkKind } from "../../types/trainedUma"
import {
	SPARK_PLACES, SPARK_PLACE_LABELS, changeNeed, findSparks, isSameSpark, mostStars, toggleNeed,
	type SparkChoice, type SparkPlace,
} from "../../utils/veteranFilters"

/** The coloured kinds' dots; every white one takes the dot's own grey. */
const DOTS: Partial<Record<SparkKind, string>> = {
	stat: "var(--color-spark-stat)",
	aptitude: "var(--color-spark-aptitude)",
	unique: "var(--color-spark-unique)",
}

const BLUE = ["Speed", "Stamina", "Power", "Guts", "Wit"]
const PINK = ["Turf", "Dirt", "Sprint", "Mile", "Medium", "Long", "Front Runner", "Pace Chaser", "Late Surger", "End Closer"]
/** A style's chip, as the Style row says it. */
const CHIP_WORDS: Readonly<Record<string, string>> = { "Front Runner": "Front", "Pace Chaser": "Pace", "Late Surger": "Late", "End Closer": "End" }

const SEARCH = "Search your veterans' sparks"

function Dot({ kind }: { kind: SparkKind }) {
	return <span className="enc-dot" style={{ "--dot": DOTS[kind] } as CSSProperties} aria-hidden="true" />
}

/** `waiting` keeps the row's place while who holds what is on its way; `said` is the one word for all three rows. */
function Row({ label, waiting, said, children }: { label: string; waiting: boolean; said?: boolean; children: ReactNode }) {
	return (
		<div role="group" aria-label={label} className="enc-filter enc-filter--wide">
			<span className="enc-filter__label" aria-hidden="true">{label}</span>
			<div className={`enc-filter__chips${waiting ? " enc-filter__chips--waiting" : ""}`}>
				{children}
				{waiting && said && <OguriLoading in="row" className="">Loading</OguriLoading>}
			</div>
		</div>
	)
}

export function SparkRows({ filters }: { filters: VeteranFilters }) {
	const { window, picks, change, offer } = filters
	const [query, setQuery] = useState("")
	const { sparks } = offer
	if (sparks === "failed") {
		return (
			<div role="group" aria-label="Sparks" className="enc-filter enc-filter--wide">
				<span className="enc-filter__label" aria-hidden="true">Sparks</span>
				<span className="enc-filter__said">Didn&apos;t load</span>
			</div>
		)
	}
	const waiting = sparks === "loading"
	const toggle = (spark: SparkChoice) => change({ needs: toggleNeed(picks.needs, spark, window) })
	const chips = (kind: SparkKind, names: readonly string[]) =>
		names.map((name) => (
			<button
				key={name}
				type="button"
				className="enc-chip"
				// A style's short word would otherwise rename the chip for a screen reader.
				aria-label={name}
				aria-pressed={picks.needs.some((need) => isSameSpark(need, { kind, name }))}
				onClick={() => toggle({ kind, name })}
			>
				<Dot kind={kind} />
				{CHIP_WORDS[name] ?? name}
			</button>
		))
	return (
		<>
			<Row label="Blue sparks" waiting={waiting} said>{chips("stat", BLUE)}</Row>
			<Row label="Pink sparks" waiting={waiting}>{chips("aptitude", PINK)}</Row>
			<Row label="Green, white" waiting={waiting}>
				<label className="enc-find">
					<Search aria-hidden="true" />
					<input type="search" aria-label={SEARCH} placeholder={SEARCH} value={query} onChange={(event) => setQuery(event.target.value)} />
				</label>
				{!waiting &&
					findSparks(sparks, query, picks.needs).map((spark) => (
						<button
							key={`${spark.kind}:${spark.name}`}
							type="button"
							className="enc-chip"
							onClick={() => {
								toggle(spark)
								setQuery("")
							}}
						>
							<Dot kind={spark.kind} />
							{spark.name}
						</button>
					))}
			</Row>
		</>
	)
}

/**
 * A name too long to sit beside its menus on a phone, which takes a line of its
 * own over them: past twenty letters (most green sparks, few white ones), or
 * with one word wider than its column there ("Straightaway Adept").
 */
const LONG_NAME = /^.{21}|\S{9}/

/** "Medium [3★+] [On her] x", a line for each spark asked for. No place to choose where only her own count. */
export function SparkNeeds({ filters }: { filters: VeteranFilters }) {
	const { window, picks, change } = filters
	const places = SPARK_PLACES[window]
	if (picks.needs.length === 0) return null
	return (
		<ul className="enc-needs" aria-label="Sparks">
			{picks.needs.map((need) => (
				<li key={`${need.kind}:${need.name}`} className={`enc-need${places.length > 1 ? "" : " enc-need--her"}${LONG_NAME.test(need.name) ? " enc-need--long" : ""}`}>
					<span className="enc-need__name">
						<Dot kind={need.kind} />
						{need.name}
					</span>
					<label className="enc-grade">
						<select aria-label={`${need.name} spark, fewest stars`} value={need.stars} onChange={(event) => change({ needs: changeNeed(picks.needs, need, { stars: Number(event.target.value) }) })}>
							{Array.from({ length: mostStars(need.kind, need.where) }, (_, index) => (
								<option key={index} value={index + 1}>{index + 1}★+</option>
							))}
						</select>
					</label>
					{places.length > 1 && (
						<label className="enc-grade">
							<select aria-label={`${need.name} spark, whose`} value={need.where} onChange={(event) => change({ needs: changeNeed(picks.needs, need, { where: event.target.value as SparkPlace }) })}>
								{places.map((place) => <option key={place} value={place}>{SPARK_PLACE_LABELS[place]}</option>)}
							</select>
						</label>
					)}
					<button type="button" aria-label={`Remove the ${need.name} spark`} onClick={() => change({ needs: toggleNeed(picks.needs, need, window) })}>
						<X aria-hidden="true" />
					</button>
				</li>
			))}
		</ul>
	)
}
