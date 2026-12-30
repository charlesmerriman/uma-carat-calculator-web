/**
 * Uncap Crystals and Hint Books in one place, with a switch between them
 * (owner, 2026-12-27). Both answer "what will I have by the end of that
 * banner", and nobody reads both at once, so neither costs a row of its own.
 *
 * The switch is the section's title: the half that is on wears the title bar
 * every other section has. The choice is kept for the visit, like the banner
 * picked inside each.
 *
 * Its own @container (`estimate`): Hint Books puts its picker beside its table
 * where there is room, and above it where there isn't. Inside it, `@income-wide:`
 * measures THIS box rather than the income panel and never matches, so everything
 * in here asks `/estimate` instead.
 */

import { Gem, Library } from "lucide-react"
import { useVisitChoice } from "../../hooks/useEstimateBanner"
import { HintBooksPanel } from "./HintBooksPanel"
import { UncapCrystalsPanel } from "./UncapCrystalsPanel"

const VIEWS = [
	{ value: "crystals", label: "Uncap Crystals", Icon: Gem },
	{ value: "books", label: "Hint Books", Icon: Library },
] as const

export const EstimatePanel = () => {
	const [choice, setChoice] = useVisitChoice("estimate.view")
	const view = choice === "books" ? "books" : "crystals"

	return (
		<div className="@container/estimate mx-auto flex h-full w-full max-w-[34rem] flex-col p-3 @3xl:max-w-none @income-wide:p-5">
			{/* On a phone the longer name gets the wider half, or it touches the end of its bar. */}
			<div role="group" aria-label="Look up" className="mb-2 grid grid-cols-[5fr_4fr] gap-2 @min-[28rem]/estimate:grid-cols-2 @min-[28rem]/estimate:mb-3">
				{VIEWS.map(({ value, label, Icon }) => (
					// The button is taller than the bar it draws, so a finger has
					// more than 26px to hit. The negative margin gives the height back.
					<button
						key={value}
						type="button"
						aria-pressed={view === value}
						onClick={() => setChoice(value)}
						className="estimate-tab group -my-2 min-w-0 cursor-pointer py-2 focus-visible:outline-2 focus-visible:outline-brand"
					>
						<span
							className={`font-display flex items-center justify-center gap-1.5 text-sm font-semibold ${
								view === value ? "planner-section-title text-gray-200" : "relative z-0 text-gray-300 before:absolute before:inset-x-0 before:-inset-y-[3px] before:-z-10 before:rounded-md before:border before:border-gray-600 group-hover:text-gray-100 group-hover:before:bg-gray-700"
							}`}
						>
							<Icon className="h-4 w-4 shrink-0 text-brand" aria-hidden="true" />
							{label}
						</span>
					</button>
				))}
			</div>
			{/* One height for both on a desktop, Hint Books' own, so the banners
			    below never move when the switch is pressed. */}
			<div className="flex flex-1 flex-col @min-[28rem]/estimate:min-h-[11.125rem]">
				{view === "books" ? <HintBooksPanel /> : <UncapCrystalsPanel />}
			</div>
		</div>
	)
}
