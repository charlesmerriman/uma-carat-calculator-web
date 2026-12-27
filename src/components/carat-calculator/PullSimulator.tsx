import { useState } from "react"
import type { ReactNode } from "react"
import type { UserPlannedBanner } from "../../types"
import type { CalculationConstants } from "../../types/constants"
import { useOshiIds } from "../../hooks/useOshiIds"
import { allRateUps } from "../../utils/bannerHelpers"
import { cardFrameArt } from "../../utils/cardFrame"
import { oddsLabels } from "../../utils/oddsDisplay"
import { MAX_COPIES } from "../../utils/probabilityCalculations"
import { finishRun, namedCards, pullOutcomes, rollPulls } from "../../utils/pullSimulator"
import type { CardFinish, PullResult, RunRules } from "../../utils/pullSimulator"
import type { OddsCards, RateUpTarget } from "../../utils/rateUpRates"
import { FramedCard } from "../FramedCard"
import { FramedUma } from "../FramedUma"
import { GalleryModal } from "../pvp/gallery/GalleryModal"
import { PRIMARY_BUTTON, SECONDARY_BUTTON } from "../pvp/gallery/galleryStyles"
import { MLBChanceDisplay } from "./MLBChanceDisplay"

/**
 * One made-up run of a row's planned pulls, against the row's own odds strip
 * (notes/pull-simulator-plan.md).
 *
 * The run lives in this component's state and nowhere else: never in the plan,
 * the pull history or the browser, and nothing is sent. Closing forgets it. The
 * title says "Simulated", so a picture of it can't pass for real pulls.
 *
 * It has no odds of its own (utils/pullSimulator.ts), and rolls only inside a
 * click, never while drawing. Loaded on demand through loadPullSimulator.
 */

/** A ten-pull, and the boxes that show the newest results. */
const TEN = 10

/** Up to this many featured cards keep a line from the start, so the first copy moves nothing. */
const LISTED_FROM_START = 3

interface PullSimulatorProps {
	bannerName: string
	/** For the strip's own words (oddsLabels). */
	plannedBanner: UserPlannedBanner
	target: RateUpTarget
	/** The row's cards and rates, as its strip uses them. */
	chosen: OddsCards
	rules: RunRules
	constants: CalculationConstants
	/** The strip's six numbers, and what it says about them. */
	odds: number[]
	caption?: string
	pairedWith?: string
	onClose: () => void
}

/** "Pull 34" or "Pulls 24, 35". */
const pullNumbers = (numbers: number[]) =>
	numbers.length === 0 ? null : `${numbers.length === 1 ? "Pull" : "Pulls"} ${numbers.join(", ")}`

export function PullSimulator({ bannerName, plannedBanner, target, chosen, rules, constants, odds, caption, pairedWith, onClose }: PullSimulatorProps) {
	const oshiIds = useOshiIds()
	const [results, setResults] = useState<PullResult[]>([])

	const named = namedCards(chosen, target.banner.rate_up_picks)
	const outcomes = pullOutcomes(named, constants)
	const lastOutcomes = pullOutcomes(named, constants, "last")
	const made = results.length
	const left = Math.max(rules.planned - made, 0)
	const next = Math.min(left, TEN)

	const roll = (count: number) =>
		setResults([
			...results,
			...rollPulls(outcomes, count, Math.random, { outcomes: lastOutcomes, tenPulls: rules.tenPulls, made }),
		])

	/** The pulls that gave this, counted from 1. */
	const pullsOf = (wanted: PullResult) =>
		results.flatMap((result, index) => (result === wanted ? [index + 1] : []))

	const { primary, second } = chosen
	const firstPulls = primary ? pullsOf(primary.id) : []
	const secondPulls = second ? pullsOf(second.id) : []
	// The free copies are spent once the pulling is done, as in the game.
	const finish = left === 0 ? finishRun(firstPulls.length, secondPulls.length, rules) : null

	const isUma = target.type === "Uma"
	const words = oddsLabels(plannedBanner)
	const word = (copies: number) => words[Math.min(copies, MAX_COPIES)]
	const otherMark = isUma ? "★3" : "SSR"

	const art = (id: number, className: string): ReactNode => {
		if (target.type === "Uma") {
			const uma = target.banner.umas.find((one) => one.id === id)
			return (
				uma && (
					<FramedUma
						src={uma.portrait ?? uma.image}
						layers={uma.portrait_layers}
						alt={uma.name}
						oshi={oshiIds.has(uma.id)}
						className={className}
					/>
				)
			)
		}
		const card = allRateUps(target.banner).find((one) => one.id === id)
		return card && <FramedCard card={cardFrameArt(card)} alt={card.name} className={className} />
	}

	/** Where the row's own card stands: what is owned and pulled, then the free copies at the end. */
	const rowCardLine = (id: number, name: string, owned: number, pulls: number[], ended: CardFinish | null | undefined) => (
		<TallyLine
			key={id}
			art={art(id, isUma ? "w-10" : "h-12")}
			name={name}
			count={word(ended ? ended.total : owned + pulls.length)}
			details={[
				owned > 0 && `${owned} owned`,
				pullNumbers(pulls),
				ended && ended.fromExchange > 0 && (ended.fromExchange === 1 ? "From exchange" : `${ended.fromExchange} from exchange`),
				ended && ended.fromReserved > 0 && `${ended.fromReserved} from ${isUma ? "selectors" : "selectors or crystals"}`,
			]}
		/>
	)

	const others = named.filter((card) => card.id !== primary?.id && card.id !== second?.id)
	const otherPulls = pullsOf("other")
	const newestFrom = Math.max(made - TEN, 0)

	return (
		<GalleryModal title={`Simulated: ${bannerName}`} onClose={onClose}>
			<div className="flex flex-col gap-4">
				{/* A container of its own, so the strip never takes the table's box
				    from the sheet this window opened over. */}
				<div className="@container overflow-hidden rounded-lg border border-gray-600">
					<MLBChanceDisplay
						plannedBanner={plannedBanner}
						values={odds}
						pairedWith={pairedWith}
						landed={finish?.box}
						header={caption && <div className="truncate bg-gray-600 px-1 text-center text-[11px] leading-4 text-gray-100">{caption}</div>}
					/>
				</div>

				{/* Disabled at the end, never removed: the buttons stay put under the
				    finger, and a quick second press can't start the run over. */}
				<div className="flex items-center gap-2">
					<button type="button" className={`${PRIMARY_BUTTON} h-11 min-w-20`} disabled={left === 0} onClick={() => roll(next)}>
						Pull {next || TEN}
					</button>
					<button type="button" className={`${SECONDARY_BUTTON} h-11`} disabled={left === 0} onClick={() => roll(left)}>
						Pull all
					</button>
					<button type="button" className={`${SECONDARY_BUTTON} ml-auto h-11`} disabled={made === 0} onClick={() => setResults([])}>
						Start over
					</button>
				</div>

				<div>
					<p role="status" className="mb-2 text-sm font-semibold tabular-nums text-gray-100">
						{made} of {rules.planned}
					</p>
					<ol className="grid grid-cols-5 gap-x-2 gap-y-3 sm:grid-cols-10 sm:gap-x-1.5">
						{Array.from({ length: Math.min(TEN, rules.planned) }, (_, slot) => {
							const index = newestFrom + slot
							const result = results[index]
							const face = typeof result === "number" ? art(result, "w-full") : null
							return (
								<li key={slot} className="flex flex-col items-center gap-1 text-[11px] tabular-nums text-gray-400">
									{face || (
										<span
											className={`flex w-full items-center justify-center rounded-md border border-gray-600 bg-gray-900 text-xs font-semibold text-gray-100 ${isUma ? "aspect-square" : "aspect-3/4"}`}
										>
											{result === "other" && otherMark}
										</span>
									)}
									<span>{index + 1}</span>
								</li>
							)
						})}
					</ol>
				</div>

				<ul className="flex flex-col divide-y divide-gray-700 border-t border-gray-700">
					{primary && rowCardLine(primary.id, primary.name, rules.ownedFirst, firstPulls, finish?.first)}
					{second && rowCardLine(second.id, second.name, rules.ownedSecond, secondPulls, finish?.second)}
					{others.map((card) => {
						const pulls = pullsOf(card.id)
						if (pulls.length === 0 && named.length > LISTED_FROM_START) return null
						return (
							<TallyLine
								key={card.id}
								art={art(card.id, isUma ? "w-10" : "h-12")}
								name={card.name}
								count={word(pulls.length)}
								details={[pullNumbers(pulls)]}
							/>
						)
					})}
					<TallyLine name={`Other ${otherMark}`} count={otherPulls.length} details={[pullNumbers(otherPulls)]} />
				</ul>
			</div>
		</GalleryModal>
	)
}

/** One card's result: its face, its name, how many, and where they came from. */
function TallyLine({ art, name, count, details }: {
	art?: ReactNode
	name: string
	count: ReactNode
	details: (string | false | null | undefined)[]
}) {
	return (
		<li className="flex min-h-15 items-center gap-3 py-1.5">
			<span className="flex w-10 shrink-0 justify-center">{art}</span>
			<span className="min-w-0 flex-1 text-sm">
				<span className="block font-medium text-gray-100">{name}</span>
				<span className="block text-xs tabular-nums text-gray-400">{details.filter(Boolean).join(" · ")}</span>
			</span>
			<span className="shrink-0 text-sm font-semibold tabular-nums text-gray-100">{count}</span>
		</li>
	)
}
