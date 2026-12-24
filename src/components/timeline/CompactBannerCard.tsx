import { CalendarDays, Gift, Star } from "lucide-react"
import { useAdminTarget } from "../../hooks/useAdminTarget"
import { useCalculatorData } from "../../services/CalculatorContext"
import type { BannerKey } from "../../utils/bannerHelpers"
import { timelineNamedRateUps, timelineSupportTiles } from "../../utils/bannerHelpers"
import { nicknamesOf } from "../../utils/characterNicknames"
import type { DatedRelease } from "../../utils/dailyLegendRaces"
import { formatDate } from "../../utils/dateFormat"
import { cardHref, umaHref, umaPageId } from "../../utils/encyclopediaRoutes"
import { rarityLabel } from "../../utils/storyEvents"
import { nameMatches } from "../../utils/searchText"
import type { BannerSupport, BannerUma, LegendRaceEvent, StoryEvent, UserPlannedBanner } from "../../types"
import { AnniversaryEventPills } from "./AnniversaryEventStrip"
import { CategoryChip } from "./CategoryChip"
import {
	CompactArt,
	CompactCard,
	CompactLine,
	CompactWhen,
	LegendRaceEventMini,
	MiniTile,
	StoryEventMini,
	type MiniArt,
} from "./CompactCard"
import { LegendRaceNote } from "./LegendRaceNote"
import {
	getBannerStatusClasses,
	getBannerStatusShortLabel,
	windowSideStatus,
	type BannerCardStatus,
} from "./bannerCardStatus"
import { buildWindowSections, featuredTitle, staggerNotes } from "./timelineShared"
import type { BannerWindowGroup, BannerWindowSection, TimelineFocusProps } from "./timelineShared"

/**
 * Past this many tiles a side's names go under them, so the tiles get the line
 * to themselves. A phone's line is full sooner.
 */
const MANY_TILES = 4
const MANY_TILES_ON_A_PHONE = 2

/**
 * A banner window as one compact row: a line per section (BannerWindowCard's
 * own `buildWindowSections`, so the two views always hold the same banners),
 * and one strip under them for the campaign, the labels and the events.
 *
 * A line gives its OWN dates: two banners in a window can close on different
 * days, and with the dates on each line nothing has to say so in words.
 */
export function CompactBannerCard({
	group,
	today,
	plannedBannerKeys,
	stagedBanners,
	onAddBanner,
	legendRaces,
	storyEvents,
	legendRaceEvents,
	searchQuery,
	onOpen,
	focusRef,
	isFocused,
}: {
	group: BannerWindowGroup
	today: Date
	plannedBannerKeys: Set<BannerKey>
	stagedBanners: UserPlannedBanner[]
	onAddBanner: (banner: BannerUma | BannerSupport, type: "Uma" | "Support") => void
	legendRaces: DatedRelease[]
	storyEvents: StoryEvent[]
	legendRaceEvents: LegendRaceEvent[]
	/** What the search box holds: a match the row would hide is named on it. */
	searchQuery: string
	onOpen: () => void
} & TimelineFocusProps) {
	const { characterNicknames } = useCalculatorData()
	const sections = buildWindowSections(group.banners)
	const names = sections.map(sectionNames)
	const title =
		featuredTitle(names.flatMap((side) => side.umas), names.flatMap((side) => side.supports)) ??
		`the banners from ${formatDate(group.start_date)}`
	const notes = staggerNotes(sections, group)
	const stepUps = group.banners.flatMap((banner) => banner.banner_step_ups ?? [])
	// The SRs and Rs are the full card's, but one the reader searched for is why
	// this row is on screen, so it is named.
	const found = searchQuery.trim() === "" ? [] : sections
		.flatMap((section) => section.supportWindow.banner_supports.flatMap(timelineNamedRateUps))
		.filter((card) => nameMatches(searchQuery, card.name, ...nicknamesOf(card.character_id, characterNicknames)))

	const foot = [
		group.anniversary_event && <AnniversaryEventPills key="campaign" event={group.anniversary_event} stepUps={stepUps} />,
		...sections.map((section) =>
			section.primary.banner_category === "standard"
				? null
				: <CategoryChip key={`chip-${section.primary.id}`} category={section.primary.banner_category} />
		),
		...legendRaces.map((release) => (
			<LegendRaceNote key={`batch-${release.id}`} size="xs" release={release} windowStartDate={group.start_date} now={today} />
		)),
		...notes.map(({ text }) => (
			<span key={text} role="note" data-size="xs" className="tl-pill border-staging/40 font-medium text-gray-200">
				{text}
			</span>
		)),
		...found.map((card) => (
			<span key={`sr-${card.id}`} data-size="xs" className="tl-pill border-gray-600 bg-gray-700 font-semibold text-gray-100">
				{rarityLabel(card.rarity ?? 3)} {card.name}
			</span>
		)),
		...legendRaceEvents.map((event) => <LegendRaceEventMini key={`legend-${event.id}`} event={event} />),
		...storyEvents.map((event) => <StoryEventMini key={`event-${event.id}`} event={event} />),
	].filter(Boolean)

	return (
		<CompactCard focusRef={focusRef} isFocused={isFocused} foot={foot.length > 0 ? foot : undefined}>
			<h3 className="sr-only">{title}</h3>
			{sections.map((section, index) => (
				<SectionLine
					key={section.primary.id}
					section={section}
					group={group}
					today={today}
					title={title}
					plannedBannerKeys={plannedBannerKeys}
					stagedBanners={stagedBanners}
					onAddBanner={onAddBanner}
					onOpen={index === 0 ? onOpen : undefined}
				/>
			))}
		</CompactCard>
	)
}

function sectionNames(section: BannerWindowSection): { umas: string[]; supports: string[] } {
	return {
		umas: section.umaWindow.banner_umas.flatMap((banner) => banner.umas.map((uma) => uma.name)),
		supports: section.supportWindow.banner_supports.flatMap((banner) => timelineSupportTiles(banner).map((card) => card.name)),
	}
}

function SectionLine({ section, group, today, title, plannedBannerKeys, stagedBanners, onAddBanner, onOpen }: {
	section: BannerWindowSection
	group: BannerWindowGroup
	today: Date
	title: string
	plannedBannerKeys: Set<BannerKey>
	stagedBanners: UserPlannedBanner[]
	onAddBanner: (banner: BannerUma | BannerSupport, type: "Uma" | "Support") => void
	onOpen?: () => void
}) {
	const { primary, umaWindow, supportWindow, isStaggered } = section
	const adminTarget = useAdminTarget("bannertimeline", primary.id)
	const umaBanner = umaWindow.banner_umas[0]
	const supportBanner = supportWindow.banner_supports[0]
	// The two halves of a staggered release run on different days: the line then
	// gives the whole window, and the strip says how each half differs.
	const dates = isStaggered ? group : primary
	return (
		<CompactLine
			adminTarget={adminTarget}
			name={title}
			onOpen={onOpen}
			art={<CompactArt src={section.image} icon={CalendarDays} />}
			when={<CompactWhen start={dates.start_date} end={dates.end_date} isPredicted={dates.is_predicted} today={today} />}
		>
			{umaBanner && (
				<CompactSide
					kind="uma"
					bannerId={umaBanner.id}
					alone={!supportBanner}
					items={umaBanner.umas}
					hrefOf={(uma) => {
						const page = umaPageId(uma)
						return page === null ? null : umaHref(page)
					}}
					freePulls={umaBanner.free_pulls}
					recommended={umaBanner.is_recommended === true}
					status={windowSideStatus("Uma", umaBanner, umaWindow.end_date, today, plannedBannerKeys, stagedBanners)}
					onStage={() => onAddBanner(umaBanner, "Uma")}
				/>
			)}
			{supportBanner && (
				<CompactSide
					kind="card"
					bannerId={supportBanner.id}
					alone={!umaBanner}
					items={timelineSupportTiles(supportBanner)}
					hrefOf={(card) => (card.game_id ? cardHref(card.game_id) : null)}
					freePulls={supportBanner.free_pulls}
					recommended={supportBanner.is_recommended === true}
					status={windowSideStatus("Support", supportBanner, supportWindow.end_date, today, plannedBannerKeys, stagedBanners)}
					onStage={() => onAddBanner(supportBanner, "Support")}
				/>
			)}
		</CompactLine>
	)
}

/** One banner of a line: its umas or its cards, their names, what is free, and its Stage button. */
function CompactSide<T extends MiniArt>({ kind, bannerId, alone, items, hrefOf, freePulls, recommended, status, onStage }: {
	kind: "uma" | "card"
	bannerId: number
	/** The section's only banner: it can have both columns. */
	alone: boolean
	items: T[]
	hrefOf: (item: T) => string | null
	freePulls: number
	recommended: boolean
	status: BannerCardStatus
	onStage: () => void
}) {
	const adminTarget = useAdminTarget(kind === "uma" ? "banneruma" : "bannersupport", bannerId)
	const many = items.length > MANY_TILES
	const names = items.length === 0 ? [kind === "uma" ? "Umamusume banner" : "Support banner"] : items.map((item) => item.name)
	const hasChips = recommended || freePulls > 0
	return (
		<div
			{...adminTarget}
			className="tl-mini-side"
			data-kind={kind}
			data-alone={alone || undefined}
			data-many={many || undefined}
			data-several={(!many && items.length > MANY_TILES_ON_A_PHONE) || undefined}
			// Which of the two small parts there are: the stylesheet closes up the rest.
			data-chips={hasChips || undefined}
			data-stage={status !== "expired" || undefined}
		>
			{items.length > 0 && (
				<div className="tl-mini-tiles">
					{items.map((item) => <MiniTile key={item.id} kind={kind} item={item} href={hrefOf(item)} />)}
				</div>
			)}
			<div className={`tl-mini-names font-semibold text-gray-100 ${many ? "text-xs leading-snug" : "text-sm leading-tight"}`}>
				{/* One or two read best a line each; more run on. */}
				{names.length > 2 ? names.join(", ") : names.map((name) => <span key={name} className="block">{name}</span>)}
			</div>
			{hasChips && (
				<div className="tl-mini-chips">
					{recommended && (
						<span className="recommended-chip inline-flex" title="Recommended">
							<Star aria-hidden="true" fill="currentColor" className="h-3 w-3 shrink-0" />
							<span className="sr-only">Recommended</span>
						</span>
					)}
					{freePulls > 0 && (
						<span className="free-pulls-chip inline-flex" title={`${freePulls} free pulls on this banner`}>
							<Gift aria-hidden="true" className="h-3 w-3 shrink-0 text-brand" />
							{freePulls} free
						</span>
					)}
				</div>
			)}
			{/* An ended banner has no button: its countdown already says so. */}
			{status !== "expired" && (
				<button
					type="button"
					onClick={onStage}
					disabled={status !== "available"}
					data-status={status}
					aria-label={`${getBannerStatusShortLabel(status)}: ${names.join(", ")}`}
					className={`tl-stage tl-mini-stage rounded-md border text-xs font-semibold whitespace-nowrap transition ${getBannerStatusClasses(status)} ${
						status === "available" ? "cursor-pointer" : "cursor-not-allowed"
					}`}
				>
					{getBannerStatusShortLabel(status)}
				</button>
			)}
		</div>
	)
}
