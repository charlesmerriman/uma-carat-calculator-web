import type { BannerStepUp, BannerSupport, BannerUma, UserStepUpSelection } from "../../types"
import type { PlannedBannerTarget } from "../../utils/bannerHelpers"
import { formatDate } from "../../utils/dateFormat"
import {
	effectiveSelections,
	findStepFiveCards,
	roundsText,
	selectionsForStepUp,
	stepUpPool,
	type StepFiveCard
} from "../../utils/stepUpSelection"
import { hasLadder } from "../../utils/paidBanner"
import { sharedCardCatalogue } from "../../hooks/useEligibleCardCatalogue"
import { useOshiIds } from "../../hooks/useOshiIds"
import { FramedUma } from "../FramedUma"
import { ExtraCardsBadge } from "./ExtraCardsBadge"
import { FramedCard } from "../FramedCard"
import { cardFrameArt } from "../../utils/cardFrame"

/**
 * The cards whose art a step-up row should show: the step 5 picks, one for most
 * rows and one per climb for a player who picked different ones.
 *
 * An untouched step-up falls back to the DEFAULT selection's target — the most
 * recently available card — read through the same `effectiveSelections` seam the
 * picker and the campaign card use, so all three always agree about what the
 * user is looking at.
 *
 * The catalogue comes from sharedCardCatalogue, which keeps each sorted list
 * until the banner data changes: this runs for every step-up row on every key
 * press, and nothing memoizes a plain function call for us. Not the hook
 * (useEligibleCardCatalogue): a hook can't be skipped, so the uma and support
 * rows, which never need the list, would build it too.
 */
function resolveStepFiveCards(
	stepUp: BannerStepUp,
	allSelections: UserStepUpSelection[],
	umaBannerData: BannerUma[],
	supportBannerData: BannerSupport[]
) {
	const catalogue = sharedCardCatalogue({
		pool: stepUp.card_type === "uma" ? "uma" : "support",
		jpCutoffDate: stepUp.jp_cutoff_date,
		umaBannerData,
		supportBannerData,
	})
	return findStepFiveCards(
		effectiveSelections(
			selectionsForStepUp(allSelections, stepUp.id),
			stepUp,
			catalogue
		),
		stepUp,
		umaBannerData,
		supportBannerData
	)
}

/** Which of a step-up row's cards its odds are about, and how to choose another. */
interface StepFiveChoice {
	chosenId: number
	onChoose: (cardId: number) => void
}

/**
 * A step-up row's two or three different step 5 picks, first climb first. They
 * share the cell one picture has (8rem, .banner-grid's images track), so they
 * are drawn smaller. With `choice` each is a button, and the one the odds are
 * about has a line under it: never a dimmed neighbour, and nothing that moves.
 */
function StepFivePictures({ cards, large, choice }: { cards: StepFiveCard[]; large: boolean; choice?: StepFiveChoice }) {
	const oshiIds = useOshiIds()
	const two = cards.length === 2
	const umaSize = large ? (two ? "mt-2 w-20" : "mt-2 w-13") : two ? "w-12" : "w-9"
	const cardSize = large ? (two ? "h-23" : "h-17") : "h-12"

	return cards.map((card) => {
		const title = `Guaranteed at step 5, ${roundsText(card.climbs)}: ${card.name}`
		const art = card.uma ? (
			<FramedUma
				src={card.uma.portrait ?? card.image} layers={card.uma.portrait_layers} small={card.uma.portrait_layers_small}
				alt={card.name}
				oshi={oshiIds.has(card.uma.id)}
				className={umaSize}
			/>
		) : card.frame && !large ? (
			<FramedCard card={card.frame} alt={card.name} className={cardSize} />
		) : (
			<img src={card.image} alt={card.name} className={`${cardSize} w-auto object-contain`} />
		)
		if (!choice) return <span key={card.id} title={title} className="shrink-0">{art}</span>
		const chosen = card.id === choice.chosenId
		return (
			<button
				key={card.id}
				type="button"
				aria-label={`Odds for ${card.name}`}
				aria-pressed={chosen}
				title={title}
				onClick={() => choice.onChoose(card.id)}
				className={`flex shrink-0 cursor-pointer items-end self-center border-b-2 pb-0.5 transition ${chosen ? "border-brand" : "border-transparent hover:border-gray-500"}`}
			>
				{art}
			</button>
		)
	})
}

/**
 * A planner row's card art: the first two featured umas (framed) or cards and
 * a "+N" for the rest, or on a step-up the step 5 picks, falling back to the
 * campaign art and then to the pool chip, so the cell is never blank before the
 * art is uploaded.
 *
 * Shared by BannerRow (both layouts) and the share picture, so the picture
 * shows exactly the art the sheet does. Images only: the caller decides whether
 * the cell links anywhere. `choice` makes a step-up's several picks the row's
 * control for which card its odds are about. `large` is the picture's: art as big as its row
 * allows (92px cards, 80px umas, for the sheet's 56), since the art is what a
 * picture is looked at for.
 */
export function BannerArt({ target, userStepUpSelectionData, umaBannerData, supportBannerData, large = false, choice }: {
	target: PlannedBannerTarget
	userStepUpSelectionData: UserStepUpSelection[]
	umaBannerData: BannerUma[]
	supportBannerData: BannerSupport[]
	large?: boolean
	choice?: StepFiveChoice
}) {
	// The person's favorite umas, drawn in the rainbow frame (FramedUma).
	const oshiIds = useOshiIds()
	// The picture's sizes fill its row's inner height (PlanPicture: a 106 px
	// row with 6 px of padding and its border leaves 92): a card at the full
	// 92. An uma is smaller and sits lower, because her layered ears rise a
	// sixth of the tile above it and must stay inside the row's border: too
	// big, or centred, they crossed it (a tester, 2026-11-20). At 80 px, pushed
	// 4 px down by mt-2 (a centred item's margin moves it half its size), her
	// ear tips sit about 3 px inside the top border. Two umas, 80 + 6 + 80,
	// fit the 172 px cell.
	const umaSize = large ? "mt-2 w-20" : "w-14"
	const cardClass = large ? "h-23 w-auto object-contain" : "thumb-banner"

	if (target.type === "StepUp") {
		const pool = stepUpPool(target)
		// Only a step-up has a step 5 pick. The others show their own picture, or
		// their chip, and the campaign's cutoff doesn't describe their pools.
		const ladder = hasLadder(target.banner)
		const hint = ladder ? pool?.hint : undefined
		const cards = !ladder
			? []
			: resolveStepFiveCards(
					target.banner,
					userStepUpSelectionData,
					umaBannerData,
					supportBannerData
				)
		if (cards.length > 1) return <StepFivePictures cards={cards} large={large} choice={choice} />
		const [guaranteedCard] = cards
		if (guaranteedCard?.uma) {
			return (
				<FramedUma
					src={guaranteedCard.uma.portrait ?? guaranteedCard.image} layers={guaranteedCard.uma.portrait_layers} small={guaranteedCard.uma.portrait_layers_small}
					alt={guaranteedCard.name}
					oshi={oshiIds.has(guaranteedCard.uma.id)}
					title={`Guaranteed at step 5: ${guaranteedCard.name}`}
					className={umaSize}
				/>
			)
		}
		if (guaranteedCard) {
			return guaranteedCard.frame && !large ? (
				<span title={`Guaranteed at step 5: ${guaranteedCard.name}`}>
					<FramedCard card={guaranteedCard.frame} alt={guaranteedCard.name} className="h-14" />
				</span>
			) : (
				<img
					src={guaranteedCard.image}
					alt={guaranteedCard.name}
					className={cardClass}
					title={`Guaranteed at step 5: ${guaranteedCard.name}`}
				/>
			)
		}
		if (target.banner.image) {
			return <img src={target.banner.image} alt={target.banner.name} className={cardClass} title={hint} />
		}
		// Typographic fallback. The cutoff rides with it because this chip is
		// exactly the statement it qualifies: "★3 cards, released by this date".
		return (
			<div title={hint} className="flex flex-col items-center justify-center leading-none">
				<span className={`step-up-pool-chip ${large ? "text-[22px]" : "text-sm"} font-bold text-step-up`}>{pool?.chip}</span>
				{ladder && pool?.cutoff && <span className={large ? "mt-1 text-[13px] text-gray-300" : "mt-0.5 text-[9px] text-gray-400"}>≤ {formatDate(pool.cutoff)}</span>}
			</div>
		)
	}

	// A step-up has no featured cards (the player picks their own from the back
	// catalogue), and an empty row has none yet.
	const images =
		target.type === "Uma" ? target.banner.umas : target.type === "Support" ? target.banner.support_cards : []
	return (
		<>
			{target.type === "Uma"
				? target.banner.umas.slice(0, 2).map((uma) => (
						<FramedUma
							key={uma.id}
							src={uma.portrait ?? uma.image} layers={uma.portrait_layers} small={uma.portrait_layers_small}
							alt={uma.name}
							oshi={oshiIds.has(uma.id)}
							className={umaSize}
						/>
					))
				: target.type === "Support" && !large
					// The sheet draws a card in the game's frame (FramedCard). The
					// share picture keeps the bordered art for now: it inlines every
					// image, the frame's SVG layers included, and its iPhone export
					// is still being looked at (board, "Plan Images Export").
					? target.banner.support_cards.slice(0, 2).map((card) => (
							<FramedCard key={card.id} card={cardFrameArt(card)} alt={card.name} className="h-14" />
						))
					: images.slice(0, 2).map((img) => (
							<img key={img.name} src={img.image} alt={img.name} className={cardClass} />
						))}
			<ExtraCardsBadge hidden={images.length - 2} large={large} />
		</>
	)
}
