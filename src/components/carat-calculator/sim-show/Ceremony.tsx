import { useLayoutEffect, useRef } from "react"
import type { CSSProperties, ReactNode } from "react"
import { CardBack } from "./CardBack"
import { Rosette } from "./Rosette"
import { CEREMONY_LANDS_MS, CEREMONY_MS } from "./revealTimes"

/**
 * The moment the player's own card comes. Still face down, she rises off her
 * place to the middle of the WINDOW, which goes dark round her; light runs in to
 * her; she spins and lands face up on a rosette, over her name; and she goes
 * back to where she lay.
 *
 * Only drawing: her place, her line and the count already hold her, and are what
 * a screen reader gets. `from` finds the place she leaves. A plan's rarest result
 * borrows it for its luckiest card (PlanRunWindow).
 */
export function Ceremony({ at, uma, face, name, note, from }: {
	at: number
	uma: boolean
	face: ReactNode
	name: string
	note?: string
	/** Nothing to leave: she comes up from below. */
	from?: () => Element | null
}) {
	const podiumRef = useRef<HTMLDivElement>(null)

	// The way from her place to the middle, measured once, before the first frame.
	useLayoutEffect(() => {
		const podium = podiumRef.current
		const place = from?.()?.getBoundingClientRect()
		if (!podium || !place) return
		const to = podium.getBoundingClientRect()
		if (to.width === 0) return
		podium.style.setProperty("--dx", `${place.left + place.width / 2 - to.left - to.width / 2}px`)
		podium.style.setProperty("--dy", `${place.top + place.height / 2 - to.top - to.height / 2}px`)
		podium.style.setProperty("--small", String(place.width / to.width))
	}, [from])

	return (
		<div
			className="sim-ceremony"
			aria-hidden="true"
			style={{ "--at": `${Math.round(at)}ms`, "--lands": `${Math.round(at + CEREMONY_LANDS_MS)}ms`, "--long": `${CEREMONY_MS}ms` } as CSSProperties}
		>
			<span className="sim-night"><span className="sim-beam" /><span className="sim-beam sim-beam--right" /></span>
			<div ref={podiumRef} className="sim-podium" data-uma={uma ? "" : undefined}>
				<span className="sim-rays" />
				<Rosette className="sim-rosette" />
				<span className="sim-burst" />
				<span className="sim-flight">
					<span className="sim-spin sim-spin--back"><CardBack uma={uma} /></span>
					<span className="sim-spin">{face}</span>
				</span>
			</div>
			<div className="sim-title" data-uma={uma ? "" : undefined}>
				<p className="sim-name font-display">{name}</p>
				{note && <p className="sim-note">{note}</p>}
			</div>
		</div>
	)
}
