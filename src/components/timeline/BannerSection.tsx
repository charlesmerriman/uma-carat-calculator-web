import { useAdminTarget } from "../../hooks/useAdminTarget"
import { Sparkles, Star, Ticket } from "lucide-react"
import { timelineSupportTiles } from "../../utils/bannerHelpers"
import { formatDate } from "../../utils/dateFormat"
import { cardHref, umaHref, umaPageId } from "../../utils/encyclopediaRoutes"
import type { BannerSupport, BannerTimelineForViewing, BannerUma } from "../../types"
import { BannerArtPlaceholder } from "./BannerArtPlaceholder"
import { FeaturePanel } from "./FeaturePanel"
import type { FeaturedCard } from "./FeaturedTile"
import { JpDates } from "./JpDates"
import { CategoryChip } from "./CategoryChip"
import { windowSideStatus } from "./bannerCardStatus"
import { sectionLayout } from "./sectionLayout"
import type { BannerWindowSection } from "./timelineShared"

/** A Featured tile's page: an uma's only when the Encyclopedia has one ("(All)" has none). */
const umaTileHref = (item: FeaturedCard): string | null => {
	const id = umaPageId(item)
	return id === null ? null : umaHref(id)
}
const cardTileHref = (item: FeaturedCard): string | null => (item.game_id ? cardHref(item.game_id) : null)

/**
 * One banner inside a Timeline card: an optional chip line, then the art and
 * the two feature panels in whichever shape `sectionLayout()` picks.
 */

/**
 * WHERE THE LAYOUT IS: `src/timeline.css`, section 4.
 *
 * This file says WHICH shape a part has, as an attribute; the stylesheet says
 * what that shape is, and holds every width, track and cap in one place:
 *
 *   the section's row   `tl-row` + data-shape="three" | "support-led" | "twins" | "pair"
 *   its art             `tl-art` + data-place="row" | "alone"
 *   a lone panel        `tl-pair-cell` + data-side, or `tl-lone-panel`
 *   a panel             `tl-panel` + data-kind, data-layout="column" | "band"
 *   its tiles           `tl-grid` / `tl-grid-cell`, or `tl-band` / `tl-band-row`
 *                       / `tl-band-cell`; the tile caps hang off the panel
 *
 * They are plain class names because Tailwind only generates a class it finds
 * spelled out in full: a width built from a shared constant silently produced
 * no CSS, and the grid fell back to one stacked column.
 */

type BannerSectionProps = {
	section: BannerWindowSection
	/** Every banner on the card: when their JP dates differ, each section says its own (JpDates). */
	cardBanners: BannerTimelineForViewing[]
	/** True when this card carries more than one banner. */
	isGrouped: boolean
	/** The card header's window, so a section can flag its own if it differs. */
	groupStartDate: string
	groupEndDate: string
	today: Date
	/** Which of the card's banners are staged or in the plan (stageMarks, bannerCardStatus.ts). */
	marks: string
	onAddBanner: (banner: BannerUma | BannerSupport, type: "Uma" | "Support", button: HTMLElement) => void
}

export function BannerSection({
	section,
	cardBanners,
	isGrouped,
	groupStartDate,
	groupEndDate,
	today,
	marks,
	onAddBanner,
}: BannerSectionProps) {
	// Each panel reads from its OWN row. They are the same row on every section
	// but a fused one — the two halves of a staggered release, see
	// buildWindowSections — where the dates below genuinely differ per panel.
	const { primary: banner, umaWindow, supportWindow, twinWindow } = section
	const umaBanner = umaWindow.banner_umas[0]
	const supportBanner = supportWindow.banner_supports[0]
	const twinBanner = twinWindow?.banner_umas[0]

	// Admin view: the window is the section; each banner is its panel.
	const windowTarget = useAdminTarget("bannertimeline", banner.id)
	const umaTarget = useAdminTarget("banneruma", umaBanner?.id)
	const twinTarget = useAdminTarget("banneruma", twinBanner?.id)
	const supportTarget = useAdminTarget("bannersupport", supportBanner?.id)

	const supportStatus = windowSideStatus("Support", supportBanner, supportWindow.end_date, today, marks)

	// A grouped section states its own end date only when it actually differs
	// from the header's — otherwise it would just repeat the header. Real case:
	// the 2025 Golden Week revival runs nine days longer than the standard
	// banner sharing its start.
	//
	// A staggered group adds the other way to differ: a banner that opens later
	// than the card does. Then the line gives the whole range, because "ends"
	// alone would still imply it is open from the header's first day.
	const opensLater = isGrouped && banner.start_date !== groupStartDate
	// A staggered section stays quiet here: one line could only describe one of
	// its two halves, so the card header carries both (see staggerNotes).
	const hasOwnWindow =
		isGrouped &&
		!section.isStaggered &&
		(opensLater || banner.end_date !== groupEndDate)

	// Which shape the section takes, and where each panel goes: one pure
	// function (sectionLayout.ts), decided by the card counts.
	// The SSRs, plus any SR drawn as a picture (its `display`, resolved by the
	// API). The other SRs and Rs are listed under the card instead
	// (RateUpRow), so they never change the panel or the layout.
	const supportTiles = supportBanner ? timelineSupportTiles(supportBanner) : []
	const layout = sectionLayout({
		category: banner.banner_category,
		hasUmaBanner: !!umaBanner,
		umaCount: umaBanner?.umas.length ?? 0,
		hasSupportBanner: !!supportBanner,
		supportCount: supportTiles.length,
		hasImage: !!section.image,
		hasTwin: !!twinBanner,
	})
	const umaInColumn = layout.uma === "column"
	const supportInColumn = layout.support === "column"
	const hasColumnPanel = umaInColumn || supportInColumn

	const umaPanelFor = (uma: BannerUma | undefined, window: BannerTimelineForViewing, adminTarget: typeof umaTarget) => (
		<FeaturePanel
			icon={Sparkles}
			kind="uma"
			title="Featured Umamusume"
			items={uma?.umas ?? []}
			pageHref={umaTileHref}
			hasBanner={!!uma}
			framed
			emptyText="No Umamusume Banner"
			tileAspectClass="aspect-square"
			layout={layout.uma === "band" ? "band" : "column"}
			status={windowSideStatus("Uma", uma, window.end_date, today, marks)}
			actionIcon={Star}
			onAdd={(button) => uma && onAddBanner(uma, "Uma", button)}
			// Per banner: the uma and support sides of a window are flagged
			// independently. `=== true` so a payload from before the field existed
			// reads as not recommended.
			recommended={uma?.is_recommended === true}
			freePulls={uma?.free_pulls ?? 0}
			adminTarget={adminTarget}
		/>
	)
	const umaPanel = umaPanelFor(umaBanner, umaWindow, umaTarget)

	const supportPanel = (
		<FeaturePanel
			icon={Ticket}
			kind="support"
			title="Featured Support Cards"
			items={supportTiles}
			pageHref={cardTileHref}
			hasBanner={!!supportBanner}
			emptyText="No Support Banner"
			tileAspectClass="aspect-[3/4]"
			layout={layout.support === "band" ? "band" : "column"}
			status={supportStatus}
			actionIcon={Ticket}
			onAdd={(button) => supportBanner && onAddBanner(supportBanner, "Support", button)}
			recommended={supportBanner?.is_recommended === true}
			freePulls={supportBanner?.free_pulls ?? 0}
			adminTarget={supportTarget}
		/>
	)

	// On the section's own line when it has one, else the first thing in it.
	const jpDates = <JpDates place="section" rows={[umaWindow, supportWindow]} card={cardBanners} />

	const header = (banner.banner_category !== "standard" || hasOwnWindow) && (
		<div className="flex flex-wrap items-center gap-x-3 gap-y-1.5">
			<CategoryChip category={banner.banner_category} />
			{hasOwnWindow && (
				<span className="text-sm font-medium text-gray-400">
					{opensLater
						? `This banner runs ${formatDate(banner.start_date)} through ${formatDate(banner.end_date)}`
						: `This banner ends ${formatDate(banner.end_date)}`}
				</span>
			)}
			{jpDates}
		</div>
	)

	return (
		<div {...windowTarget} className={`flex flex-col ${layout.hasBand ? "gap-3" : "gap-2"}`}>
			{header || jpDates}

			{hasColumnPanel &&
				(layout.showArt ? (
					// art | panels. What each shape is, and what it does below xl:
					// `.tl-row` in timeline.css.
					<div className="tl-row" data-shape={layout.shape}>
						<div className="tl-row-art">
							{section.image ? (
								<img
									src={section.image}
									alt={banner.name}
									loading="lazy"
									decoding="async"
									className="tl-art"
									data-place="row"
								/>
							) : (
								<BannerArtPlaceholder />
							)}
						</div>

						{/* One panel left: it gets a half to itself and sits centred in
						    it, mirroring the art. Two panels means nothing banded, so
						    the ordinary three-column templates apply and each panel is
						    the grid item directly. */}
						{layout.shape === "pair" ? (
							<div className="tl-pair-cell" data-side={umaInColumn ? "left" : "right"}>
								{umaInColumn ? umaPanel : supportPanel}
							</div>
						) : (
							<>
								{umaInColumn && umaPanel}
								{twinWindow && umaPanelFor(twinBanner, twinWindow, twinTarget)}
								{supportInColumn && supportPanel}
							</>
						)}
					</div>
				) : (
					// No art and nothing to sit beside: the panel keeps its column
					// width rather than stretching across a row it is the only
					// occupant of. Wide enough for two tiles, which is the most a
					// column ever holds.
					<div className="tl-lone-panel" data-shape="panel-only">
						{umaInColumn && umaPanel}
						{supportInColumn && supportPanel}
					</div>
				))}

			{/* No column panel to sit beside, but art to show anyway: it sits above
			    the bands instead, centered because there is no column edge left to
			    align to. Reached by any row whose only banner is banded — a
			    support-only race-prep batch with art is the live case. */}
			{layout.shape === "art-only" && section.image && (
				<img
					src={section.image}
					alt={banner.name}
					loading="lazy"
					decoding="async"
					className="tl-art"
					data-place="alone"
				/>
			)}

			{/* Bands stack below the art row, umas first — the primary axis of a
			    banner, and the order the panels sit in when both are columns. */}
			{layout.uma === "band" && umaPanel}
			{layout.support === "band" && supportPanel}
		</div>
	)
}
