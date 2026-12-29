import type { ReactNode } from "react"
import { Sparkles } from "lucide-react"
import type { BannerSupport, BannerUma, UserStepUpSelection } from "../../../types"
import type { BannerResources, PullSources } from "../../../hooks/bannerResources"
import { EMPTY_BANNER_RESOURCES } from "../../../hooks/bannerResources"
import { plannedBannerRowType, plannedBannerTarget, plannedBannerTimeline, plannedCountDate, plannedPulls, plannedSteps } from "../../../utils/bannerHelpers"
import type { PullCountStatus } from "../../../utils/bannerHelpers"
import { bannerRowFigures } from "../../../utils/bannerRowFigures"
import { formatDate } from "../../../utils/dateFormat"
import { hasLadder, paidKind, paidUnit } from "../../../utils/paidBanner"
import type { PaidUnit } from "../../../utils/paidBanner"
import { isExcludedFromProjection } from "../../../utils/rowOptions"
import { planPictureLayout, splitColumns } from "../../../utils/planPictureLayout"
import type { PlannerMarker, PlannerRow } from "../../../utils/plannerSections"
import { PictureFooter, PictureHeadline, PictureMark } from "../../share/PictureParts"
import { Avatar } from "../../account/Avatar"
import { BannerArt } from "../BannerArt"
import { BannerTypeChip } from "../BannerTypeBadge"
import type { PortraitLayers } from "../../../types/portraitLayers"

/**
 * The pull plan as a picture, made to be posted (notes/share-plan-image-plan.md).
 *
 * A poster, not a copy of the sheet. Someone scrolling past it in Discord sees
 * it at half size or less, so it leads with what reads at that size: the
 * plan's totals as big figures, then each banner as a card with its art, its
 * name and its pull count large, the count the biggest thing on the card. Of
 * the sheet's four stat boxes a card keeps two, Carats and Max Pulls (Max
 * Steps on a step-up). It had all four until 2026-12-23: at that size nobody
 * could read them, and they took the room the art and the name needed (owner).
 *
 * Nothing in it is under 13px but the type pill (12px), and its palest ink is
 * gray-300: shrunk in a feed, anything smaller or paler is gone.
 *
 * The banners hang off a dated rail, so the picture reads as the schedule it
 * is, and the sheet's scenario and anniversary bands become dated milestones
 * on the same rail.
 *
 * Every colour is a theme token, and the root paints the theme's own page glow
 * (`.share-picture` in App.css), so the picture comes out in the player's theme,
 * colorblind mode included. It is drawn while mounted in the page, which is why
 * the tokens reach it.
 *
 * Its numbers come from `bannerRowFigures`, the helper the sheet reads, so the
 * picture and the sheet can't disagree. Fixed width (960px, drawn at 2x), so
 * the picture is the same on a phone as on a desktop.
 *
 * Every banner is always drawn, at full size. From 31 banners the cards run
 * in two columns side by side (planPictureLayout), each exactly the poster's
 * width on a 1,880px picture, so a long plan grows wider instead of into a
 * strip too tall to read.
 */
export function PlanPicture({
	plannerRows,
	bannerResources,
	pullSources,
	umaBannerData,
	supportBannerData,
	userStepUpSelectionData,
	ownerName,
	ownerPicture,
	ownerPictureLayers = null,
	hideSpend,
	now,
	balancesDated = false,
}: {
	plannerRows: PlannerRow[]
	/** Positional against the plan's rows: read by each row's ORIGINAL index. */
	bannerResources: BannerResources[]
	/** The projection's own answer. No box here prints it; bannerRowFigures, which the picture shares with the sheet, needs it. */
	pullSources: PullSources
	umaBannerData: BannerUma[]
	supportBannerData: BannerSupport[]
	userStepUpSelectionData: UserStepUpSelection[]
	/** Shown only when the player ticks the box; null reads "My pull plan". */
	ownerName: string | null
	/** The account's picture (its first favorite uma), shown beside the name
	 *  under the same box. The player's own favorite, so the rainbow frame. */
	ownerPicture: string | null
	/** The same picture's layered art (FramedUma `layers`). */
	ownerPictureLayers?: PortraitLayers | null
	/** Leaves out the paid carats tile, for players who'd rather not show spend. */
	hideSpend: boolean
	now: Date
	/** `now` is a date the player set ("Balances as of"), so the foot says so: a bare one reads as the day the picture was made. */
	balancesDated?: boolean
}) {
	const banners = plannerRows.flatMap((row) => (row.kind === "banner" ? [row] : []))
	const resourcesOf = (index: number) => bannerResources[index] ?? EMPTY_BANNER_RESOURCES

	// Steps and scouts, which are never added to each other or to the pulls. A
	// Stamp Banner's number is pulls, so it joins them.
	const paidTotal = (unit: PaidUnit["many"]): number =>
		banners.reduce((sum, row) => sum + (paidUnit(row.banner.banner_step_up).many === unit ? plannedSteps(row.banner) : 0), 0)
	const totalPulls = banners.reduce((sum, row) => sum + plannedPulls(row.banner), 0) + paidTotal("pulls")
	const totalSteps = paidTotal("steps")
	const totalScouts = paidTotal("scouts")
	const paidNote = [
		...(totalSteps > 0 ? [`${totalSteps} step-up ${totalSteps === 1 ? "step" : "steps"}`] : []),
		...(totalScouts > 0 ? [`${totalScouts} paid ${totalScouts === 1 ? "scout" : "scouts"}`] : []),
	].join(" and ")
	const freeSpent = banners.reduce((sum, row) => sum + resourcesOf(row.index).freeCaratsSpent, 0)
	const paidSpent = banners.reduce((sum, row) => sum + resourcesOf(row.index).paidCaratsSpent, 0)

	// The plan's tightest moment, the same figure as the forecast's headline
	// (CaratForecastChart): the free carats left after each banner that is
	// charged and still running, at the lowest. Short is the over-budget red.
	const charged = banners.filter(
		(row) =>
			!isExcludedFromProjection(row.banner) &&
			!bannerRowFigures(row.banner, resourcesOf(row.index), pullSources, plannedBannerRowType(row.banner) === "StepUp", now).bannerHasEnded
	)
	const lowest = charged.length
		? Math.min(...charged.map((row) => resourcesOf(row.index).freeCarats - resourcesOf(row.index).freeCaratsSpent))
		: null

	// The dates the plan covers, from the first banner's start to the last one's end.
	const timelines = banners.flatMap((row) => plannedBannerTimeline(row.banner) ?? [])
	const firstStart = timelines.reduce<string | null>(
		(first, timeline) => (first === null || Date.parse(timeline.start_date) < Date.parse(first) ? timeline.start_date : first),
		null
	)
	const lastEnd = timelines.reduce<string | null>(
		(last, timeline) => (last === null || Date.parse(timeline.end_date) > Date.parse(last) ? timeline.end_date : last),
		null
	)

	const layout = planPictureLayout(banners.length)

	return (
		<div
			data-layout={layout}
			className={`share-picture relative ${layout === "columns" ? "w-[1880px]" : "w-[960px]"} overflow-hidden text-gray-100`}
		>
			{/* A racecourse rail in the corner, in the theme's accent: decoration only. */}
			<div className="share-picture-track" />

			<header className="relative px-10 pt-9 pb-8">
				<div className="flex items-start justify-between gap-8">
					<div className="flex min-w-0 items-center gap-4">
						{ownerPicture && <Avatar src={ownerPicture} layers={ownerPictureLayers} size="lg" oshi />}
						<div className="min-w-0">
							<PictureHeadline>
								{ownerName ? `${ownerName}'s pull plan` : "My pull plan"}
							</PictureHeadline>
							<p className="mt-2 text-[16.5px] text-gray-300">
								{banners.length} {banners.length === 1 ? "banner" : "banners"}
								{firstStart && lastEnd && `, ${formatDate(firstStart)} to ${formatDate(lastEnd)}`}
							</p>
						</div>
					</div>
					<PictureMark />
				</div>

				<div className="mt-7 flex gap-3">
					<Tile
						label="Pulls planned"
						value={totalPulls.toLocaleString()}
						note={paidNote ? `and ${paidNote}` : undefined}
					/>
					<Tile label="Free carats spent" value={freeSpent.toLocaleString()} />
					{!hideSpend && paidSpent > 0 && <Tile label="Paid carats spent" value={paidSpent.toLocaleString()} />}
					{lowest !== null &&
						(lowest < 0 ? (
							<Tile label="Carats short" value={(-lowest).toLocaleString()} note="at the plan's lowest point" tone="over" />
						) : (
							<Tile label="Carats to spare" value={lowest.toLocaleString()} note="at the plan's lowest point" tone="ok" />
						))}
				</div>
			</header>

			{/* The rail: a date column, the line with a node per entry, and the
			    entries; for a long plan, two such columns side by side, read
			    left first. Each column's line is one absolute stroke through its
			    node column, from the first node to the last, so a column is only as
			    tall as its own rows (items-start): stretched to its neighbour's
			    height, the shorter one's line ran on past its last banner. */}
			<div className={`relative px-10 ${layout === "columns" ? "grid grid-cols-2 items-start gap-x-10" : ""}`}>
				{(layout === "columns" ? splitColumns(plannerRows) : [plannerRows]).map((rows, column) => (
					<div key={column} className="relative flex flex-col gap-2.5">
						<div className="absolute top-11 bottom-11 left-[120px] w-0.5 -translate-x-1/2 bg-brand/25" />
						{rows.map((plannerRow) =>
							plannerRow.kind === "band" ? (
								plannerRow.markers.map((marker) => <Milestone key={marker.key} marker={marker} />)
							) : (
								<BannerEntry
									key={plannerRow.banner.id ?? plannerRow.banner.tempId}
									plannerRow={plannerRow}
									resources={resourcesOf(plannerRow.index)}
									pullSources={pullSources}
									umaBannerData={umaBannerData}
									supportBannerData={supportBannerData}
									userStepUpSelectionData={userStepUpSelectionData}
									now={now}
								/>
							)
						)}
					</div>
				))}
			</div>

			<PictureFooter lead="Plan yours at" now={now} dateLead={balancesDated ? "Balances as of" : undefined} />
		</div>
	)
}

/** The rail's three columns: the date, the node, the entry. The line sits at 120px. */
const RAIL_ROW = "grid grid-cols-[104px_32px_minmax(0,1fr)] items-center"

/** A node, centred on the line by flex. With `mx-auto` the nodes came out
 *  off the line in the PNG (cause not pinned down); flex draws them on it. */
function RailNode({ children }: { children: ReactNode }) {
	return <div className="relative flex justify-center">{children}</div>
}

const TILE_TONES = {
	ok: { box: "border-pull-ok-border/50 bg-pull-ok-border/10", value: "text-pull-ok" },
	over: { box: "border-pull-over-border/60 bg-pull-over-border/10", value: "text-pull-over" },
}

/** One of the header's headline figures. */
function Tile({ label, value, note, tone }: { label: string; value: string; note?: string; tone?: keyof typeof TILE_TONES }) {
	const style = tone ? TILE_TONES[tone] : { box: "border-edge bg-(--card-fill)", value: "text-gray-50" }
	return (
		<div className={`min-w-0 flex-1 rounded-xl border px-4 py-3 ${style.box}`}>
			<p className="text-[13px] font-semibold tracking-wider text-gray-300 uppercase">{label}</p>
			<p className={`font-display mt-1.5 text-[1.75rem] leading-none font-bold tabular-nums ${style.value}`}>{value}</p>
			{note && <p className="mt-1.5 text-[13.5px] text-gray-300">{note}</p>}
		</div>
	)
}

/** A scenario launch or an anniversary, as a dated point on the rail. Styled
 *  like the sheet's band (PlannerSectionBand): a scenario in the accent, an
 *  anniversary with a sparkle. */
function Milestone({ marker }: { marker: PlannerMarker }) {
	const scenario = marker.kind === "scenario"
	return (
		<div className={`${RAIL_ROW} py-1`}>
			<span className="pr-1 text-right text-[13.5px] text-gray-300 tabular-nums">{formatDate(marker.startDate)}</span>
			<RailNode>
				<span className="h-2.5 w-2.5 rotate-45 bg-brand" />
			</RailNode>
			<div className="flex min-w-0 items-center gap-3">
				<span
					className={`flex shrink-0 items-center gap-1.5 text-[16.5px] tracking-wide ${
						scenario ? "font-semibold text-brand" : "font-medium text-gray-200"
					}`}
				>
					{!scenario && <Sparkles className="h-4 w-4 text-brand/85" aria-hidden="true" />}
					{marker.name}
				</span>
				<span className="h-px flex-1 bg-brand/20" />
			</div>
		</div>
	)
}

/** The big count's colour: green on pity, red over budget, plain otherwise. */
const COUNT_TEXT: Record<PullCountStatus, string> = {
	ok: "text-pull-ok",
	neutral: "text-gray-50",
	over: "text-pull-over",
}

/** The meter's affordable part, in the sheet's field colours. */
const METER_FILL: Record<PullCountStatus, string> = {
	ok: "bg-pull-ok-border",
	neutral: "bg-pull-neutral-border",
	over: "bg-pull-neutral-border",
}

/** The small name over each of a card's two figures. */
const STAT_LABEL = "text-[13.5px] font-normal text-gray-300"

function BannerEntry({ plannerRow, resources, pullSources, umaBannerData, supportBannerData, userStepUpSelectionData, now }: {
	plannerRow: Extract<PlannerRow, { kind: "banner" }>
	resources: BannerResources
	pullSources: PullSources
	umaBannerData: BannerUma[]
	supportBannerData: BannerSupport[]
	userStepUpSelectionData: UserStepUpSelection[]
	now: Date
}) {
	const banner = plannerRow.banner
	const target = plannedBannerTarget(banner)
	const bannerType = plannedBannerRowType(banner)
	const isStepUp = bannerType === "StepUp"
	const figures = bannerRowFigures(banner, resources, pullSources, isStepUp, now)
	const timeline = plannedBannerTimeline(banner)
	const countDate = plannedCountDate(banner)
	const excluded = isExcludedFromProjection(banner)
	// The sheet's last box, whole: its label is what turns to "Max Steps" on a
	// step-up row, and that is decided in one place (bannerRowFigures).
	const most = figures.stats[3]

	// number_of_pulls carries STEPS on a step-up row (step-up.md).
	const count = banner.number_of_pulls
	const ceiling = isStepUp ? figures.stepUpperBound : figures.pullUpperBound
	const words = paidUnit(banner.banner_step_up)
	const unit = isStepUp ? (count === 1 ? words.one : words.many) : count === 1 ? "pull" : "pulls"

	// What the meter says: how much of the planned count the carats cover,
	// against the most the banner could take. Over budget, the part past the
	// ceiling turns red. An ended or uncounted banner gets no meter.
	const scale = Math.max(count, ceiling, 1)
	const showMeter = !figures.bannerHasEnded && !excluded && count > 0
	const caption: ReactNode = figures.bannerHasEnded ? (
		<span className="text-gray-300">Ended</span>
	) : excluded ? (
		<span className="text-gray-300">Not counted</span>
	) : figures.countStatus === "over" ? (
		<span className="text-pull-over">Over budget</span>
	) : figures.countStatus === "ok" && hasLadder(banner.banner_step_up) ? (
		<span className="text-pull-ok">{isStepUp ? "Full round" : "On pity"}</span>
	) : null

	return (
		<div className={RAIL_ROW}>
			<div className="pr-1 text-right leading-tight tabular-nums">
				{timeline ? (
					<>
						<p className="text-[15.5px] font-semibold text-gray-100">{formatDate(timeline.start_date)}</p>
						<p className="mt-0.5 text-[13.5px] text-gray-300">to {formatDate(timeline.end_date)}</p>
						{/* Its Carats and Max Pulls are for this date, not the end. */}
						{countDate && (
							<p className="mt-1.5 text-[13.5px] text-gray-300">
								Counted to
								<br />
								{formatDate(countDate.toISOString())}
							</p>
						)}
					</>
				) : (
					<p className="text-[13.5px] text-gray-300">–</p>
				)}
			</div>
			<RailNode>
				<span className="h-3 w-3 rounded-full border-2 border-brand bg-gray-900" />
			</RailNode>

			<div
				className={`flex min-h-26.5 items-center gap-4 rounded-xl border border-edge bg-(--card-fill) py-1.5 pr-4 pl-3 shadow-(--card-shadow) ${
					excluded ? "opacity-60" : ""
				}`}
			>
				{/* 106px tall with py-1.5, and 172px wide: the art fills the row (BannerArt `large`). */}
				<div className="relative flex w-43 shrink-0 items-center justify-center gap-1.5">
					<BannerArt
						target={target}
						userStepUpSelectionData={userStepUpSelectionData}
						umaBannerData={umaBannerData}
						supportBannerData={supportBannerData}
						large
					/>
				</div>

				<div className="min-w-0 flex-1">
					<BannerTypeChip type={bannerType} paid={paidKind(banner.banner_step_up)} />
					{/* Four lines: the longest two-uma name takes three, or four in a wide system font. */}
					<p className="mt-1.5 line-clamp-4 text-[19px] leading-snug font-semibold text-gray-50">
						{target.type === "Empty" ? "–" : target.banner.name}
					</p>
				</div>

				{/* Carats are plain ink and red below zero, the summary tile's own red.
				    Never the theme's accent (they were): it is green on some themes,
				    where a shortfall read as good news. */}
				<dl className="flex w-[104px] shrink-0 flex-col gap-2 text-[19px] leading-tight font-semibold text-gray-50 tabular-nums">
					<div>
						<dt className={STAT_LABEL}>Carats</dt>
						<dd className={figures.displayFreeCarats < 0 ? "text-pull-over" : undefined}>{figures.displayFreeCarats.toLocaleString()}</dd>
					</div>
					<div>
						<dt className={STAT_LABEL}>{most.label}</dt>
						<dd>{most.value}</dd>
					</div>
				</dl>

				<div className="w-[112px] shrink-0 text-center">
					<p className={`font-display ${count < 1000 ? "text-[2.75rem]" : "text-[2.25rem]"} leading-none font-bold tabular-nums ${COUNT_TEXT[figures.countStatus]}`}>
						{count.toLocaleString()}
					</p>
					<p className="mt-0.5 text-[15px] text-gray-300">{unit}</p>
					{showMeter && (
						<div className="mt-1.5 flex h-1.5 overflow-hidden rounded-full bg-gray-700">
							<div className={METER_FILL[figures.countStatus]} style={{ width: `${(Math.min(count, ceiling) / scale) * 100}%` }} />
							{count > ceiling && <div className="bg-pull-over-border" style={{ width: `${((count - ceiling) / scale) * 100}%` }} />}
						</div>
					)}
					{caption && <p className="mt-1 text-[14px] leading-tight font-semibold">{caption}</p>}
					{banner.reserved_copies > 0 && (
						<p className={`mt-0.5 text-[13.5px] leading-tight ${figures.reservedStatus === "over" ? "text-pull-over" : "text-gray-300"}`}>
							+{banner.reserved_copies} reserved
						</p>
					)}
				</div>
			</div>
		</div>
	)
}
