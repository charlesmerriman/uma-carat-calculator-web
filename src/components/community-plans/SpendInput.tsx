/**
 * The yearly spend box of the post dialog (notes/yearly-spend-plan.md), for a
 * new post, an update and the Library's Edit. Text with a number keypad: a
 * number input drops what it can't read without a word. What may be typed is
 * the API's to say (plan_gallery.clean_spend).
 */

import { cleanSpendText } from "../../utils/spendRange"
import { FIELD } from "../pvp/gallery/galleryStyles"

export function SpendInput({ value, onChange, describedBy }: {
	value: string
	onChange: (text: string) => void
	/** The refusal's element id, when this box is at fault. */
	describedBy: string | undefined
}) {
	return (
		<input
			type="text"
			inputMode="numeric"
			autoComplete="off"
			value={value}
			onChange={(change) => onChange(cleanSpendText(change.target.value))}
			aria-invalid={describedBy !== undefined}
			aria-describedby={describedBy}
			className={`${FIELD} aria-invalid:border-highlight`}
		/>
	)
}
