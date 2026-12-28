import { useState } from "react"
import type { ReactNode } from "react"
import type { UserPlannedBanner } from "../../types"
import type { CalculationConstants } from "../../types/constants"
import { useOshiIds } from "../../hooks/useOshiIds"
import { useGachaPool } from "../../services/gachaPoolQueries"
import type { PoolCard } from "../../types/gachaPool"
import { allRateUps } from "../../utils/bannerHelpers"
import { cardFrameArt } from "../../utils/cardFrame"
import { oddsLabels } from "../../utils/oddsDisplay"
import { MAX_COPIES } from "../../utils/probabilityCalculations"
import { finishRun, namedCards, poolOutcomes, pullOutcomes, rollPulls } from "../../utils/pullSimulator"
import type { CardFinish, PullResult, RunRules } from "../../utils/pullSimulator"
import type { OddsCards, RateUpTarget } from "../../utils/rateUpRates"
import { FramedCard } from "../FramedCard"
import { FramedUma } from "../FramedUma"
import { SsrGlow } from "../SsrGlow"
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
 * It rolls the banner's full pool (services/gachaPoolQueries.ts), so every pull
 * is a card with its name and art. A banner the game's files have no pool for
 * rolls the featured cards alone: any other SSR has no name, and nothing is said
 * about an SR or R. The buttons wait for the answer, so a run is never half of each.
 *
 * The featured cards' odds are the strip's (utils/pullSimulator.ts), and it rolls
 * only inside a click, never while drawing. Loaded on demand through loadPullSimulator.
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

/** A rarity in the game's own words. */
const mark = (isUma: boolean, rarity: number) => (isUma ? `★${rarity}` : ["R", "SR", "SSR"][rarity - 1])

/** "Pull 34" or "Pulls 24, 35". */
const pullNumbers = (numbers: number[]) =>
	numbers.length === 0 ? null : `${numbers.length === 1 ? "Pull" : "Pulls"} ${numbers.join(", ")}`

export function PullSimulator({ bannerName, plannedBanner, target, chosen, rules, constants, odds, caption, pairedWith, onClose }: PullSimulatorProps) {
	const oshiIds = useOshiIds()
	const [results, setResults] = useState<PullResult[]>([])

	const isUma = target.type === "Uma"
	const picks = target.banner.rate_up_picks
	const { data: pool, isPending } = useGachaPool(isUma ? "uma" : "support", target.banner.id)
	const named = namedCards(chosen, picks)
	const outcomesOf = (pull: "usual" | "last") =>
		pool ? poolOutcomes(chosen, picks, pool, pull) : pullOutcomes(named, constants, pull)
	const made = results.length
	const left = Math.max(rules.planned - made, 0)
	const next = Math.min(left, TEN)

	const roll = (count: number) =>
		setResults([
			...results,
			...rollPulls(outcomesOf("usual"), count, Math.random, { outcomes: outcomesOf("last"), tenPulls: rules.tenPulls, made }),
		])

	/** The pulls that gave this, counted from 1. */
	const pullsOf = (wanted: PullResult) =>
		results.flatMap((result, index) => (result === wanted ? [index + 1] : []))

	const { primary, second } = chosen
	const firstPulls = primary ? pullsOf(primary.id) : []
	const secondPulls = second ? pullsOf(second.id) : []
	// The free copies are spent once the pulling is done, as in the game.
	const finish = left === 0 ? finishRun(firstPulls.length, secondPulls.length, rules) : null

	const words = oddsLabels(plannedBanner)
	const word = (copies: number) => words[Math.min(copies, MAX_COPIES)]
	const otherMark = mark(isUma, 3)
	// With a pool every SSR has a name but one: a select banner's second pick, when the row names only the first.
	const otherName = pool ? "Other pick" : `Other ${otherMark}`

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

	const poolArt = (card: PoolCard, className: string): ReactNode => {
		if (isUma) {
			const src = card.portrait ?? card.image
			return (
				src && (
					<FramedUma
						src={src}
						layers={card.portrait_layers}
						alt={card.name}
						oshi={card.id !== null && oshiIds.has(card.id)}
						className={className}
					/>
				)
			)
		}
		return (
			(card.image_borderless || card.image) && (
				<FramedCard card={cardFrameArt(card)} alt={card.name} className={className} />
			)
		)
	}

	// An uma's ears reach a sixth of her tile above it (FramedUma).
	const headingGap = pool && isUma ? "mb-4" : "mb-2"

	/** A box of the card's own shape with its rarity in it: a card without art, or a result without a name. */
	const blankBox = (label?: string) => (
		<span
			className={`flex w-full items-center justify-center rounded-md border border-gray-600 bg-gray-900 text-xs font-semibold text-gray-100 ${isUma ? "aspect-square" : "aspect-3/4"}`}
		>
			{label}
		</span>
	)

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
	/** The pool's cards this run gave beside the row's own, in the order they first came, and the pulls that gave each. */
	const drawn = new Map<PoolCard, number[]>()
	results.forEach((result, index) => {
		if (typeof result === "object") drawn.set(result, [...(drawn.get(result) ?? []), index + 1])
	})
	const drawnOf = (rarity: number) => [...drawn].filter(([card]) => card.rarity === rarity)
	const cardOf = (result: PullResult | undefined): { name: string; rarity: number } | undefined =>
		typeof result === "object" ? result
			: typeof result === "number" ? named.find((card) => card.id === result)
				: result === "other" ? { name: otherName, rarity: 3 } : undefined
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
					<button type="button" className={`${PRIMARY_BUTTON} h-11 min-w-20`} disabled={left === 0 || isPending} onClick={() => roll(next)}>
						Pull {next || TEN}
					</button>
					<button type="button" className={`${SECONDARY_BUTTON} h-11`} disabled={left === 0 || isPending} onClick={() => roll(left)}>
						Pull all
					</button>
					<button type="button" className={`${SECONDARY_BUTTON} ml-auto h-11`} disabled={made === 0} onClick={() => setResults([])}>
						Start over
					</button>
				</div>

				<div>
					<p role="status" className={`${headingGap} text-sm font-semibold tabular-nums text-gray-100`}>
						{made} of {rules.planned}
					</p>
					{/* Five across at every width once the boxes carry names, which need the room. */}
					<ol className={`isolate grid grid-cols-5 gap-x-2 gap-y-3 ${pool ? "" : "sm:grid-cols-10 sm:gap-x-1.5"}`}>
						{Array.from({ length: Math.min(TEN, rules.planned) }, (_, slot) => {
							const index = newestFrom + slot
							const result = results[index]
							const card = cardOf(result)
							const face =
								typeof result === "object" ? poolArt(result, "w-full")
									: typeof result === "number" ? art(result, "w-full") : null
							return (
								// Keyed by its pull, not its place: a box used again would show the last
								// card's face under the new name until the new picture loads.
								<li key={index} className="flex flex-col items-center gap-1 text-[11px] tabular-nums text-gray-400">
									<span className={`relative w-full ${pool ? "max-w-16" : ""}`}>
										{face && card?.rarity === 3 && <SsrGlow uma={isUma} />}
										{face || blankBox(card && mark(isUma, card.rarity))}
									</span>
									<span>
										{index + 1}
										{pool && card && <span className="ml-1.5 font-semibold text-gray-100">{mark(isUma, card.rarity)}</span>}
									</span>
									{pool && <CardName>{card?.name}</CardName>}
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
					{drawnOf(3).map(([card, pulls]) => (
						<TallyLine
							key={card.game_id}
							art={poolArt(card, isUma ? "w-10" : "h-12") || <span className="w-9">{blankBox(otherMark)}</span>}
							name={card.name}
							count={word(pulls.length)}
							details={[pullNumbers(pulls)]}
						/>
					))}
					{(!pool || otherPulls.length > 0) && (
						<TallyLine name={otherName} count={otherPulls.length} details={[pullNumbers(otherPulls)]} />
					)}
				</ul>

				{[2, 1].map((rarity) => {
					const cards = drawnOf(rarity)
					if (cards.length === 0) return null
					return (
						<section key={rarity} className="border-t border-gray-700 pt-3">
							<h3 className={`${headingGap} flex justify-between text-sm font-semibold text-gray-100`}>
								{/* The row's own card has its line above. */}
								<span>{named.some((card) => card.rarity === rarity) ? "Other " : ""}{mark(isUma, rarity)}</span>{" "}
								<span className="tabular-nums">{cards.reduce((sum, [, pulls]) => sum + pulls.length, 0)}</span>
							</h3>
							<ul className="grid grid-cols-5 gap-x-2 gap-y-3 sm:grid-cols-7">
								{cards.map(([card, pulls]) => (
									<li key={card.game_id} title={pullNumbers(pulls) ?? undefined} className="flex flex-col items-center gap-1 text-[11px] text-gray-400">
										<span className="w-full max-w-14">{poolArt(card, "w-full") || blankBox(mark(isUma, rarity))}</span>
										<span className="font-semibold tabular-nums text-gray-100">x{pulls.length}</span>
										<CardName>{card.name}</CardName>
									</li>
								))}
							</ul>
						</section>
					)
				})}
			</div>
		</GalleryModal>
	)
}

/** A card's name under its box: two lines, kept free from the start so nothing below moves. */
function CardName({ children }: { children?: ReactNode }) {
	return (
		<span title={typeof children === "string" ? children : undefined} className="line-clamp-2 min-h-7 w-full text-center text-[11px] leading-3.5 wrap-break-word text-gray-300">
			{children}
		</span>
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
