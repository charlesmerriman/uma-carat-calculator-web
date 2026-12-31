import { CalendarClock, CalendarDays, Gift, Star } from "lucide-react"
import { useAdminTarget } from "../../hooks/useAdminTarget"
import { useTimelineCardData } from "../../hooks/useTimelineCardData"
import { timelineNamedRateUps, timelineSupportTiles } from "../../utils/bannerHelpers"
import { nicknamesOf } from "../../utils/characterNicknames"
import type { DatedRelease } from "../../utils/dailyLegendRaces"
import { formatDate } from "../../utils/dateFormat"
import { cardHref, umaHref, umaPageId } from "../../utils/encyclopediaRoutes"
import { rarityLabel } from "../../utils/storyEvents"
import { nameMatches } from "../../utils/searchText"
import type { BannerSupport, BannerUma, LegendRaceEvent, StoryEvent } from "../../types"
import { AnniversaryEventTag, StepUpTag } from "./AnniversaryEventStrip"
import { CategoryTag } from "./CategoryChip"
import {
	CompactArt,
	CompactCard,
	CompactLine,
	CompactWhen,
	LegendRaceEventMini,
	MiniName,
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
import { buildWindowSections, featuredTitle, sectionUmaNames, staggerNotes } from "./timelineShared"
import type { BannerWindowGroup, BannerWindowSection, TimelineFocusProps } from "./timelineShared"

/** Past this many, a side's tiles stand in a run with their names under it, not each beside its own. */
const MANY_TILES = 4

/**
 * A banner window as one compact row: a line per section (BannerWindowCard's
 * own `buildWindowSections`, so the two views always hold the same banners),
 * and one shelf under them for the events. What the window belongs to (its
 * campaign, a Golden Week) is over the dates, so most rows need no shelf.
 *
 * A line gives its OWN dates: two banners in a window can close on different
 * days, and with the dates on each line nothing has to say so in words.
 */
export function CompactBannerCard({
	group,
	today,
	marks,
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
	/** Which of its banners are staged or in the plan (stageMarks, bannerCardStatus.ts). */
	marks: string
	onAddBanner: (banner: BannerUma | BannerSupport, type: "Uma" | "Support", button: HTMLElement) => void
	legendRaces: DatedRelease[]
	storyEvents: StoryEvent[]
	legendRaceEvents: LegendRaceEvent[]
	/** What the search box holds: a match the row would hide is named on it. */
	searchQuery: string
	onOpen: () => void
} & TimelineFocusProps) {
	const characterNicknames = useTimelineCardData()?.characterNicknames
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
		stepUps.length > 0 && <StepUpTag key="step-ups" stepUps={stepUps} />,
		...legendRaces.map((release) => (
			<LegendRaceNote key={`batch-${release.id}`} size="xs" release={release} windowStartDate={group.start_date} now={today} />
		)),
		...notes.map(({ text }) => (
			<span key={text} role="note" className="tl-mini-event">
				<CalendarClock aria-hidden="true" className="h-3.5 w-3.5 shrink-0 text-staging" />
				{text}
			</span>
		)),
		...found.map((card) => (
			<span key={`sr-${card.id}`} className="tag">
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
					campaign={index === 0 ? group.anniversary_event : null}
					marks={marks}
					onAddBanner={onAddBanner}
					onOpen={index === 0 ? onOpen : undefined}
				/>
			))}
		</CompactCard>
	)
}

function sectionNames(section: BannerWindowSection): { umas: string[]; supports: string[] } {
	return {
		umas: sectionUmaNames(section),
		supports: section.supportWindow.banner_supports.flatMap((banner) => timelineSupportTiles(banner).map((card) => card.name)),
	}
}

function SectionLine({ section, group, today, title, campaign, marks, onAddBanner, onOpen }: {
	section: BannerWindowSection
	group: BannerWindowGroup
	today: Date
	title: string
	/** The window's campaign, on its first line only. */
	campaign: BannerWindowGroup["anniversary_event"]
	marks: string
	onAddBanner: (banner: BannerUma | BannerSupport, type: "Uma" | "Support", button: HTMLElement) => void
	onOpen?: () => void
}) {
	const { primary, umaWindow, supportWindow, twinWindow, isStaggered } = section
	const adminTarget = useAdminTarget("bannertimeline", primary.id)
	// One, or both of a rerun pair (buildWindowSections).
	const umaRows = [umaWindow, twinWindow].flatMap((window) =>
		window?.banner_umas[0] ? [{ banner: window.banner_umas[0], window }] : []
	)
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
			when={
				<CompactWhen
					tags={(campaign || primary.banner_category !== "standard") && (
						<>
							{campaign && <AnniversaryEventTag event={campaign} />}
							<CategoryTag category={primary.banner_category} />
						</>
					)}
					start={dates.start_date}
					end={dates.end_date}
					isPredicted={dates.is_predicted}
					today={today}
					jpRows={[umaWindow, supportWindow]}
				/>
			}
		>
			{umaRows.map(({ banner, window }) => (
				<CompactSide
					key={banner.id}
					kind="uma"
					bannerId={banner.id}
					alone={!supportBanner && umaRows.length === 1}
					items={banner.umas}
					hrefOf={(uma) => {
						const page = umaPageId(uma)
						return page === null ? null : umaHref(page)
					}}
					freePulls={banner.free_pulls}
					recommended={banner.is_recommended === true}
					status={windowSideStatus("Uma", banner, window.end_date, today, marks)}
					onStage={(button) => onAddBanner(banner, "Uma", button)}
				/>
			))}
			{supportBanner && (
				<CompactSide
					kind="card"
					bannerId={supportBanner.id}
					alone={umaRows.length === 0}
					items={timelineSupportTiles(supportBanner)}
					hrefOf={(card) => (card.game_id ? cardHref(card.game_id) : null)}
					freePulls={supportBanner.free_pulls}
					recommended={supportBanner.is_recommended === true}
					status={windowSideStatus("Support", supportBanner, supportWindow.end_date, today, marks)}
					onStage={(button) => onAddBanner(supportBanner, "Support", button)}
				/>
			)}
		</CompactLine>
	)
}

/**
 * One banner of a line: its umas or its cards, each beside its own name, and
 * at the end what is free over the Stage button.
 */
function CompactSide<T extends MiniArt>({ kind, bannerId, alone, items, hrefOf, freePulls, recommended, status, onStage }: {
	kind: "uma" | "card"
	bannerId: number
	/** The section's only banner. Umas then take both columns; cards keep their own unless there are many. */
	alone: boolean
	items: T[]
	hrefOf: (item: T) => string | null
	freePulls: number
	recommended: boolean
	status: BannerCardStatus
	/** `button` is the one that was pressed. */
	onStage: (button: HTMLElement) => void
}) {
	const adminTarget = useAdminTarget(kind === "uma" ? "banneruma" : "bannersupport", bannerId)
	const many = items.length > MANY_TILES
	const names = items.length === 0 ? [kind === "uma" ? "Umamusume Banner" : "Support Banner"] : items.map((item) => item.name)
	const tile = (item: T) => <MiniTile key={item.id} kind={kind} item={item} href={hrefOf(item)} />
	return (
		<div
			{...adminTarget}
			className="tl-mini-side"
			data-kind={kind}
			data-count={names.length}
			data-many={many || undefined}
			data-wide={(alone && (kind === "uma" || many)) || undefined}
			data-recommended={recommended || undefined}
		>
			{many ? (
				<>
					<div className="tl-mini-tiles">{items.map(tile)}</div>
					<p className="tl-mini-names text-xs leading-snug text-gray-300">{names.join(", ")}</p>
				</>
			) : (
				<div className="tl-mini-pairs">
					{items.length === 0
						? <MiniName name={names[0]} />
						: items.map((item) => (
							<div key={item.id} className="tl-mini-pair">
								{tile(item)}
								<MiniName name={item.name} />
							</div>
						))}
				</div>
			)}
			{(recommended || freePulls > 0 || status !== "expired") && (
				<div className="tl-mini-act">
					{/* One chip, not two: the gold and the star are on the free pulls. */}
					{recommended ? (
						<span
							className="recommended-chip inline-flex"
							title={freePulls > 0 ? `Recommended, ${freePulls} free pulls on this banner` : "Recommended"}
						>
							<Star aria-hidden="true" fill="currentColor" className="h-3 w-3 shrink-0" />
							<span className="sr-only">Recommended</span>
							{freePulls > 0 && <span>{freePulls} free</span>}
						</span>
					) : freePulls > 0 && (
						<span className="free-pulls-chip inline-flex" title={`${freePulls} free pulls on this banner`}>
							<Gift aria-hidden="true" className="h-3 w-3 shrink-0 text-brand" />
							{freePulls} free
						</span>
					)}
					{/* An ended banner has no button: its dates already say so. */}
					{status !== "expired" && (
						<button
							type="button"
							onClick={(event) => onStage(event.currentTarget)}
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
			)}
		</div>
	)
}
