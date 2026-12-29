/**
 * The questions about another game account's files (notes/umadump-watch-plan.md,
 * "A second game account"). The umadump watch asks all three
 * (AccountQuestion.tsx). The import panel, told by the API that the files picked
 * are another account's, asks the last two.
 *
 * ONE DIALOG for them all, its title moving the focus back to the top, so a key
 * pressed twice never answers the next question. Closing one and opening the next
 * would lay out a page of 200 veterans twice at every press.
 */

import { useState } from "react"
import { GalleryModal } from "../pvp/gallery/GalleryModal"

const TITLES = {
	different: "Are you playing on a different account?",
	overwrite: "Overwrite everything with this account?",
	sure: "Are you sure?",
}

export function OverwriteQuestions({ onDifferent, onBack, onOverwrite }: {
	/** Yes to "a different account?". Left out where that is known: the last two are asked. */
	onDifferent?: () => void
	/** Backed out of any of them. */
	onBack: () => void
	onOverwrite: () => void
}) {
	const [step, setStep] = useState<keyof typeof TITLES>(onDifferent ? "different" : "overwrite")
	return (
		<GalleryModal title={TITLES[step]} onClose={onBack}>
			{step === "different" && onDifferent && (
				<Answers no="No" yes="Yes, pause saving" onNo={() => setStep("overwrite")} onYes={onDifferent} />
			)}
			{step === "overwrite" && (
				<>
					<p className="mb-4 text-sm text-gray-300">
						Your imported veterans, with their labels and notes, your umas and your support cards are replaced.
					</p>
					<Answers no="Cancel" yes="Overwrite" onNo={onBack} onYes={() => setStep("sure")} />
				</>
			)}
			{step === "sure" && (
				<>
					<p className="mb-4 text-sm text-gray-300">This can&apos;t be undone.</p>
					<Answers no="Cancel" yes="Yes, overwrite" onNo={onBack} onYes={onOverwrite} last />
				</>
			)}
		</GalleryModal>
	)
}

/** A question's two buttons, the plain one first. */
function Answers({ no, yes, onNo, onYes, last = false }: {
	no: string
	yes: string
	onNo: () => void
	onYes: () => void
	/** Yes does it, and it can't be undone. */
	last?: boolean
}) {
	return (
		<div className="btn-row justify-end">
			<button type="button" className="btn" onClick={onNo}>
				{no}
			</button>
			<button
				type="button"
				className={`btn ${last ? "btn-danger" : "btn-main"}`}
				// The second click of a double click lands on the next question's button, in the same place.
				onClick={(click) => {
					if (click.detail < 2) onYes()
				}}
			>
				{yes}
			</button>
		</div>
	)
}
