/**
 * The working behind a date, drawn as numbered steps (notes/data-lab-plan.md):
 * one drawing for the Lab's Dates tool and for X-ray's "Why this date", so the
 * two can't read differently. The steps themselves are `dateSteps()`
 * (panel/lab/datesModel.ts), laid out from what the API sent; nothing is
 * worked out here.
 *
 * Its styles are its own file, not lab.css: X-ray draws this over a player
 * page, and the Lab's whole stylesheet has no business there.
 */

import { Check } from "lucide-react"
import type { DateStep } from "./panel/lab/datesModel"
import "./dateSteps.css"

interface Props {
	steps: DateStep[]
	/** A name inside a step is another dated row: what picking it does. */
	follow: (resource: string, id: number) => void
}

export const DateSteps = ({ steps, follow }: Props) => (
	<ol className="admin-steps">
		{steps.map((step) => (
			<li key={step.key} className={`admin-step ${step.result ? "admin-step--result" : ""}`}>
				<span className="admin-step__dot" aria-hidden="true">{step.result ? <Check /> : step.key}</span>
				<div>
					<div className="admin-step__label">{step.label}</div>
					{step.lines.map((line, at) => (
						<div key={at} className="admin-step__work">
							{line.map((part, index) => (typeof part === "string"
								? <span key={index}>{part}</span>
								: <button key={index} type="button" className="admin-step__link" onClick={() => follow(part.resource, part.id)}>{part.text}</button>))}
						</div>
					))}
				</div>
				<span className="admin-step__value">{step.value}</span>
			</li>
		))}
	</ol>
)
