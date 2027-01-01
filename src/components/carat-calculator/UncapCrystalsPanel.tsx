import { useRef } from "react"
import { useRollingFigures } from "../../motion/useRollingFigures"
import { Figure } from "../Figure"
import { useCalculatorData } from "../../services/CalculatorContext"
import { useEstimateBanner } from "../../hooks/useEstimateBanner"
import { useSsrCrystalsLeft, useUncapCrystals } from "../../hooks/useUncapCrystals"
import { projectionAnchor } from "../../utils/projectionAnchor"
import { EstimateBannerSelect } from "./EstimateBannerSelect"

// Cell showing a value (or placeholder when no date selected) with optional colored background.
// `unit` is the singular noun; it pluralises on anything but exactly 1, so the
// cell reads "1 Crystal" / "0 Crystals" rather than relying on the column header
// to say what the number counts.
// `left` is what the plan's other banners leave of `value`: "13 of 19 left".
const CrystalCell = ({ value, left, selected, green, unit, className = "" }: { value: number; left?: number; selected: boolean; green: boolean; unit: string; className?: string }) => (
	<div
		className={[
			"flex items-center justify-center px-2 py-1.5 text-sm font-bold",
			green ? "crystal-cell--available" : "bg-gray-700 text-gray-300",
			className,
		].join(" ")}
	>
		{left !== undefined ? (
			// Leading 4 keeps the larger number inside the line of the words beside it, so the row is no taller than without it.
			<span><span className="text-xl leading-4"><Figure>{left.toLocaleString()}</Figure></span> of <Figure>{value.toLocaleString()}</Figure> left</span>
		) : selected ? <span><Figure>{value.toLocaleString()}</Figure> {unit}{value === 1 ? "" : "s"}</span> : "–"}
	</div>
)

export const UncapCrystalsPanel = () => {
	const { userStatsData, incomeLedger, championsMeetingRankData, leagueOfHeroesRankData, supportBannerData, calculationConstants } =
		useCalculatorData()
	const { now } = projectionAnchor(userStatsData)

	// Uncap crystals are a SUPPORT-CARD currency (SSR/SR are support rarities),
	// so the list is the support banner catalogue rather than the whole
	// timeline — a timeline window is named for the uma banner running in it,
	// which made half the options meaningless here.
	const { options, selected, select } = useEstimateBanner("uncapCrystals.selectedBannerId", supportBannerData, now)
	// The estimate is purely a function of the end date.
	const selectedEndDate = selected?.banner.banner_timeline.end_date ?? null

	// Race payouts come from incomeLedger, not championsMeetingData /
	// leagueOfHeroesData: the ledger is where a race event's reward instant is
	// decided (a CM settles 24h before its listed end), so reading the raw event
	// lists here would put this panel a day out of step with the banner rows.
	const crystals = useUncapCrystals(
		userStatsData,
		incomeLedger,
		championsMeetingRankData,
		leagueOfHeroesRankData,
		selectedEndDate,
		calculationConstants,
	)
	// Only once the plan's other banners have taken some. Until then what is left
	// is all of them, and the cell says that once.
	const left = useSsrCrystalsLeft(selected?.banner ?? null)
	const ssrLeft = left !== null && left < crystals.ssrCrystals ? left : undefined
	const cellsRef = useRef<HTMLDivElement>(null)
	useRollingFigures(cellsRef)

	return (
		<div className="flex flex-1 flex-col gap-3">
			<EstimateBannerSelect type="Support" options={options} selected={selected} onSelect={select} />

			<div ref={cellsRef} className="grid flex-1 grid-cols-2 grid-rows-[auto_1fr_1fr] overflow-hidden rounded-lg border border-gray-700">
				{/* Column headers */}
				<div className="border-b border-r border-gray-700 col-name px-2 py-1.5 text-center">SSR</div>
				<div className="border-b border-gray-700 col-name px-2 py-1.5 text-center">SR</div>

				{/* Crystal rows (green) */}
				<CrystalCell value={crystals.ssrCrystals} left={ssrLeft} selected={!!selectedEndDate} green unit="Crystal" className="border-r border-b border-gray-700" />
				<CrystalCell value={crystals.srCrystals} selected={!!selectedEndDate} green unit="Crystal" className="border-b border-gray-700" />

				{/* Shard rows (neutral) — each cell names its own unit now, so the
				    header only has to carry the rarity */}
				<CrystalCell value={crystals.ssrShards} selected={!!selectedEndDate} green={false} unit="Shard" className="border-r border-gray-700" />
				<CrystalCell value={crystals.srShards} selected={!!selectedEndDate} green={false} unit="Shard" />
			</div>
		</div>
	)
}
