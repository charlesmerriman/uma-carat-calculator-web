/**
 * The yearly spend on your own open post (notes/yearly-spend-plan.md): a button
 * among the post's actions, and the small box it opens. Saving changes the one
 * number. It moves no date and no vote, and the plan isn't posted again, which
 * is the point: "Update my post" freezes the plan afresh and starts with every
 * "Also show" box unticked, so it is a bad way to change one number.
 *
 * What may be typed is the API's to say (plan_gallery.clean_spend); its refusal
 * shows under the box.
 */

import { useId, useState } from "react"
import { CircleDollarSign } from "lucide-react"
import { failureText, useSetPostSpend } from "../../services/galleryQueries"
import { cleanSpendText, typedSpend, yearlySpendLabel } from "../../utils/spendRange"
import { ACTION_BUTTON, FIELD, PRIMARY_BUTTON, SECONDARY_BUTTON } from "../pvp/gallery/galleryStyles"

export function SpendButton({ amount, open, onToggle }: { amount: number | null; open: boolean; onToggle: () => void }) {
	return (
		<button type="button" aria-expanded={open} onClick={onToggle} className={ACTION_BUTTON}>
			<CircleDollarSign className="h-4 w-4" aria-hidden="true" />
			{amount === null ? "Add yearly spend" : yearlySpendLabel(amount)}
		</button>
	)
}

export function SpendForm({ publicId, amount, onDone, className }: {
	publicId: string
	amount: number | null
	onDone: () => void
	className: string
}) {
	const setSpend = useSetPostSpend()
	const [text, setText] = useState(amount === null ? "" : String(amount))
	const errorId = useId()

	const save = (to: number | string | null) => {
		if (to === amount) onDone()
		else setSpend.mutate({ publicId, amount: to }, { onSuccess: onDone })
	}

	return (
		<form
			className={className}
			onSubmit={(submit) => {
				submit.preventDefault()
				save(typedSpend(text))
			}}
		>
			<label className="flex max-w-60 flex-col gap-1 text-sm text-gray-300">
				Yearly spend in USD
				<SpendInput value={text} onChange={setText} describedBy={setSpend.isError ? errorId : undefined} autoFocus />
			</label>
			{setSpend.isError && (
				<p id={errorId} className="mt-2 text-sm text-highlight" role="alert">
					{failureText(setSpend.error, "That didn't save. Try again in a moment.")}
				</p>
			)}
			<div className="mt-3 flex gap-2">
				<button type="submit" disabled={setSpend.isPending} className={PRIMARY_BUTTON}>
					Save
				</button>
				{amount !== null && (
					<button type="button" disabled={setSpend.isPending} onClick={() => save(null)} className={SECONDARY_BUTTON}>
						Remove
					</button>
				)}
			</div>
		</form>
	)
}

/** The box itself, shared with the post dialog. Text with a number keypad: a
 * number input drops what it can't read without a word. */
export function SpendInput({ value, onChange, describedBy, autoFocus }: {
	value: string
	onChange: (text: string) => void
	/** The refusal's element id, when this box is at fault. */
	describedBy: string | undefined
	autoFocus?: boolean
}) {
	return (
		<input
			type="text"
			inputMode="numeric"
			autoComplete="off"
			autoFocus={autoFocus}
			value={value}
			onChange={(change) => onChange(cleanSpendText(change.target.value))}
			aria-invalid={describedBy !== undefined}
			aria-describedby={describedBy}
			className={`${FIELD} aria-invalid:border-highlight`}
		/>
	)
}
