/**
 * The Rankings page's Pull plans tab (`?view=pull-plans`): the banners
 * players plan to pull on, how many plan each and how much (planners,
 * total, average, typical = the median), and when the pulls fall due.
 * The admin analytics' Popular banners tables, shown to supporters
 * (notes/rankings-page-plan.md).
 *
 * THE REDESIGN (notes/rankings-redesign-plan.md step 2, mocks 07, 08, 20;
 * the 2026-11-25 polish, notes/rankings-polish-plan.md, canvas shots 14, 15):
 * the hero (the banner ahead most planners plan, its umas' faces on the first
 * one's colours), the month strip ("When the pulls fall due", six divs in place
 * of the Recharts chart and its table), the type and sort lenses (both
 * remembered on the device with the pinned window's choices), and one list
 * of PullPlanRow, each with its banner's faces (the umas or cards on it,
 * from the calculator's banners; a step-up has none), opening to its pull
 * spread and "also planning".
 *
 * OPEN TO EVERYONE since 2026-12-02 (guide editors only before, the Raptive
 * gate). A supporter gets every banner and filters here; a free reader's
 * filters ride in the query string and the server sends the first twenty
 * (kit/limited.ts).
 *
 * Which rows show and their order is utils/pullPlanRankings.ts (the server's
 * copy, rankings_public.pull_plan_rows, runs the same fixture).
 *
 * SHARES, NOT COUNTS (owner, 2026-10-28): no figure says how many people
 * plan or how many pulls they plan in all, since either would let a reader
 * estimate the site's players, and the server sends none
 * (types/pullPlanRankings.ts). Medians and averages are per planner, so
 * they stay.
 */

import { useContext, useMemo, useState, type ReactNode } from "react"
import { OguriLoading } from "../OguriLoading"
import { useOguriLeaves } from "../../hooks/useOguriLeaves"
import { useRankingsPayload } from "../../hooks/useRankingsPayload"
import { AuthContext } from "../../services/AuthContext"
import { isLimited } from "../../types/rankingsTabs"
import { usePvpCatalogue } from "../../hooks/usePvpCatalogue"
import { useOshiIds } from "../../hooks/useOshiIds"
import { useCalculatorData } from "../../services/CalculatorContext"
import { chooseRankings, useRankingsChoices } from "../../services/rankingsPinStore"
import type { SupportCard, Uma } from "../../types/banner"
import type { PlannedBannerType, PullPlanRankingsPayload } from "../../types/pullPlanRankings"
import { cardFrameArt } from "../../utils/cardFrame"
import { formatShare } from "../../utils/guideRankings"
import { pullPlanQuery, pullPlanRows, stripColumns, type PullPlanSort, type StripColumn } from "../../utils/pullPlanRankings"
import { movement } from "../../utils/rankingsMovement"
import { FramedCard } from "../FramedCard"
import { FramedUma } from "../FramedUma"
import { useReportUpdated } from "./rankingsUpdated"
import { Lens } from "./kit/Lens"
import { Panel } from "./kit/Panel"
import { RankedList } from "./kit/RankedList"
import { RankingsLimited } from "./kit/limited"
import { RankHero } from "./kit/RankHero"
import { PullPlanRow } from "./PullPlanRow"

type TypeChoice = PlannedBannerType | "all"
const TYPES: Array<{ id: TypeChoice; label: string }> = [
	{ id: "all", label: "All" },
	{ id: "uma", label: "Uma" },
	{ id: "support", label: "Support" },
	{ id: "step_up", label: "Paid" },
]
const SORTS: Array<{ id: PullPlanSort; label: string }> = [
	{ id: "date", label: "By date" },
	{ id: "planners", label: "By planners" },
]

/** How many of a banner's umas or cards are drawn (facesOf). */
const FACES = 2

const PANEL_NOTE = "rk-panel p-4 text-sm text-gray-300"

/** What is on a banner: its umas, or its cards. A step-up has neither. */
interface BannerFaces {
	umas: Uma[]
	cards: SupportCard[]
}

const PATH = "/rankings/pull-plans"

export function PullPlans() {
	const choices = useRankingsChoices()["pull-plans"]
	// A remembered value from an older build falls back to the default.
	const type: TypeChoice = TYPES.some((option) => option.id === choices?.type) ? (choices?.type as TypeChoice) : "all"
	const sort: PullPlanSort = choices?.sort === "planners" ? "planners" : "date"
	const [showEnded, setShowEnded] = useState(false)
	const filters = { type: type === "all" ? null : type, sort, showEnded }
	// A supporter's rows are filtered here; a free reader's by the server, which
	// sends the first twenty under these filters (kit/limited.ts).
	const earlyAccess = Boolean(useContext(AuthContext)?.account?.early_access)
	const state = useRankingsPayload<PullPlanRankingsPayload>(earlyAccess ? PATH : `${PATH}?${pullPlanQuery(filters)}`, { keeps: true })
	const oguri = useOguriLeaves("rankings/plans", state.status === "ready")
	if (state.status === "refused") return <p className={PANEL_NOTE}>Pull Plans aren't open yet.</p>
	if (state.status === "error") return <p className={PANEL_NOTE}>The rankings didn't load. Reload the page to try again.</p>
	if (state.status === "loading") {
		return (
			<OguriLoading in="page" ref={oguri}>Counting the plans...</OguriLoading>
		)
	}
	return (
		<RankingsLimited value={isLimited(state.payload)}>
			<PullPlansBody payload={state.payload} path={state.path} type={type} sort={sort} showEnded={showEnded} onShowEnded={setShowEnded} />
		</RankingsLimited>
	)
}

function PullPlansBody({ payload, path, type, sort, showEnded, onShowEnded }: {
	payload: PullPlanRankingsPayload
	/** What the payload answers. A free reader's is the last one's until the next is here. */
	path: string
	type: TypeChoice
	sort: PullPlanSort
	showEnded: boolean
	onShowEnded: (next: boolean) => void
}) {
	useReportUpdated(payload.generated_at)
	// One clock reading per mount: which month is "now" on the strip.
	const [now] = useState(() => new Date())
	// A free reader's answer is already filtered, ordered and cut, with the band's
	// figures from every banner beside it (types/pullPlanRankings.ts `band`).
	const limited = isLimited(payload)

	const rows = useMemo(
		() => (limited ? payload.banners : pullPlanRows(payload.banners, { type: type === "all" ? null : type, sort, showEnded })),
		[payload, limited, type, sort, showEnded]
	)
	const ahead = payload.banners.filter((row) => row.status !== "ended")
	// Movement is by planners (the order the server snapshots), so it shows in that order only.
	const drawnSort = limited ? new URLSearchParams(path.split("?")[1]).get("sort") : sort
	const moves = useMemo(() => {
		if (drawnSort !== "planners") return new Map<string, number | "new">()
		const ids = rows.map((row) => `${row.type}-${row.id}`)
		// A limited answer's previous is already filtered, and holds nulls: filtering again would shift its indexes.
		if (limited) return movement(ids, payload.previous?.banners)
		const shown = (key: string | null) => rows.some((row) => `${row.type}-${row.id}` === key)
		return movement(ids, payload.previous?.banners.filter(shown))
	}, [drawnSort, rows, payload, limited])
	const columns = useMemo(() => stripColumns(payload.demand, now), [payload, now])
	// A month, never a quarter or Later: three months summed would outweigh any one.
	const busiest = columns
		.filter((column) => column.kind === "month")
		.reduce<StripColumn | null>((best, month) => (best && best.share >= month.share ? best : month), null)
	// The banner ahead the most players plan, as a share of everyone with a plan.
	const mostPlanned = limited
		? (payload.band?.most_planned ?? null)
		: ahead.reduce<(typeof ahead)[number] | null>((best, row) => (best && best.share >= row.share ? best : row), null)
	// A banner's Timeline card is its BannerTimeline, which the calculator's banners carry.
	const { umaBannerData, supportBannerData, stepUpBannerData } = useCalculatorData()
	const timelines = useMemo(() => {
		const map = new Map<string, number>()
		for (const banner of umaBannerData) map.set(`uma-${banner.id}`, banner.banner_timeline.id)
		for (const banner of supportBannerData) map.set(`support-${banner.id}`, banner.banner_timeline.id)
		for (const banner of stepUpBannerData) map.set(`step_up-${banner.id}`, banner.banner_timeline.id)
		return map
	}, [umaBannerData, supportBannerData, stepUpBannerData])
	const timelineOf = (type: PlannedBannerType, id: number) => timelines.get(`${type}-${id}`) ?? null
	// Who is on each banner, from the banners the page already holds (the payload's ids are banner ids).
	const onBanner = useMemo(() => {
		const map = new Map<string, BannerFaces>()
		for (const banner of umaBannerData) map.set(`uma-${banner.id}`, { umas: banner.umas, cards: [] })
		for (const banner of supportBannerData) map.set(`support-${banner.id}`, { umas: [], cards: banner.support_cards })
		return map
	}, [umaBannerData, supportBannerData])
	const oshiIds = useOshiIds()
	/**
	 * A banner's faces in the site's frames, at a row's size or the hero's. Null for a step-up.
	 * The first two only, as the planner draws a banner: the row's column and the hero's art are
	 * made for two, a "10 Select 2" has ten, and the rest ran over the banner's name.
	 */
	const facesOf = (type: PlannedBannerType, id: number, size: "row" | "hero"): ReactNode => {
		const on = onBanner.get(`${type}-${id}`)
		if (!on || (on.umas.length === 0 && on.cards.length === 0)) return null
		const umaClass = size === "hero" ? "enc-hero__art" : "w-12"
		const cardClass = size === "hero" ? "enc-hero__art enc-hero__art--card" : "w-[2.4rem]"
		return (
			<>
				{on.umas.slice(0, FACES).map((uma) => (
					<FramedUma key={`u-${uma.id}`} src={uma.portrait ?? uma.image} layers={uma.portrait_layers} small={uma.portrait_layers_small} oshi={oshiIds.has(uma.id)} className={umaClass} />
				))}
				{on.cards.slice(0, FACES).map((card) => (
					<FramedCard key={`c-${card.id}`} card={cardFrameArt(card)} className={cardClass} />
				))}
			</>
		)
	}
	// The hero's colours are its first uma's: the catalogue knows her character (it loads
	// for the other tabs anyway). Until it lands, or for a card banner, the page's accent.
	const catalogue = usePvpCatalogue()
	const heroFaces = mostPlanned ? facesOf(mostPlanned.type, mostPlanned.id, "hero") : null
	const heroOn = mostPlanned ? onBanner.get(`${mostPlanned.type}-${mostPlanned.id}`) : undefined
	// One face is drawn at a portrait's or a card's size; two or more side by side, smaller.
	const faceCount = (heroOn?.umas.length ?? 0) + (heroOn?.cards.length ?? 0)
	const heroShape = faceCount > 1 ? "pair" : heroOn?.cards.length ? "card" : "uma"
	const firstUma = heroOn?.umas[0]
	const characterId = firstUma && catalogue.status === "ready" ? catalogue.umasById.get(firstUma.id)?.character_id : undefined
	const heroColours = characterId != null && catalogue.status === "ready" ? catalogue.catalogue.character_colours?.[String(characterId)] : undefined

	return (
		<div className="flex flex-col gap-[1.125rem]">
			<RankHero
				title="What Players Plan to Pull On"
				top={
					mostPlanned
						? {
								place: "#1 most planned",
								name: mostPlanned.name,
								line: (
									<>
										<b>{formatShare(mostPlanned.share)}</b> of planners have it in their plan
									</>
								),
								art: heroFaces && <span className="rk-faces">{heroFaces}</span>,
								shape: heroShape,
								colours: heroColours,
							}
						: null
				}
				figures={[
					{ label: "Banners ahead", value: (limited ? (payload.band?.ahead ?? 0) : ahead.length).toLocaleString() },
					...(busiest && busiest.share > 0 ? [{ label: "Busiest month", value: formatShare(busiest.share), suffix: busiest.label }] : []),
				]}
			/>

			{payload.demand.length > 0 && (
				<Panel title="When the Pulls Fall Due" hint={'Share of planned pulls by the month a banner ends. Undated banners sit in "Later".'}>
					<MonthStrip columns={columns} />
				</Panel>
			)}

			<div className="flex flex-wrap items-center gap-2.5">
				<Lens label="Banner type" options={TYPES} value={type} onChange={(next) => chooseRankings("pull-plans", { type: next })} />
				<Lens label="Order" options={SORTS} value={sort} onChange={(next) => chooseRankings("pull-plans", { sort: next })} />
				<span className="text-[13px] text-gray-400">
					{showEnded ? "Ended banners shown" : "Ended banners hidden"} ·{" "}
					<button type="button" aria-pressed={showEnded} onClick={() => onShowEnded(!showEnded)} className="text-brand transition hover:text-brand/75">
						{showEnded ? "hide" : "show"}
					</button>
				</span>
			</div>

			<RankedList
				label="Banners players plan"
				asked={rows}
				items={rows}
				start={20}
				itemKey={(row) => `${row.type}-${row.id}`}
				render={(row) => (
					<PullPlanRow
						row={row}
						faces={facesOf(row.type, row.id, "row")}
						timelineOf={timelineOf}
						movement={moves.get(`${row.type}-${row.id}`)}
					/>
				)}
				empty="Nobody plans a banner like that yet."
				footnote={
					<span className="text-gray-400">
						Planners is the share of everyone with a plan. Step-Ups count steps and Paid Scouts count scouts, not pulls.
					</span>
				}
			/>
		</div>
	)
}

/**
 * Eleven columns: this month and the next five, four quarters, then "Later"
 * (stripColumns), each a bar of its share of the pulls planned (tallest = the
 * biggest column). The running month is drawn in the running colour and says
 * "now". Solid bars on the inset surface (the 2026-11-25 polish; a quarter is
 * no longer a lighter shade: nothing is dimmed, and its label says it holds
 * three months). Divs, no chart library. On a phone the strip scrolls
 * sideways rather than squeezing eleven labels into ~30px each.
 */
function MonthStrip({ columns }: { columns: StripColumn[] }) {
	const top = Math.max(0, ...columns.map((column) => column.share))
	return (
		<div className="overflow-x-auto rounded-[0.875rem] bg-(--enc-inset) px-2.5 pb-3 pt-3.5 [scrollbar-width:thin]">
			<ol
				className="grid items-end gap-2 px-1 @min-[40rem]:gap-3"
				style={{ gridTemplateColumns: `repeat(${columns.length}, minmax(3.25rem, 1fr))` }}
				aria-label="Share of planned pulls by month"
			>
				{columns.map((column) => (
					<li key={column.key} className="flex min-w-0 flex-col items-center gap-1">
						<span className="flex h-20 w-full max-w-[3.5rem] items-end" aria-hidden="true">
							<span
								className={`block w-full rounded-t-md ${column.current ? "bg-status-running" : "bg-brand"}`}
								style={{ height: `${top > 0 ? Math.max(2, (column.share / top) * 100) : 2}%` }}
							/>
						</span>
						<b className="font-display text-base font-bold tabular-nums text-gray-100">{formatShare(column.share)}</b>
						<span className="text-center text-xs leading-tight tabular-nums text-gray-400">
							{column.label}
							{/* Its own line: a column is too narrow for both, and left the dot hanging. */}
							{column.current && <span className="block">now</span>}
						</span>
					</li>
				))}
			</ol>
		</div>
	)
}
