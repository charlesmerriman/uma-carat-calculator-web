/**
 * What the pinned Rankings window shows, one source per section
 * (notes/rankings-redesign-plan.md step 3, mocks 12 to 15): each fetches its
 * section's payload, ranks ONE list the way the full page does, and hands it
 * to the window as rows, a context line and the one or two settings that
 * change it. The window never shows the full filters: Guides counts under
 * the page's opening filters (openingFilters: the next five events, no
 * Beginner decks, no past scenarios), and the settings are the ones the page
 * remembers (rankingsPinStore choices: the Guides lens, the PvP event and
 * list, the Pull plans type and sort), so the page opens on what the window
 * showed.
 *
 * A source renders its children with the list (a render prop) so the dock
 * keeps it mounted while the window is retracted: the edge tab counts what
 * moved in the top ten, which needs the list either way.
 */

import { useCallback, useContext, useMemo, useState, type ReactNode } from "react"
import type { RaceEvent } from "../../types"
import type { PvpStyle } from "../../types/pvpGuide"
import { isLimitedGuides, type GuideRankingsPayload, type LimitedGuideRankings } from "../../types/guideRankings"
import type { PullPlanRankingsPayload } from "../../types/pullPlanRankings"
import { isLimited, type PlayersRankingsPayload, type PvpRankingsPayload, type TeamTrialsRankingsPayload } from "../../types/rankingsTabs"
import { AuthContext } from "../../services/AuthContext"
import { useCalculatorData } from "../../services/CalculatorContext"
import { chooseRankings, GUIDE_LENSES, useRankingsChoices, type GuideLens, type RankingsSection } from "../../services/rankingsPinStore"
import { useRankingsPayload, type RankingsState } from "../../hooks/useRankingsPayload"
import { usePvpCatalogue } from "../../hooks/usePvpCatalogue"
import { nicknamesOf } from "../../utils/characterNicknames"
import { useOshiIds } from "../../hooks/useOshiIds"
import { useEncyclopediaHrefs } from "../../hooks/useEncyclopediaHrefs"
import { FramedUma } from "../FramedUma"
import {
	OPENING_WINDOW,
	allFilters,
	countedGuides,
	eventsWithGuide,
	formatShare,
	openingFilters,
	openingQuery,
	rankCards,
	rankUmas,
	umaScore,
	type EventWindow,
	type UmaRank,
} from "../../utils/guideRankings"
import { CARD_TYPE_LABELS } from "../../utils/cardTypes"
import { defaultPvpEvent, findEvent, raceEventsInOrder } from "../../utils/pvpGuide"
import { formatPvpEvent, parsePvpEvent, refForRaceEvent, sameEvent, shortEventName, splitEventName } from "../../utils/pvpEvent"
import { pullPlanQuery, pullPlanRows, type PullPlanSort } from "../../utils/pullPlanRankings"
import { eventsAround } from "../../utils/rankingsWindow"
import { movedInTop, movement } from "../../utils/rankingsMovement"
import { CardArt } from "./kit/CardArt"
import type { LensOption } from "./kit/Lens"
import type { MovementValue } from "./kit/Movement"
import { hoverCardProps } from "../../utils/hoverCards"

export interface WindowRow {
	id: string
	name: string
	art: ReactNode
	/** The uma's or card's nicknames, which the window's search also reads (never shown). */
	aliases?: readonly string[]
	/** Rank movement over the week (utils/rankingsMovement.ts). */
	movement?: MovementValue
	/** count / the list's leader. */
	fill: number
	count: string
	/** Under the count; a list of people's choices has none (its count is the share). */
	share?: string
	/** The uma or card's Encyclopedia page (useEncyclopediaHrefs); none on a banner row. */
	href?: string | null
	/** The art's hover card (utils/hoverCards.ts). */
	hover?: Record<string, string>
}

export interface WindowSetting {
	label: string
	options: LensOption<string>[]
	value: string
	onChange: (value: string) => void
}

export interface WindowList {
	status: "loading" | "refused" | "error" | "ready"
	/** After the section's name: "Overall · all 51 guides". */
	context: string
	/** The edge tab's name from desktop-nav up: "PvP · CM 21". */
	tabName: string
	/** The whole ranked list; the window shows ten. */
	rows: WindowRow[]
	/** The search box's placeholder; none and the window has no search. */
	search?: string
	settings: WindowSetting[]
	/** How many of the top ten moved this week; null with nothing to compare with yet. */
	moved?: number | null
	/**
	 * The server cut this list for a free reader (kit/limited.ts): `rows` is
	 * the top ten, so the window searches those and offers the supporter link.
	 */
	limited?: boolean
}

type Render = (list: WindowList) => ReactNode

const STYLES: PvpStyle[] = ["runaway", "front", "pace", "late", "end"]
const CARD_TYPE_IDS = ["speed", "stamina", "power", "guts", "wit", "friend", "group"]
const LENS_LABELS: Record<GuideLens, string> = { overall: "Overall", umas: "Umas", ...(CARD_TYPE_LABELS as Record<Exclude<GuideLens, "overall" | "umas">, string>) }

/** Rows with their fill against the first one. */
function withFill<T>(items: T[], count: (item: T) => number, row: (item: T, fill: number) => WindowRow): WindowRow[] {
	const leader = items.length > 0 ? count(items[0]) : 0
	return items.map((item) => row(item, leader > 0 ? count(item) / leader : 0))
}

/**
 * Each row's movement against `previous` (ids in the rows' own id form; a
 * limited answer's holds nulls for rows it didn't send), and the top ten's count.
 */
function withMovement(rows: WindowRow[], previous: (string | null)[] | null | undefined): { rows: WindowRow[]; moved: number | null } {
	if (!previous) return { rows, moved: null }
	const moves = movement(rows.map((row) => row.id), previous)
	return { rows: rows.map((row) => ({ ...row, movement: moves.get(row.id) })), moved: movedInTop(rows.map((row) => row.id), moves) }
}

/** A previous list's ids in the window's id form ("uma-12"), a limited answer's nulls kept in place. */
function prefixed(prefix: string, ids: (number | null)[] | undefined): (string | null)[] | undefined {
	return ids?.map((id) => (id === null ? null : `${prefix}-${id}`))
}

/** A payload's state as the window's, before its rows are ready. */
function pending(state: RankingsState<unknown>, base: Omit<WindowList, "status" | "rows">): WindowList | null {
	if (state.status === "ready") return null
	return { ...base, status: state.status, rows: [] }
}

export function WindowSource({ section, children }: { section: RankingsSection; children: Render }) {
	if (section === "guides") return <GuidesSource>{children}</GuidesSource>
	if (section === "pull-plans") return <PullPlansSource>{children}</PullPlansSource>
	if (section === "pvp") return <PvpSource>{children}</PvpSource>
	if (section === "team-trials") return <TeamTrialsSource>{children}</TeamTrialsSource>
	return <PlayersSource>{children}</PlayersSource>
}

function GuidesSource({ children }: { children: Render }) {
	const catalogue = usePvpCatalogue()
	const oshiIds = useOshiIds()
	const hrefs = useEncyclopediaHrefs()
	const { championsMeetingData, leagueOfHeroesData } = useCalculatorData()
	const events = useMemo(() => raceEventsInOrder(championsMeetingData, leagueOfHeroesData), [championsMeetingData, leagueOfHeroesData])
	const lens: GuideLens = useRankingsChoices().guides?.lens ?? "overall"
	// A free reader gets the server's count under the page's opening window and
	// tiers, and the lens, never the rows (GuideRankings.tsx, kit/limited.ts). No
	// scenarios: the window starts after every ended event, so a past scenario's
	// guides are out of it already, and the count is the page's.
	const earlyAccess = Boolean(useContext(AuthContext)?.account?.early_access)
	const [now] = useState(() => new Date())
	const freeQuery = useMemo(() => openingQuery(events, now, lens), [events, now, lens])
	const state = useRankingsPayload<GuideRankingsPayload | LimitedGuideRankings>(earlyAccess ? "/rankings/guides" : `/rankings/guides?${freeQuery}`)
	// The payload and the catalogue's maps keep their identity between renders, so the count reruns only when they change.
	const answer = state.status === "ready" ? state.payload : null
	const cardsById = catalogue.status === "ready" ? catalogue.cardsById : null
	const umasById = catalogue.status === "ready" ? catalogue.umasById : null
	const nicknames = catalogue.status === "ready" ? catalogue.catalogue.character_nicknames : undefined
	const typeOf = useCallback((card: number) => cardsById?.get(card)?.card_type, [cardsById])

	const list = useMemo(() => {
		if (!answer || !cardsById || !umasById) return null
		const index = { cardsById, umasById }
		const umaRow = (rank: Pick<UmaRank, "uma" | "score" | "unit" | "share">, fill: number): WindowRow => {
			const uma = index.umasById.get(rank.uma)
			return {
				id: `uma-${rank.uma}`,
				name: uma?.name ?? "Unknown uma",
				aliases: nicknamesOf(uma?.character_id, nicknames),
				art: <FramedUma src={uma?.portrait ?? uma?.image} layers={uma?.portrait_layers} oshi={oshiIds.has(rank.uma)} className="w-8" />,
				href: hrefs.uma(rank.uma),
				hover: hoverCardProps("uma", rank.uma),
				fill,
				count: `${rank.score.toLocaleString()}${rank.unit === "star" ? "★" : ""}`,
				share: formatShare(rank.share),
			}
		}
		const cardRow = (rank: { card: number; decks?: number; share: number }, fill: number): WindowRow => {
			const card = index.cardsById.get(rank.card)
			return {
				id: `card-${rank.card}`,
				name: card?.name ?? "Unknown card",
				aliases: nicknamesOf(card?.character_id, nicknames),
				art: <CardArt card={card} className="w-7" />,
				href: hrefs.card(card?.id),
				hover: hoverCardProps("card", card?.id),
				fill,
				count: (rank.decks ?? 0).toLocaleString(),
				share: formatShare(rank.share),
			}
		}
		if (isLimitedGuides(answer)) {
			// The server's ten, with last week's places for those ten only.
			const rows =
				lens === "umas"
					? { ...withMovement(withFill(answer.umas.map((rank) => ({ ...rank, ...umaScore(rank) })), (rank) => rank.score, umaRow), prefixed("uma", answer.previous?.umas)) }
					: { ...withMovement(withFill(answer.lens_cards, (rank) => rank.decks ?? 0, cardRow), prefixed("card", answer.previous?.cards)) }
			return { ...rows, guides: answer.counted_events.length, limited: true }
		}
		const payload = answer
		// The page's opening filters and window: the window never shows the filters.
		const guided = eventsWithGuide(events, payload)
		const named = guided.flatMap((event) => {
			const guide = payload.guides.find((candidate) => sameEvent({ kind: candidate.kind, id: candidate.event }, refForRaceEvent(event)))
			return guide ? [{ event, scenario: guide.scenario }] : []
		})
		const filters = openingFilters(allFilters(payload, STYLES, CARD_TYPE_IDS), named, now)
		const from = defaultPvpEvent(guided, now)
		const window: EventWindow = from === null ? { size: null } : { size: OPENING_WINDOW, from }
		const guides = countedGuides(events, payload, filters, window)
		// The week's start, counted the same way, for movement.
		const before = payload.previous ? countedGuides(events, { ...payload, guides: payload.previous.guides }, filters, window) : null
		if (lens === "umas") {
			const previous = before?.length !== undefined ? rankUmas(before, filters, (id) => index.umasById.has(id)).map((rank) => `uma-${rank.uma}`) : null
			const rows = withFill(rankUmas(guides, filters, (id) => index.umasById.has(id)), (rank) => rank.score, umaRow)
			return { ...withMovement(rows, previous), guides: guides.length, limited: false }
		}
		const ofLens = (ranks: ReturnType<typeof rankCards>) => ranks.filter((rank) => lens === "overall" || typeOf(rank.card) === lens)
		const cards = ofLens(rankCards(guides, filters, typeOf))
		const previous = before ? ofLens(rankCards(before, filters, typeOf)).map((rank) => `card-${rank.card}`) : null
		const rows = withFill(cards, (rank) => rank.decks, cardRow)
		return { ...withMovement(rows, previous), guides: guides.length, limited: false }
	}, [answer, cardsById, umasById, nicknames, events, lens, typeOf, oshiIds, hrefs, now])

	const base = {
		context: list ? `${LENS_LABELS[lens]} · all ${list.guides} guides` : LENS_LABELS[lens],
		tabName: "Guides",
		search: "Find a card or uma",
		settings: [
			{
				label: "List",
				options: GUIDE_LENSES.map((id) => ({ id, label: LENS_LABELS[id] })),
				value: lens,
				onChange: (value: string) => chooseRankings("guides", { lens: value as GuideLens }),
			},
		],
	}
	if (catalogue.status === "error") return children({ ...base, status: "error", rows: [] })
	return children(
		pending(state, base) ?? (list ? { ...base, status: "ready", rows: list.rows, moved: list.moved, limited: list.limited } : { ...base, status: "loading", rows: [] })
	)
}

const TYPE_OPTIONS = [
	{ id: "all", label: "All" },
	{ id: "uma", label: "Uma" },
	{ id: "support", label: "Support" },
	{ id: "step_up", label: "Step-up" },
]
const SORT_OPTIONS = [
	{ id: "planners", label: "By planners" },
	{ id: "date", label: "By date" },
]
const KIND_CLASS = { uma: "banner-type-tile--uma", support: "banner-type-tile--support", step_up: "banner-type-tile--step-up" }

function PullPlansSource({ children }: { children: Render }) {
	const choices = useRankingsChoices()["pull-plans"]
	const type = TYPE_OPTIONS.some((option) => option.id === choices?.type) ? (choices?.type ?? "all") : "all"
	const sort: PullPlanSort = choices?.sort === "planners" ? "planners" : "date"
	const filters = useMemo(() => ({ type: type === "all" ? null : (type as "uma" | "support" | "step_up"), sort, showEnded: false }), [type, sort])
	// A free reader's rows are filtered and cut by the server (PullPlans.tsx does the same).
	const earlyAccess = Boolean(useContext(AuthContext)?.account?.early_access)
	const state = useRankingsPayload<PullPlanRankingsPayload>(earlyAccess ? "/rankings/pull-plans" : `/rankings/pull-plans?${pullPlanQuery(filters)}`)
	const ranked = useMemo((): { rows: WindowRow[]; moved: number | null; limited: boolean } => {
		if (state.status !== "ready") return { rows: [], moved: null, limited: false }
		const limited = isLimited(state.payload)
		const shown = limited ? state.payload.banners : pullPlanRows(state.payload.banners, filters)
		// The fill is planners against the most planned banner shown, whatever the order.
		const leader = limited ? (state.payload.band?.leader ?? 0) : Math.max(0, ...shown.map((row) => row.share))
		const rows = shown.map((row): WindowRow => ({
			id: `${row.type}-${row.id}`,
			name: row.name,
			art: <span className={`${KIND_CLASS[row.type]} rounded px-1 py-0.5 text-[8px] font-bold uppercase leading-none`}>{TYPE_OPTIONS.find((option) => option.id === row.type)?.label}</span>,
			fill: leader > 0 ? row.share / leader : 0,
			// Shares, never a count of people (owner, 2026-10-28), here as on the tabs.
			count: formatShare(row.share),
		}))
		// Movement is by planners, the order the server snapshots: drawn in that order only.
		// A limited answer's previous is already filtered, nulls holding its indexes.
		const ids = new Set(rows.map((row) => row.id))
		const previous = limited ? state.payload.previous?.banners : state.payload.previous?.banners.filter((id) => id !== null && ids.has(id))
		return { ...(sort === "planners" ? withMovement(rows, previous) : { rows, moved: null }), limited }
	}, [state, filters, sort])
	const base = {
		context: `${SORT_OPTIONS.find((option) => option.id === sort)?.label} · ${TYPE_OPTIONS.find((option) => option.id === type)?.label}`,
		tabName: "Pull plans",
		settings: [
			{ label: "Type", options: TYPE_OPTIONS, value: type, onChange: (value: string) => chooseRankings("pull-plans", { type: value }) },
			{ label: "Order", options: SORT_OPTIONS, value: sort, onChange: (value: string) => chooseRankings("pull-plans", { sort: value }) },
		],
	}
	return children(pending(state, base) ?? { ...base, status: "ready", ...ranked })
}

function PvpSource({ children }: { children: Render }) {
	const { championsMeetingData, leagueOfHeroesData } = useCalculatorData()
	const events = useMemo(() => raceEventsInOrder(championsMeetingData, leagueOfHeroesData), [championsMeetingData, leagueOfHeroesData])
	const choices = useRankingsChoices().pvp
	// One clock reading per mount, for the default event.
	const [now] = useState(() => new Date())
	const anchor = defaultPvpEvent(events, now)
	const event = findEvent(events, parsePvpEvent(choices?.event)) ?? anchor
	if (!event || !anchor) {
		return children({ status: "error", context: "No PvP events yet", tabName: "PvP", rows: [], settings: [] })
	}
	return (
		<PvpEventSource key={`${event.event_type}-${event.id}`} event={event} options={eventsAround(events, anchor, event)} list={choices?.list ?? "umas"}>
			{children}
		</PvpEventSource>
	)
}

function PvpEventSource({ event, options, list, children }: { event: RaceEvent; options: RaceEvent[]; list: "umas" | "cards"; children: Render }) {
	const ref = refForRaceEvent(event)
	const state = useRankingsPayload<PvpRankingsPayload>(`/rankings/pvp/${ref.kind}/${ref.id}`)
	const catalogue = usePvpCatalogue()
	const oshiIds = useOshiIds()
	const hrefs = useEncyclopediaHrefs()
	const rows = useMemo(() => {
		if (state.status !== "ready" || catalogue.status !== "ready") return null
		const { built, previous } = state.payload
		if (list === "cards") {
			const cardRows = withFill(built.cards.filter((row) => catalogue.cardsById.has(row.card)), (row) => row.share, (row, fill) => {
				const card = catalogue.cardsById.get(row.card)
				return {
					id: `card-${row.card}`,
					name: card?.name ?? "Unknown card",
					aliases: nicknamesOf(card?.character_id, catalogue.catalogue.character_nicknames),
					art: <CardArt card={card} className="w-7" />,
					href: hrefs.card(card?.id),
					hover: hoverCardProps("card", card?.id),
					fill,
					count: formatShare(row.share),
				}
			})
			return { ...withMovement(cardRows, prefixed("card", previous?.cards)), limited: isLimited(state.payload) }
		}
		const umaRows = withFill(built.umas.filter((row) => catalogue.umasById.has(row.uma)), (row) => row.share, (row, fill) => {
			const uma = catalogue.umasById.get(row.uma)
			return {
				id: `uma-${row.uma}`,
				name: uma?.name ?? "Unknown uma",
				aliases: nicknamesOf(uma?.character_id, catalogue.catalogue.character_nicknames),
				art: <FramedUma src={uma?.portrait ?? uma?.image} layers={uma?.portrait_layers} oshi={oshiIds.has(row.uma)} className="w-8" />,
				href: hrefs.uma(row.uma),
				hover: hoverCardProps("uma", row.uma),
				fill,
				count: formatShare(row.share),
			}
		})
		return { ...withMovement(umaRows, prefixed("uma", previous?.umas)), limited: isLimited(state.payload) }
	}, [state, catalogue, list, oshiIds, hrefs])
	const { title } = splitEventName(event)
	const short = shortEventName(event)
	const base = {
		context: `${short}${title !== event.name ? ` ${title}` : ""} · ${list === "umas" ? "Umas" : "Cards"}`,
		tabName: `PvP · ${short}`,
		search: list === "umas" ? "Find an uma" : "Find a card",
		settings: [
			{
				label: "Event",
				options: options.map((option) => ({ id: formatPvpEvent(refForRaceEvent(option)), label: shortEventName(option) })),
				value: formatPvpEvent(ref),
				onChange: (value: string) => chooseRankings("pvp", { event: value }),
			},
			{
				label: "List",
				options: [
					{ id: "umas", label: "Umas" },
					{ id: "cards", label: "Cards" },
				],
				value: list,
				onChange: (value: string) => chooseRankings("pvp", { list: value === "cards" ? "cards" : "umas" }),
			},
		],
	}
	if (catalogue.status === "error") return children({ ...base, status: "error", rows: [] })
	return children(pending(state, base) ?? (rows ? { ...base, status: "ready", ...rows } : { ...base, status: "loading", rows: [] }))
}

function PlayersSource({ children }: { children: Render }) {
	const state = useRankingsPayload<PlayersRankingsPayload>("/rankings/players")
	const catalogue = usePvpCatalogue()
	const oshiIds = useOshiIds()
	const hrefs = useEncyclopediaHrefs()
	const rows = useMemo(() => {
		if (state.status !== "ready" || catalogue.status !== "ready") return null
		const { favourites, previous } = state.payload
		const favouriteRows = withFill(favourites.filter((row) => catalogue.umasById.has(row.uma)), (row) => row.people, (row, fill) => {
			const uma = catalogue.umasById.get(row.uma)
			return {
				id: `uma-${row.uma}`,
				name: uma?.name ?? "Unknown uma",
				aliases: nicknamesOf(uma?.character_id, catalogue.catalogue.character_nicknames),
				art: <FramedUma src={uma?.portrait ?? uma?.image} layers={uma?.portrait_layers} oshi={oshiIds.has(row.uma)} className="w-8" />,
				href: hrefs.uma(row.uma),
				hover: hoverCardProps("uma", row.uma),
				fill,
				count: row.people.toLocaleString("en-US"),
			}
		})
		return { ...withMovement(favouriteRows, prefixed("uma", previous?.favourites)), limited: isLimited(state.payload) }
	}, [state, catalogue, oshiIds, hrefs])
	const base = { context: "Favorite umas", tabName: "Players", settings: [] }
	if (catalogue.status === "error") return children({ ...base, status: "error", rows: [] })
	return children(pending(state, base) ?? (rows ? { ...base, status: "ready", ...rows } : { ...base, status: "loading", rows: [] }))
}

/** The Team Trials tab's most-run umas, in any race. Empty until the list clears the server's floor. */
function TeamTrialsSource({ children }: { children: Render }) {
	const state = useRankingsPayload<TeamTrialsRankingsPayload>("/rankings/team-trials")
	const catalogue = usePvpCatalogue()
	const oshiIds = useOshiIds()
	const hrefs = useEncyclopediaHrefs()
	const rows = useMemo(() => {
		if (state.status !== "ready" || catalogue.status !== "ready") return null
		const { umas, previous } = state.payload
		const umaRows = withFill(umas.filter((row) => catalogue.umasById.has(row.uma)), (row) => row.share, (row, fill) => {
			const uma = catalogue.umasById.get(row.uma)
			return {
				id: `uma-${row.uma}`,
				name: uma?.name ?? "Unknown uma",
				aliases: nicknamesOf(uma?.character_id, catalogue.catalogue.character_nicknames),
				art: <FramedUma src={uma?.portrait ?? uma?.image} layers={uma?.portrait_layers} oshi={oshiIds.has(row.uma)} className="w-8" />,
				href: hrefs.uma(row.uma),
				hover: hoverCardProps("uma", row.uma),
				fill,
				// The share of saved lineups that run her: the list's own figure, so no second line.
				count: formatShare(row.share),
			}
		})
		return { ...withMovement(umaRows, prefixed("uma", previous?.umas)), limited: isLimited(state.payload) }
	}, [state, catalogue, oshiIds, hrefs])
	const base = { context: "Most run", tabName: "Team Trials", settings: [] }
	if (catalogue.status === "error") return children({ ...base, status: "error", rows: [] })
	return children(pending(state, base) ?? (rows ? { ...base, status: "ready", ...rows } : { ...base, status: "loading", rows: [] }))
}
