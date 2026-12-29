import type { ReactNode } from "react"
import { paidName } from "../../utils/paidBanner"
import type { PaidKind, PaidPool } from "../../utils/paidBanner"
import { BannerTypeIcon } from "./BannerTypeBadge"

/**
 * What a staged paid row asks before and beside its list: which cards it is for,
 * then, if the person wants, which kind of paid banner. There is one "New Paid
 * Banner" button, so the row is where these are answered.
 *
 * Both are drawn twice, by the desktop row ("row") and the phone card ("card",
 * where every button is a finger's 44px). Their colours are .paid-choice in
 * App.css.
 */
type Size = "row" | "card"

/** One button of a group. `aria-pressed` is what the stylesheet draws the chosen one from. */
const Choice = ({ chosen, onClick, className, children }: {
	chosen: boolean
	onClick: () => void
	className: string
	children: ReactNode
}) => (
	<button type="button" aria-pressed={chosen} onClick={onClick} className={className}>
		{children}
	</button>
)

const POOLS: { pool: PaidPool; label: string }[] = [
	{ pool: "uma", label: "Uma" },
	{ pool: "support", label: "Support" },
]

/**
 * Uma or support, neither of them chosen on a new row. Always the same two
 * buttons in the same place, larger until one is pressed, so the keyboard's
 * place isn't lost when the list appears and the answer can still be changed.
 */
export const PaidPoolChoice = ({ pool, onChoose, size }: {
	pool: PaidPool | undefined
	onChoose: (pool: PaidPool) => void
	size: Size
}) => {
	const button =
		size === "card" ? "h-11 flex-1 gap-1.5 px-1.5 text-sm" : pool ? "h-7 gap-1.5 px-2.5 text-xs" : "h-10 flex-1 gap-2 text-sm"
	return (
		<div role="group" aria-label="Uma or support" className={`paid-choice ${size === "card" || !pool ? "w-full" : "shrink-0"}`}>
			{POOLS.map((option) => (
				<Choice key={option.pool} chosen={pool === option.pool} onClick={() => onChoose(option.pool)} className={button}>
					<BannerTypeIcon type="StepUp" unpicked paidPool={option.pool} className={size === "row" && pool ? "h-4 w-4" : "h-5 w-5"} />
					{option.label}
				</Choice>
			))}
		</div>
	)
}

/** Narrows the row's list to one kind of paid banner. Nothing to choose between with one kind on offer. */
export const PaidTypeFilter = ({ kinds, chosen, onChoose, size }: {
	/** The kinds the list holds (paidKindsIn). */
	kinds: PaidKind[]
	/** Null for all of them. */
	chosen: PaidKind | null
	onChoose: (kind: PaidKind | null) => void
	size: Size
}) => {
	if (kinds.length < 2) return null
	// On a 360px phone the four only just fit, and in a wide font they don't: there a
	// two-word name takes two lines rather than running out of the box.
	const button = size === "card" ? "h-11 flex-auto px-1 text-xs leading-tight @xl:px-2" : "h-7 px-2 text-xs whitespace-nowrap"
	return (
		<div role="group" aria-label="Type of paid banner" className={`paid-choice ${size === "row" ? "shrink-0" : ""}`}>
			{[null, ...kinds].map((kind) => (
				<Choice key={kind ?? "all"} chosen={chosen === kind} onClick={() => onChoose(kind)} className={button}>
					{kind ? paidName({ kind }) : "All"}
				</Choice>
			))}
		</div>
	)
}
