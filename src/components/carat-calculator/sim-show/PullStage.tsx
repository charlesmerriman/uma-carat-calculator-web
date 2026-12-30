import { useLayoutEffect, useMemo, useRef } from "react"
import type { CSSProperties, ReactNode } from "react"
import { SsrGlow } from "../../SsrGlow"
import { CardBack } from "./CardBack"
import { PullWall } from "./PullWall"
import { Rosette } from "./Rosette"
import { ShowCanvas } from "./ShowCanvas"
import { PRISM, type Burst } from "./particles"
import { isHeld, type PullTier } from "./pullTiers"
import { TURN_MS, WALL_MS, type Reveal } from "./revealTimes"
import { tileMiddle, wallShape } from "./wall"

/** One place on the stage. */
export interface StageCard {
	/** Its pull, or its card on a haul. */
	key: string
	/** Null until it is pulled: a card back. */
	tier: PullTier | null
	/** The site's own frame, or the box of a result without a name. */
	face: ReactNode
	/** An SSR or ★3, whoever she is: the game's glow stands behind her. */
	glows: boolean
	label: ReactNode
	/** On a haul: the pull she first came on, counted from 0 in this press. Her tile of the wall. */
	tile?: number
}

/** A CSS time. */
const ms = (value: number | null | undefined) => (value == null ? undefined : `${Math.round(value)}ms`)

/** The number of columns that lets this many cards be largest on a stage of about this shape, `tall` being a card's height to its width. */
function haulShape(count: number, width: number, height: number, tall: number): { columns: number; rows: number } {
	const LABEL = 28
	const shapes = Array.from({ length: count }, (_, index) => ({ columns: index + 1, rows: Math.ceil(count / (index + 1)) }))
	const cardWidth = ({ columns, rows }: { columns: number; rows: number }) => Math.min(width / columns, (height / rows - LABEL) / tall)
	return shapes.reduce((best, shape) => (cardWidth(shape) > cardWidth(best) ? shape : best))
}

/**
 * Where a run's cards turn over: ten at a time, or, after a "Pull all", every SSR
 * and ★3 it gave (the haul), risen out of a wall of all its pulls.
 *
 * WHAT IS ON IT IS ALREADY SETTLED. `reveal` only says when each thing shows
 * (revealTimes.ts); with it null everything is in its final place, which is what
 * a skip, a hidden tab, less motion and the end of the show all come to. The
 * movement is CSS (simShow.css) on transform and opacity, so React draws once at
 * the press and once at the end.
 *
 * The ten's places are always laid out, under a haul too, so the stage never
 * changes height and the buttons under it never move.
 */
export function PullStage({ uma, ten, haul, wall, reveal, dealt }: {
	uma: boolean
	ten: StageCard[]
	/** Null when the ten are what shows. */
	haul: StageCard[] | null
	/** Every pull of a "Pull all", while it plays. */
	wall: PullTier[] | null
	/** Null at rest. */
	reveal: Reveal | null
	/** The ten come in as a new hand, not off the backs already lying there. */
	dealt: boolean
}) {
	const stageRef = useRef<HTMLDivElement>(null)
	const shown = haul ?? ten

	// Each card of a haul rises from its own tile of the wall. Measured once, before the first frame is painted.
	useLayoutEffect(() => {
		const stage = stageRef.current
		const canvas = stage?.querySelector<HTMLElement>(".sim-wall")
		if (!stage || !canvas || !haul || !wall) return
		const area = canvas.getBoundingClientRect()
		const shape = wallShape(wall.length, area.width, area.height)
		haul.forEach((card, slot) => {
			const place = stage.querySelector<HTMLElement>(`.sim-haul [data-slot="${slot}"]`)
			if (!place) return
			const box = place.getBoundingClientRect()
			const tile = tileMiddle(shape, card.tile ?? 0)
			place.style.setProperty("--dx", `${area.left + tile.x - box.left - box.width / 2}px`)
			place.style.setProperty("--dy", `${area.top + tile.y - box.top - box.height / 2}px`)
		})
	}, [haul, wall])

	const bursts = useMemo(() => {
		if (!reveal) return []
		return shown.flatMap((card, slot): Burst[] =>
			card.tier === "top" && reveal.turns[slot] !== null
				? [{
						kind: "sparks", at: reveal.turns[slot] + TURN_MS * 0.5, colors: PRISM, count: shown.length > 10 ? 10 : 20,
						x: 0.5, y: 0.5, over: `${haul ? ".sim-haul " : ""}[data-slot="${slot}"]`,
					}]
				: []
		)
	}, [reveal, shown, haul])

	const lights = reveal?.lights
	const place = (card: StageCard, slot: number, timed: Reveal | null) => (
		<Place key={card.key} card={card} slot={slot} uma={uma} reveal={timed} dealt={dealt && !haul} />
	)
	const wide = haul && haulShape(haul.length, 616, 250, uma ? 1 : 4 / 3)
	const narrow = haul && haulShape(haul.length, 312, 230, uma ? 1 : 4 / 3)
	return (
		<div
			ref={stageRef}
			className="sim-stage"
			style={{ "--down": ms(lights?.down), "--up": ms(lights?.up), "--sim-turn": ms(TURN_MS) } as CSSProperties}
			data-lights={lights ? "" : undefined}
		>
			{lights && <span className="sim-lights" aria-hidden="true"><span className="sim-beam" /><span className="sim-beam sim-beam--right" /></span>}
			{wall && reveal && <PullWall tiers={wall} />}
			<ol
				className={`sim-grid grid grid-cols-5 gap-x-2 gap-y-2.5 sm:gap-x-4 ${haul ? "invisible" : ""} ${wall && !haul && reveal ? "sim-after-wall" : ""}`}
				style={{ "--from": ms(WALL_MS) } as CSSProperties}
			>
				{ten.map((card, slot) => place(card, slot, haul ? null : reveal))}
			</ol>
			{haul && (
				<div className="sim-haul-box">
					<ol
						className={`sim-grid sim-haul ${uma ? "sim-haul--uma" : ""}`}
						style={{ "--columns-wide": wide?.columns, "--rows-wide": wide?.rows, "--columns-narrow": narrow?.columns, "--rows-narrow": narrow?.rows } as CSSProperties}
					>
						{haul.map((card, slot) => place(card, slot, reveal))}
					</ol>
				</div>
			)}
			{bursts.length > 0 && <ShowCanvas bursts={bursts} />}
		</div>
	)
}

/** One card: its back until it is pulled, then what it is. */
function Place({ card, slot, uma, reveal, dealt }: { card: StageCard; slot: number; uma: boolean; reveal: Reveal | null; dealt: boolean }) {
	const turn = reveal?.turns[slot] ?? null
	const turning = turn !== null
	const held = turning && isHeld(card.tier)
	const ceremony = reveal?.ceremonies.find((one) => one.slot === slot)
	const tell = reveal?.tells[slot] ?? null
	// Whole shakes of a held card, 130 ms each, from its first light to its turn.
	const shakes = held && tell !== null ? Math.floor(((ceremony?.at ?? turn) - tell - 100) / 130) : 0
	return (
		<li
			className="sim-place"
			data-tier={card.tier ?? undefined}
			data-turning={turning ? "" : undefined}
			data-held={held ? "" : undefined}
			data-dealt={turning && dealt ? "" : undefined}
			data-lifted={turning && card.tile !== undefined ? "" : undefined}
			// It goes to its ceremony, and its place is empty until it is back.
			data-leaves={ceremony ? "" : undefined}
			style={turning ? ({ "--at": ms(turn), "--tell": ms(tell), "--shakes": shakes, "--leave": ms(ceremony?.at), "--deal": ms(slot * 14) } as CSSProperties) : undefined}
		>
			<span data-slot={slot} className={`sim-box ${uma ? "aspect-square" : "aspect-3/4"}`}>
				{card.tier !== null && card.glows && <span className="sim-glow"><SsrGlow uma={uma} /></span>}
				{held && <span className="sim-seam" />}
				<span className="sim-body">
					{card.tier !== null && (
						<span className="sim-face">
							{card.face}
							{turning && (card.tier === "middle" || card.tier === "top") && <span className="sim-sheen" />}
						</span>
					)}
					{(card.tier === null || turning) && <span className="sim-back"><CardBack uma={uma} /></span>}
				</span>
				{turning && card.tier === "top" && <span className="sim-ring" />}
				{turning && reveal?.flash === slot && <span className="sim-flash" />}
				{card.tier === "yours" && <Rosette tails={false} className="sim-mark" />}
			</span>
			<span className="sim-label">{card.label}</span>
		</li>
	)
}
