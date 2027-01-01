/**
 * A lineage's drawing: a parent's card with her sparks and her own two
 * parents, the spark chip itself, and the switch that names every spark. The
 * Collection's veteran card and the Team Trials race page both draw a
 * veteran's parents, and a planned runner's, with these.
 *
 * ALL SPARKS (a tester, 2026-12-22: the white and the parents' own sparks
 * couldn't be seen). At rest a parent names her coloured sparks and counts her
 * white ones, and a grandparent shows her blue one. With the switch on, every
 * spark of all six is named, and "Group races" folds each uma's race sparks
 * into one entry that opens. One choice each for every card on the page
 * (services/lineageSparksStore.ts), so two parents side by side stay alike.
 */

import { useState, type ReactNode } from "react"
import { flushSync } from "react-dom"
import { Check, ChevronDown } from "lucide-react"
import { FramedUma } from "../FramedUma"
import { useMaxCode } from "../../motion/play"
import { setAllSparks, setGroupRaces, useAllSparks, useGroupRaces } from "../../services/lineageSparksStore"
import type { CatalogueUma } from "../../types/pvpTeam"
import { hoverCardProps } from "../../utils/hoverCards"
import { gradeLabel } from "../../utils/veteranGrade"
import { isColoredSpark, statSpark, whiteSparkCount, type GameIdIndex, type Parent, type Relative, type Spark } from "../../utils/veteranGameData"

/** An inset surface, the veteran card's own. */
const INSET = "border border-edge bg-gray-900/40"

function Stars({ count }: { count: number }) {
	return (
		<>
			<span className="tracking-tighter text-brand" aria-hidden="true">
				{"★".repeat(count)}
			</span>
			<span className="sr-only">, {count === 1 ? "1 star" : `${count} stars`}</span>
		</>
	)
}

/** One spark, tinted by its kind, its stars after the name. */
export function SparkChip({ spark, small = false }: { spark: Spark; small?: boolean }) {
	return (
		<span
			className={`spark-chip inline-flex max-w-full items-center gap-1 rounded-full text-gray-100 ${small ? "px-2 py-px text-[11px] leading-4" : "px-2.5 py-0.5 text-xs"}`}
			data-spark={spark.kind}
		>
			<span className="truncate">{spark.name}</span>
			<Stars count={spark.stars} />
		</span>
	)
}

const THEME_SWITCH = "inline-flex min-h-8 items-center gap-1.5 rounded-full border px-3 text-xs font-semibold transition"

/** A switch in the page's own look: the theme's pill, or `className` (the race page's is the game's). */
function Switch({ on, onChange, className, children }: { on: boolean; onChange: (on: boolean) => void; className?: string; children: ReactNode }) {
	return (
		<button
			type="button"
			aria-pressed={on}
			onClick={() => onChange(!on)}
			className={
				className ??
				`${THEME_SWITCH} ${on ? "border-brand/60 bg-brand/10 text-brand" : "border-gray-600 text-gray-300 hover:border-gray-500 hover:text-gray-100"}`
			}
		>
			<Check className="h-3.5 w-3.5" aria-hidden="true" />
			{children}
		</button>
	)
}

const loadAllSparks = () => import("../../motion/max/allSparks")

/** "All sparks", beside the heading over a lineage. */
export function AllSparksSwitch({ className }: { className?: string }) {
	const motion = useMaxCode(loadAllSparks)
	const turn = (all: boolean) => {
		if (!motion) return setAllSparks(all)
		const play = motion.beforeSparks(all)
		flushSync(() => setAllSparks(all))
		play()
	}
	return (
		<Switch on={useAllSparks()} onChange={turn} className={className}>
			All sparks
		</Switch>
	)
}

/** "Group races", only while every spark is named: at rest the race sparks are in the white count already. */
export function GroupRacesSwitch({ className }: { className?: string }) {
	const group = useGroupRaces()
	if (!useAllSparks()) return null
	return (
		<Switch on={group} onChange={setGroupRaces} className={className}>
			Group races
		</Switch>
	)
}

/** One uma's sparks as a wrapping row of small chips, her race sparks as one entry while "Group races" is on. */
function SparkRow({ sparks }: { sparks: readonly Spark[] }) {
	const group = useGroupRaces()
	const [open, setOpen] = useState(false)
	const races = sparks.filter((spark) => spark.kind === "race")
	const chips = (list: readonly Spark[]) => list.map((spark) => <SparkChip key={spark.id} spark={spark} small />)
	// A lone race takes no more room than an entry that hides it.
	if (!group || races.length < 2) return <div className="flex flex-wrap gap-1" data-sparks>{chips(sparks)}</div>
	return (
		<div className="flex flex-wrap gap-1" data-sparks>
			{chips(sparks.filter((spark) => spark.kind !== "race"))}
			{/* z-2: on a plan's parent the whole card is one press (teamTrials.css .g-parent__change), and this lies over it. */}
			<button type="button" aria-expanded={open} onClick={() => setOpen(!open)} className="spark-chip spark-races relative z-2 inline-flex items-center gap-1 rounded-full">
				{races.length} race sparks
				<ChevronDown className={`h-3 w-3 ${open ? "rotate-180" : ""}`} aria-hidden="true" />
			</button>
			{open && chips(races)}
		</div>
	)
}

/**
 * One parent out of a veteran's lineage (LineageCard draws her). Exported for
 * the Team Trials race page, which draws a runner's lineage the same way
 * (notes/team-trials-plan-2.md, PR 4); there it sits under a wrapper that
 * points the theme's colours at the game's palette (teamTrials.css, "A
 * runner's deck and lineage").
 */
export function ParentCard({ parent, byGameId, oshiIds }: { parent: Parent; byGameId: GameIdIndex; oshiIds: ReadonlySet<number> }) {
	const uma = parent.cardId === null ? undefined : byGameId.umas.get(parent.cardId)
	const grade = gradeLabel(parent.grade)
	return <LineageCard uma={uma} line={grade ? `Parent · ${grade}` : "Parent"} sparks={parent.sparks} grandparents={parent.grandparents} byGameId={byGameId} oshiIds={oshiIds} />
}

/**
 * A parent's card: who she is, her coloured sparks, a count of her white
 * ones, and her two parents with their blue spark; or, with "All sparks" on,
 * every spark of the three. It takes the pieces and
 * not a `Parent`, because a Team Trials plan's parent is not out of anyone's
 * lineage: she is a whole veteran, whose own two parents are the
 * grandparents here, or a borrowed uma with typed sparks
 * (team-trials/PlannedRunnerColumn.tsx ParentPlace). One drawing, so a
 * plan's parents and a veteran's read the same.
 *
 * `action`, `aside` and `children` are the plan's: a button at the end of her
 * name's line, one at the end of her white count's line (neither makes the
 * card taller), and a row under both. A card with an action is pressed as a
 * whole, so its portraits open no uma card of their own.
 */
export function LineageCard({ uma, line, sparks, grandparents, byGameId, oshiIds, className = "", action, aside, children }: {
	uma: CatalogueUma | undefined
	/** Under her name: "Parent · UG5". */
	line: string
	/** Null when they aren't on record (or not in yet): no row is drawn for them. */
	sparks: readonly Spark[] | null
	grandparents: readonly Relative[]
	/** Only its umas are read, to name the grandparents. */
	byGameId: Pick<GameIdIndex, "umas">
	oshiIds: ReadonlySet<number>
	className?: string
	action?: ReactNode
	aside?: ReactNode
	children?: ReactNode
}) {
	const all = useAllSparks()
	const whites = sparks?.filter((spark) => !isColoredSpark(spark)).length ?? 0
	// With every spark named there is nothing left to count.
	const whiteCount = whites > 0 && !all ? <span className="text-[11px] text-gray-400" data-white-count>+ {whiteSparkCount(whites)}</span> : null
	const cardOf = (id: number | undefined) => (action ? undefined : hoverCardProps("uma", id))
	return (
		<div className={`flex min-w-0 flex-col gap-2 rounded-xl p-2.5 ${INSET}${className && ` ${className}`}`} data-lineage>
			<div className="flex min-w-0 items-center gap-2.5">
				<FramedUma src={uma?.portrait ?? null} layers={uma?.portrait_layers} small={uma?.portrait_layers_small} oshi={uma ? oshiIds.has(uma.id) : false} alt="" className="w-11 shrink-0" hover={cardOf(uma?.id)} />
				<span className="flex min-w-0 flex-col">
					<span className="truncate text-sm font-semibold text-gray-100">{uma?.name ?? "Unknown uma"}</span>
					<span className="truncate text-xs text-gray-400">{line}</span>
				</span>
				{action}
			</div>
			{sparks && <SparkRow sparks={all ? sparks : sparks.filter(isColoredSpark)} />}
			{aside ? (
				<div className="flex items-center justify-between gap-2">
					{whiteCount ?? <span />}
					{aside}
				</div>
			) : (
				whiteCount
			)}
			{children}
			{/* The rule and its room are a box around the list: the race page's reset takes a list's own padding. */}
			{grandparents.length > 0 && (
				<div className="border-t border-edge pt-2">
					<ul className={`flex flex-col ${all ? "gap-3" : "gap-1.5"}`}>
						{grandparents.map((grandparent) => {
							const gpUma = grandparent.cardId === null ? undefined : byGameId.umas.get(grandparent.cardId)
							return <GrandparentRow key={grandparent.position} uma={gpUma} sparks={grandparent.sparks} oshi={gpUma ? oshiIds.has(gpUma.id) : false} hover={cardOf(gpUma?.id)} />
						})}
					</ul>
				</div>
			)}
		</div>
	)
}

/**
 * A grandparent's line under her daughter: who she is and her blue spark, or
 * every spark of hers with "All sparks" on. `action`: My team's buttons at the
 * end of the line, where she can still be picked (pvp/MemberParents.tsx).
 */
export function GrandparentRow({ uma, sparks, oshi, hover, action }: { uma: CatalogueUma | undefined; sparks: readonly Spark[]; oshi: boolean; hover?: Record<string, string>; action?: ReactNode }) {
	const all = useAllSparks()
	const blue = statSpark({ sparks })
	return (
		<li className="flex min-w-0 flex-col gap-1.5 text-xs text-gray-300" data-kin>
			<div className="flex min-w-0 items-center gap-2">
				<FramedUma src={uma?.portrait ?? null} layers={uma?.portrait_layers} small={uma?.portrait_layers_small} oshi={oshi} alt="" className="w-6.5 shrink-0" hover={hover} />
				<span className="min-w-0 flex-1 truncate">{uma?.name ?? "Unknown uma"}</span>
				{blue && !all && (
					<span className="shrink-0 whitespace-nowrap" data-kin-blue>
						{blue.name} <Stars count={blue.stars} />
					</span>
				)}
				{action}
			</div>
			{all && sparks.length > 0 && <SparkRow sparks={sparks} />}
		</li>
	)
}
