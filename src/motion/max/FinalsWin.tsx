import { useRef } from "react"
import { createPortal } from "react-dom"
import { ImageDown, Trophy, X } from "lucide-react"
import { FramedUma } from "../../components/FramedUma"
import type { RaceEvent } from "../../types"
import type { CatalogueUma } from "../../types/pvpTeam"
import { splitEventName } from "../../utils/pvpEvent"
import { SMALL_PICTURE_WIDTH, smallCopy } from "../../utils/smallArt"
import { throwPaper } from "./confetti"
import { cardShown, type FinalsWon } from "./finalsWon"
import { useCard } from "./useCard"
import "./finalsWin.css"

/**
 * THE FINALS ARE WON. The moment a player logs 1st, a card with the event's own
 * picture comes up, their winner steps up in front of it and a cup is pinned on
 * her. Once for each event, and useCard.ts is why it holds nothing up.
 */

const STAY_MS = 7_000
const PAPER_AT_MS = 620

function play(card: HTMLElement, canvas: HTMLCanvasElement): () => void {
	const part = (name: string) => [...card.querySelectorAll<HTMLElement>(`.finals-win__${name}`)]
	const animations = [
		card.animate(
			[{ transform: "translateY(26px) scale(0.94)", opacity: 0 }, { transform: "none", opacity: 1 }],
			{ duration: 320, easing: "cubic-bezier(0.2, 0.9, 0.3, 1.15)" }
		),
		// Up out of the picture's lower edge, one after the other when there are three.
		...part("uma").map((uma, index) => uma.animate(
			[
				{ transform: "translateY(70%) scale(0.86)", opacity: 0 },
				{ transform: "translateY(-7%) scale(1.03)", opacity: 1, offset: 0.7 },
				{ transform: "none" },
			],
			{ duration: 560, delay: 180 + index * 90, easing: "ease-out", fill: "backwards" }
		)),
		...part("cup").map((cup) => cup.animate(
			[{ transform: "scale(0) rotate(-40deg)" }, { transform: "scale(1.25) rotate(6deg)", offset: 0.7 }, { transform: "none" }],
			{ duration: 380, delay: 640, easing: "ease-out", fill: "backwards" }
		)),
		...part("said").map((said) => said.animate(
			[{ transform: "translateY(10px)", opacity: 0 }, { transform: "none", opacity: 1 }],
			{ duration: 260, delay: 420, easing: "ease-out", fill: "backwards" }
		)),
	]
	let sweep = () => {}
	const timer = setTimeout(() => {
		const picture = part("pic")[0]
		if (picture) sweep = throwPaper(canvas, picture.getBoundingClientRect())
	}, PAPER_AT_MS)
	return () => {
		clearTimeout(timer)
		sweep()
		for (const animation of animations) animation.cancel()
	}
}

export function FinalsWin({ event, won, umasById, oshiIds, onShare, onGone }: {
	event: RaceEvent
	won: FinalsWon
	umasById: ReadonlyMap<number, CatalogueUma>
	oshiIds: ReadonlySet<number>
	/** The page's own "Share picture". */
	onShare: () => void
	onGone: () => void
}) {
	const box = useRef<HTMLDivElement>(null)
	const paper = useRef<HTMLCanvasElement>(null)
	const { leave } = useCard(box, {
		stay: STAY_MS,
		start: (card) => {
			cardShown(event)
			return play(card, paper.current!)
		},
		gone: onGone,
	})
	const { title } = splitEventName(event)
	const umas = won.umas.flatMap((id) => umasById.get(id) ?? [])

	return createPortal(
		<>
			<div ref={box} className="finals-win popup" role="status" data-many={umas.length > 1 || undefined} onClick={leave}>
				<div className="finals-win__pic">
					{event.image && <img {...smallCopy(event.image_small, event.image, SMALL_PICTURE_WIDTH, "(min-width: 40rem) 520px, 100vw")} src={event.image} alt="" />}
				</div>
				<div className="finals-win__stand">
					{umas.map((uma) => (
						<FramedUma
							key={uma.id} src={uma.portrait ?? uma.image} layers={uma.portrait_layers} small={uma.portrait_layers_small} sizes={132}
							oshi={oshiIds.has(uma.id)} alt={uma.name} className="finals-win__uma"
						/>
					))}
					<span className="finals-win__cup" aria-hidden="true"><Trophy /></span>
				</div>
				<div className="finals-win__words">
					<div className="finals-win__said">
						<p className="font-display text-xl leading-tight font-extrabold whitespace-nowrap text-gray-50">1st in the Finals</p>
						<p className="mt-0.5 text-sm font-semibold text-gray-300">{won.group && `Group ${won.group} · `}{title}</p>
					</div>
					{won.hasRace && (
						<button type="button" className="btn sm:ml-auto" onClick={onShare}>
							<ImageDown aria-hidden="true" />
							Share picture
						</button>
					)}
				</div>
				<button type="button" aria-label="Close" className="finals-win__close"><X aria-hidden="true" /></button>
			</div>
			<canvas ref={paper} className="finals-win__paper" aria-hidden="true" />
		</>,
		document.body
	)
}
