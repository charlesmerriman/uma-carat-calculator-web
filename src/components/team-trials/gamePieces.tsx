/**
 * The small pieces every Team Trials screen is built from, drawn the game's
 * way (teamTrials.css): its two buttons, its letter chips, its windows.
 *
 * A window is portalled to the body, outside the page's box, so each one
 * wears the page's root class itself (`GAME_ROOT`): the stylesheet's palette
 * and resets only apply under it.
 */

import type { ReactNode } from "react"
import { createPortal } from "react-dom"
import { Check, Search, X, type LucideIcon } from "lucide-react"
import type { TrialsStyle } from "../../types/teamTrials"
import { aptitudeLetter, styleLabel, type Aptitudes, type TrialsRace } from "../../utils/teamTrialsRating"
import { GAME_ROOT, styleMarkSrc, useEscape } from "./gameArt"

/** The game's own strategy icon (`utx_ico_runstyle_00` to `_03`). Decorative: the strategy is always named beside it. */
export function StyleMark({ style }: { style: TrialsStyle }) {
	return <img className="g-mark" src={styleMarkSrc(style)} alt="" title={styleLabel(style)} />
}

/** One aptitude letter in the game's letter colours. A blank one (a hand entry) is "?". */
export function Letter({ value }: { value: number | null | undefined }) {
	const letter = aptitudeLetter(value)
	return (
		<b className="g-letter" data-l={letter ?? ""}>
			{letter ?? "?"}
		</b>
	)
}

function Aptitude({ label, value }: { label: string; value: number | null | undefined }) {
	return (
		<span className="g-apt" title={`${label} ${aptitudeLetter(value) ?? "?"}`}>
			<span>{label}</span>
			<Letter value={value} />
		</span>
	)
}

/** Her three letters for THIS race: surface, distance, strategy. */
export function AptitudeRow({ apt, race, style }: { apt: Aptitudes; race: TrialsRace; style: TrialsStyle }) {
	return (
		<span className="g-apts">
			<Aptitude label={race.surfaceName} value={apt[race.surface]} />
			<Aptitude label={race.distanceName} value={apt[race.distance]} />
			<Aptitude label={styleLabel(style)} value={apt[style]} />
		</span>
	)
}

export function Chip({ tone = "", children }: { tone?: "" | "good" | "plan" | "info" | "warn"; children: ReactNode }) {
	return (
		<span className="g-chip" data-tone={tone}>
			{children}
		</span>
	)
}

/** The bar that fills toward the next step. Decorative: the figure is always written beside it. */
export function Gauge({ percent }: { percent: number }) {
	const width = Math.max(3, Math.min(100, Math.round(percent)))
	return (
		<span className="g-gauge" aria-hidden="true">
			<i style={{ width: `${width}%` }} />
		</span>
	)
}

/**
 * The game's two buttons: the white one, and the green one (`go`) for the
 * action a window is for. `narrow` is the shorter label a phone shows.
 */
export function GameButton({ icon: Icon, go = false, small = false, narrow, children, ...rest }: {
	icon?: LucideIcon
	go?: boolean
	small?: boolean
	narrow?: string
	children: ReactNode
} & Omit<React.ButtonHTMLAttributes<HTMLButtonElement>, "className" | "type">) {
	return (
		<button type="button" className={`g-btn${go ? " g-btn--go" : ""}${small ? " g-btn--sm" : ""}`} {...rest}>
			{Icon && <Icon aria-hidden="true" />}
			<span>
				{narrow ? (
					<>
						<span className="g-narrow">{narrow}</span>
						<span className="g-wide">{children}</span>
					</>
				) : (
					children
				)}
			</span>
		</button>
	)
}

export function CloseButton({ onClose }: { onClose: () => void }) {
	return (
		<button type="button" className="g-x" aria-label="Close" onClick={onClose}>
			<X aria-hidden="true" />
		</button>
	)
}

/**
 * A green-headed window over a shade: the picker, the score table, the
 * compare. An overlay like VeteranPicker's (a portal; Escape and a click on
 * the shade close it), not a native <dialog>: toasts render beneath the top
 * layer, and a refused save must be readable while a window is open.
 */
const IGNORE = () => undefined

export function GameWindow({ title, wide = false, covered = false, onClose, children, foot }: {
	title: string
	wide?: boolean
	/**
	 * Another window is open over this one (the compare, over the picker). It
	 * stays mounted, so its search and filters are as the player left them, but
	 * it is not drawn and Escape belongs to the window on top.
	 */
	covered?: boolean
	onClose: () => void
	children: ReactNode
	foot?: ReactNode
}) {
	useEscape(covered ? IGNORE : onClose)
	return createPortal(
		<div className={GAME_ROOT} hidden={covered}>
			<div
				className="g-shade"
				onMouseDown={(mouse) => {
					if (mouse.target === mouse.currentTarget) onClose()
				}}
			>
				<div role="dialog" aria-modal="true" aria-label={title} className={`g-dialog${wide ? " g-dialog--wide" : ""}`}>
					<header className="g-dialog__head">
						<h2>{title}</h2>
						<CloseButton onClose={onClose} />
					</header>
					{children}
					{foot && <footer className="g-dialog__foot">{foot}</footer>}
				</div>
			</div>
		</div>,
		document.body
	)
}

/** A window's search. `label` is what a screen reader hears, `hint` what the empty box says. */
export function SearchBox({ label, hint, value, onChange }: { label: string; hint: string; value: string; onChange: (text: string) => void }) {
	return (
		<label className="g-search">
			<span className="sr-only">{label}</span>
			<Search aria-hidden="true" />
			<input className="g-input" type="search" placeholder={hint} value={value} onChange={(change) => onChange(change.target.value)} />
		</label>
	)
}

/** A switch drawn as a pill with a tick. */
export function Toggle({ on, onChange, children }: { on: boolean; onChange: (on: boolean) => void; children: ReactNode }) {
	return (
		<button type="button" className="g-toggle" aria-pressed={on} onClick={() => onChange(!on)}>
			<Check aria-hidden="true" />
			{children}
		</button>
	)
}
