import { useState } from "react"
import { flushSync } from "react-dom"
import { ChevronDown, ChevronLeft, ChevronRight, ChevronUp } from "lucide-react"
import { NumberField, OptionalNumberField } from "../NumberField"
import { UNLOCK_PIECES } from "../../utils/starPieceQueue"
import type { MarkedLine, StarPieceActions } from "../../hooks/useStarPieces"
import type { StarPieceGoalKind } from "../../types"
import { useGoalMotion, useOrderMotion } from "./useLegendMotion"

/** What a marked uma has and what she needs: "112 / Unlock 150". */
export function PiecesField({ line: { uma, row, goal, estimate }, actions }: { line: MarkedLine; actions: StarPieceActions }) {
	const own = row.goal_kind === "number"
	const beforeGoal = useGoalMotion()
	return (
		<span className="flex shrink-0 items-center gap-1 text-sm whitespace-nowrap text-gray-300">
			<OptionalNumberField
				value={estimate.now}
				automatic={0}
				onChange={(pieces) => actions.setPieces(uma.id, pieces)}
				ariaLabel={`Star Pieces for ${uma.name}`}
				className="field h-7! w-10 px-1! text-center tabular-nums"
			/>
			<span aria-hidden="true">/</span>
			{own && <OwnGoal key={uma.id} name={uma.name} goal={row.goal ?? 1} onChange={(pieces) => actions.setGoal(uma.id, "number", pieces)} />}
			<select
				value={row.goal_kind === "star" ? `star ${row.goal}` : row.goal_kind}
				aria-label={`Goal for ${uma.name}`}
				onChange={(event) => {
					const [kind, star] = event.target.value.split(" ")
					// Picked from a menu, so the bars may move. A number that is typed changes them at once, as typing does everywhere.
					const play = beforeGoal(event.currentTarget)
					// Her own number starts from the goal she had.
					flushSync(() => actions.setGoal(uma.id, kind as StarPieceGoalKind, kind === "star" ? Number(star) : kind === "number" ? goal ?? 1 : null))
					play?.()
				}}
				// Beside a number of her own, only its arrow: the padding is the whole box.
				className={`field h-7! text-[0.6875rem]! ${own ? "w-7 bg-center! pr-0! pl-7!" : "w-[6.25rem] bg-[position:right_0.25rem_center]! pr-4.5! pl-1.5!"}`}
			>
				<option value="unlock">Unlock {UNLOCK_PIECES[uma.rarity]}</option>
				{([4, 5] as const).map((star) => {
					const cost = actions.costs[star]
					// A star whose cost was blanked since stays readable where it is already the goal.
					if (cost === null && !(row.goal_kind === "star" && row.goal === star)) return null
					return <option key={star} value={`star ${star}`}>★{star}{cost !== null && ` ${cost}`}</option>
				})}
				<option value="number">Another number</option>
			</select>
		</span>
	)
}

/** A goal the player typed. Emptied, it keeps the last one until there is another: no goal is 0. */
function OwnGoal({ name, goal, onChange }: { name: string; goal: number; onChange: (pieces: number) => void }) {
	const [emptied, setEmptied] = useState(false)
	return (
		<span onBlur={() => setEmptied(false)}>
			<NumberField
				value={emptied ? 0 : goal}
				onChange={(pieces) => {
					setEmptied(pieces === 0)
					if (pieces > 0) onChange(pieces)
				}}
				ariaLabel={`Star Pieces to reach for ${name}`}
				className="field h-7! w-[4.25rem] px-1! text-center tabular-nums"
			/>
		</span>
	)
}

/** Her place in the order: a step earlier or later. */
export function Mover({ line, actions, first, last, sideways = false }: {
	line: MarkedLine
	actions: StarPieceActions
	first: boolean
	last: boolean
	/** The order runs left to right, on a phone. */
	sideways?: boolean
}) {
	const beforeOrder = useOrderMotion()
	const [Earlier, Later] = sideways ? [ChevronLeft, ChevronRight] : [ChevronUp, ChevronDown]
	const key = "grid h-5 w-6 cursor-pointer place-items-center rounded text-gray-300 outline-none hover:text-brand focus-visible:outline-2 focus-visible:outline-brand disabled:cursor-default disabled:text-gray-600"
	// A row that changes places can lose the keyboard's focus, and so does an arrow
	// that has reached the end: the other one takes it then.
	const move = (button: HTMLButtonElement, by: -1 | 1) => {
		const held = document.activeElement === button
		const play = beforeOrder(button)
		flushSync(() => actions.move(line.uma.id, by))
		if (held) {
			const other = button.parentElement?.querySelector<HTMLButtonElement>("button:not(:disabled)")
			;(button.disabled ? other : button)?.focus()
		}
		// Last: on a phone the focus can move the row of cards.
		play?.()
	}
	return (
		<span className={`flex shrink-0 ${sideways ? "" : "flex-col"}`}>
			<button type="button" className={key} disabled={first} aria-label={`${line.uma.name}, earlier`} onClick={(event) => move(event.currentTarget, -1)}>
				<Earlier className="h-4 w-4" aria-hidden="true" />
			</button>
			<button type="button" className={key} disabled={last} aria-label={`${line.uma.name}, later`} onClick={(event) => move(event.currentTarget, 1)}>
				<Later className="h-4 w-4" aria-hidden="true" />
			</button>
		</span>
	)
}
