/**
 * The PvP page's "CM Runs" view: log how each ticket of a Champions Meeting
 * went, and see the win rates (the team's board post, 2026-10-24;
 * notes/pvp-planner-plan.md, "R3 CM Runs"). The look is the owner's redesign
 * (notes/cm-runs-plan.md, section 0, and its claude.ai mockup).
 *
 * Day tabs grouped by round (Round 1 is days 1-2, Round 2 days 3-4), each with
 * a four-segment bar, one segment per ticket, and a tab for the Finals. A day
 * is a LIST, one row per ticket: five small squares (the winner's portrait, a
 * red cross for a loss, a dashed number for a race not run) and a score. Only
 * one ticket is open at a time, the one in progress: its lineup once, then per
 * race a row of four buttons (the three umas and Loss). One tap logs, a second
 * clears. Twenty selects a day was the old look's problem.
 *
 * An empty ticket starts in one tap from a team in My team: a button per
 * team, the one the ticket before ran first ("Use Team 1"); "Pick a team"
 * shows them with their umas. A ticket only ever holds a team (owner,
 * 2026-11-12, the team's ask): "Same three as Ticket 2" is gone. The lineup
 * is COPIED into the ticket, so editing the team later never changes what was
 * logged. "Use Team 1 for all of them" (EveryTicketLeft) puts a team on every
 * ticket not raced yet and the Finals at once, replacing what was there, and
 * each day can do the same for itself; both can clear, and both offer Undo.
 *
 * A ticket can be skipped whole or stopped after some races, and both can be
 * taken back (owner, 2026-10-26: a player may just be slow to type it in). A
 * day that is over offers its unlogged tickets as skipped in one tap; nothing
 * is ever skipped for the player (utils/pvpRuns.ts, "SKIPPED TICKETS").
 *
 * The totals sit in a side column from `lg`. On a phone, a three-number strip
 * goes on top and the per-uma bars at the bottom; between the two the side
 * column falls under the day.
 *
 * Account only (owner, 2026-10-26): a guest gets a sign-in card and nothing is
 * kept on the device. Every change saves at once through
 * services/pvpRunQueries.ts.
 *
 * CARATS (notes/run-carats-plan.md; the sums are in utils/runCarats.ts). A CM
 * from CM 5 on shows what each finished ticket, each finished day and the
 * Finals paid. It has to know the player's league and Round 2 group first, so
 * the day card asks (EventQuestions), and shows no carats until it does.
 * Both, with "Did not qualify", are kept on the Finals' row, and clearing the
 * Finals keeps them (pvpRuns.clearedContent).
 *
 * League of Heroes is this same view with a different RunShape: thirty tickets
 * in tabs of five, no rounds and no days (a ticket can be saved for later:
 * utils/pvpRuns.ts), and a Top 96 tab where the Finals would be, which takes the
 * team entered, a typed placement and a note (TopBody). Everything else reads
 * the shape, so a fix to a ticket reaches both.
 *
 * Inside the /app loading gate, so it may read the clock during render.
 */

import { Fragment, useEffect, useMemo, useState, useSyncExternalStore, type CSSProperties, type ReactNode } from "react"
import { Link, useLocation, useNavigate } from "react-router-dom"
import { toast } from "sonner"
import { ArrowLeftRight, Check, ChevronDown, Crown, Medal, Repeat, Trash2, Users, X } from "lucide-react"
import { Fold } from "../Fold"
import { OguriLoading } from "../OguriLoading"
import { useOguriLeaves } from "../../hooks/useOguriLeaves"
import { useAccount } from "../../services/AuthContext"
import { useCalculatorData } from "../../services/CalculatorContext"
import { usePvpTeams } from "../../services/PvpTeamsContext"
import { useMyTeamPost } from "../../services/galleryQueries"
import { useFinalsWin } from "../../hooks/useFinalsWin"
import { canShowWin } from "../../utils/galleryWin"
import { ShowResultButton } from "./gallery/GalleryWin"
import { usePvpRuns, useRunsSaving, useSaveRun, type RunChange, type SlotChange } from "../../services/pvpRunQueries"
import { useTrainedUmas } from "../../services/trainedUmaQueries"
import { caratContext, caratsText, dayCarats, eventCarats, finalsCarats, finalsTicketsText, ticketCarats, ticketCaratsText, type CaratContext, type TicketCarats } from "../../utils/runCarats"
import { statsTitle, veteranText } from "../../utils/veteranGrade"
import { veteransOf } from "../../utils/trainedUmas"
import { VeteranPicker } from "../collection/VeteranPicker"
import type { TrainedUma } from "../../types/trainedUma"
import { usePvpCatalogue } from "../../hooks/usePvpCatalogue"
import { useOshiIds } from "../../hooks/useOshiIds"
import { useSignInPrompt } from "../../hooks/useSignInPrompt"
import { FramedUma } from "../FramedUma"
import { NotSureSquare } from "./NotSureSquare"
import { PvpCardPicker } from "./PvpCardPicker"
import { ReplayImport } from "./ReplayImport"
import { UmadumpButton } from "../umadump/UmadumpButton"
import { championsFolderOf, listReplayFiles } from "../../services/replayFolder"
import { reviewAsked } from "../../services/umadumpWatch/watchStatus"
import { watchSnapshot } from "../../services/umadumpWatch/watchStore"
import { replayContext, replayDay } from "../../utils/replayTickets"
import { SaveStatus } from "./SaveStatus"
import { ShareRunsButton } from "./share/ShareRunsButton"
import { DebufferMark } from "./DebufferMark"
import { STYLE_LABELS, styleColor } from "../../utils/pvpGuide"
import { formatDate, parseApiDate } from "../../utils/dateFormat"
import { refForRaceEvent, sameEvent, splitEventName } from "../../utils/pvpEvent"
import {
	CM_NOT_STARTED,
	LOH_MAX_PLACEMENT,
	RUN_RACES,
	WINNER_NOT_SAID,
	bestText,
	bestTicketPoints,
	dayLabel,
	clearLineup,
	finalsDetail,
	restoredContent,
	isUnraced,
	contentOf,
	emptyContent,
	findRun,
	formatPoints,
	formatRate,
	fullyPlaced,
	isPastDay,
	lossReasons,
	nextRaceToPlace,
	lineupFromTeam,
	logRace,
	namesEveryWin,
	openingTab,
	ordinal,
	placeOf,
	placeTallies,
	placesText,
	perRaceText,
	perTicketText,
	pointsText,
	racePoints,
	beatenBy,
	setLostTo,
	setPlace,
	previousRun,
	registeredLineups,
	roundOfDay,
	runDayAt,
	runShape,
	runStyles,
	runsOf,
	sameLineup,
	setRace,
	summarizeRuns,
	tallyPoints,
	eventPoints,
	tallyRun,
	ticketCounts,
	ticketNumber,
	ticketRange,
	ticketState,
	umaRate,
	umaWins,
	unloggedTickets,
	unracedSlots,
	type RunShape,
	type TicketState,
} from "../../utils/pvpRuns"
import { standInWord } from "../../utils/pvpTeams"
import type { CalculationConstants, RaceEvent } from "../../types"
import type { CatalogueSkill, CatalogueUma, MemberStyle, PvpTeam } from "../../types/pvpTeam"
import type { PvpFinalsGroup, PvpFinalsLeague, PvpRun, PvpRunContent, PvpRunRace, PvpRunRunner, PvpRunSlot } from "../../types/pvpRun"
import { hoverCardProps } from "../../utils/hoverCards"
import { useLogRaceMotion } from "./useLogRaceMotion"
import { afterAnswer, useMaxCode } from "../../motion/play"
import type { FinalsWon } from "../../motion/max/finalsWon"

const loadFinalsWin = () => import("../../motion/max/finalsWin")

/** What a state leads with, and the choices beside it: a thumb's 44px on a phone. */
const TALL_BUTTON = "btn max-sm:min-h-11"
/** A small button inside a ticket, 36px on a phone. */
const SMALL_BUTTON = "btn max-sm:min-h-9"
/** A surface sunk into a card: a runner, a stat, a lineup choice. */
const INSET = "rounded-[10px] border border-edge bg-gray-900/60"

/** One shared empty list, so "no veterans yet" is the same array on every render. */
const NO_VETERANS: TrainedUma[] = []
// The Won by picker recommends nothing.
const NO_PICKS = new Set<number>()
/** Won by's quick chips, before "Other…" (notes/cm-runs-plan-2.md, "Won by"). */
const WON_BY_CHIPS = 4

/** A day tab's id: a CM day 1..4, or the Finals. */
type DayTab = number | "final"

/** The races a ticket can hold, 1..5. */
const RACES = Array.from({ length: RUN_RACES }, (_, index) => index + 1)

/** What a lineup choice is called and what it copies in. */
interface LineupChoice {
	key: string
	/** The team's name, or "Same three as Ticket 2" for a LoH Top 96 (topChoices). */
	label: string
	/** A small tag on the right: "Team 2" on a named team. */
	badge: string | null
	/** A logged ticket's three (the Top 96 only), drawn in the brand colour. */
	previous: boolean
	/** The team's id, which the ticket then follows (null: the Top 96's, or a team not saved yet). */
	team: number | null
	runners: PvpRunRunner[]
}

interface DayTabsProps {
	tab: DayTab
	today: number | null
	runs: PvpRun[]
	final: PvpRun | undefined
	shape: RunShape
	onChange: (tab: DayTab) => void
}

/** Everything a ticket or the Finals needs to draw umas and save. */
interface Shared {
	umasById: Map<number, CatalogueUma>
	/** The catalogue, for the Won by picker (PvpCardPicker). */
	umas: CatalogueUma[]
	skillsById: Map<number, CatalogueSkill>
	event: RaceEvent
	/** "Log places" (on this device): the place strips under the open race. */
	logPlaces: boolean
	onLogPlaces: (on: boolean) => void
	/** Runners in a race, so the strip runs 1st to this: 9 in a CM, 12 in a LoH (RunShape). */
	places: number
	/** A LoH: races are scored (LOH_PLACE_POINTS), and points show where a CM shows wins. */
	points: boolean
	/** Won by's quick picks: the umas that beat the player most this event, at most four. */
	wonByChips: number[]
	oshiIds: ReadonlySet<number>
	/** The account's veterans (the Collection page), for each runner's pick. */
	veterans: TrainedUma[]
	/** The Finals win this log holds, to offer it to the player's gallery post. */
	loggedWin: ReturnType<typeof useFinalsWin>
	onOpenMyTeam: () => void
}

export function RunsView({ event, onOpenMyTeam }: { event: RaceEvent; onOpenMyTeam: () => void }) {
	const { isLoggedIn } = useAccount()
	const { signInState } = useSignInPrompt()

	if (!isLoggedIn) {
		return (
			<div className="card-panel flex flex-col gap-4.5 p-4 sm:p-6">
				{/* A faded glimpse of a day, so the card shows what signing in gets. */}
				<div className="flex flex-col gap-2 opacity-35" aria-hidden="true">
					<GhostRow title="Ticket 1" pips={["won", "won", "loss", "won", "empty"]} score="3/4" />
					<GhostRow title="Ticket 2" pips={["empty", "empty", "empty", "empty", "empty"]} />
				</div>
				<div className="flex flex-wrap items-center gap-4">
					<span className="flex min-w-0 flex-[1_1_260px] flex-col gap-1">
						<span className="text-base font-bold text-gray-50">Keep score of every ticket</span>
						<span className="text-sm leading-relaxed text-gray-300">
							Sign in to log your tickets and see your win rates. Your runs are kept on your account.
						</span>
					</span>
					<Link to="/login" state={signInState} className={`btn-main ${TALL_BUTTON}`}>
						Sign in
					</Link>
				</div>
			</div>
		)
	}
	// Keyed by event, so switching events starts on that event's current day.
	return <SignedInRuns key={event.id} event={event} onOpenMyTeam={onOpenMyTeam} />
}

function GhostRow({ title, pips, score }: { title: string; pips: Array<"won" | "loss" | "empty">; score?: string }) {
	return (
		<div className="flex items-center gap-3.5 rounded-xl border border-edge bg-gray-900/60 px-3 py-2.5">
			<span className="w-21 text-sm font-bold text-gray-100">{title}</span>
			<span className="flex gap-1.5">
				{pips.map((pip, index) => (
					<span
						key={index}
						className={`size-7 rounded-[7px] ${
							pip === "won" ? "bg-brand" : pip === "loss" ? "border border-highlight" : "border-[1.5px] border-dashed border-gray-600"
						}`}
					/>
				))}
			</span>
			{score && <span className="ml-auto font-display text-[22px] font-bold text-gray-50">{score}</span>}
		</div>
	)
}

function SignedInRuns({ event, onOpenMyTeam }: { event: RaceEvent; onOpenMyTeam: () => void }) {
	const ref = refForRaceEvent(event)
	const shape = runShape(event)
	const { calculationConstants, championsMeetingRankData } = useCalculatorData()
	const runsQuery = usePvpRuns(ref, true)
	const { page, tapped } = useLogRaceMotion(`${ref.kind} ${ref.id}`, runsQuery.data)
	// On Max, the card for a won Finals (motion/max/FinalsWin.tsx).
	const finalsWin = useMaxCode(loadFinalsWin)
	const [won, setWon] = useState<FinalsWon | null>(null)
	// Asked for here and not under the Finals, where it is drawn: a second reader
	// of the runs mounting mid-save could fetch the ones from before it.
	const loggedWin = useFinalsWin(event, true)
	const catalogue = usePvpCatalogue()
	const { teams, ensureLoaded } = usePvpTeams()
	const oshiIds = useOshiIds()
	// The account's veterans, for "which veteran ran" under each runner.
	const veterans = useTrainedUmas(true).data ?? NO_VETERANS
	// A CM and a LoH keep their own "Log places": a LoH is scored by places, so it starts on.
	const cmPlaces = useLogPlaces()
	const lohPlaces = useLohLogPlaces()
	const [logPlaces, setLogPlaces] = shape.points ? lohPlaces : cmPlaces
	// The catalogue's umas, for the Won by picker.
	const catalogueById = catalogue.status === "ready" ? catalogue.umasById : null
	const catalogueUmas = useMemo(() => [...(catalogueById?.values() ?? [])], [catalogueById])
	const saving = useRunsSaving(ref)
	const [failed, setFailed] = useState(false)
	const { save, saveMany } = useSaveRun(ref, (message) => {
		setFailed(true)
		toast.error(message)
	})

	useEffect(() => {
		ensureLoaded()
	}, [ensureLoaded])

	// The tab the player chose. Until they do it's openingTab's, worked out
	// once the runs are here; the first write pins it, so logging the last
	// race of a LoH's five tickets doesn't move them on mid-tap.
	const [chosenTab, setTab] = useState<DayTab | null>(null)
	// Which ticket is open on each day, once the player has opened, closed or
	// written one there. Until then the day opens its ticket in progress
	// (defaultOpenTicket), worked out afresh on each render; the first write
	// pins it, so logging a ticket's fifth race doesn't fold it away.
	const [openByDay, setOpenByDay] = useState<Record<number, number | null>>({})
	// The "Fill from replays" panel (ReplayImport): open or folded (per device),
	// and what it previews: files the player picks, or what is in the folder the
	// umadump watch keeps, when they come from its "3 replays need a look".
	const [replaysOpen, setReplaysOpen] = useReplaysOpen()
	const [replaySource, setReplaySource] = useState<{ from: "files" | "folder"; round: number }>({ from: "files", round: 0 })
	const location = useLocation()
	const navigate = useNavigate()
	const review = shape.rounds && reviewAsked(location.state, "cmRuns")
	useEffect(() => {
		if (!review) return
		// eslint-disable-next-line react-hooks/set-state-in-effect -- the link is an event from outside the view
		setReplaySource((source) => ({ from: "folder", round: source.round + 1 }))
		setReplaysOpen(true)
		// Cleared from the history entry, so a reload or Back doesn't open it again.
		navigate({ pathname: location.pathname, search: location.search }, { replace: true, state: null })
	}, [review, setReplaysOpen, navigate, location.pathname, location.search])

	// The event's teams with at least one uma: the lineups a ticket can copy.
	const eventTeams = useMemo(() => {
		const eventRef = refForRaceEvent(event)
		return teams.filter((team) => sameEvent({ kind: team.kind, id: team.event }, eventRef) && team.members.length > 0)
	}, [teams, event])

	// What "Fill from replays" previews and saves with (notes/cm-runs-plan-2.md, PR 5).
	// The umadump watch saves a race as it lands, on any page (services/umadumpWatch/CmRunsReader.tsx).
	const replays = useMemo(
		() => replayContext({ event, constants: calculationConstants, umas: catalogueUmas, veterans, teams: eventTeams }),
		[event, calculationConstants, catalogueUmas, veterans, eventTeams]
	)
	/** This CM's replays in the watched folder. Read here: the tab that watches may be another one. */
	const folderReplays = async (): Promise<File[]> => {
		const { folder } = watchSnapshot()
		const where = folder && (await championsFolderOf(folder))
		if (!where) return []
		return (await listReplayFiles(where)).filter((file) => replayDay(file.lastModified, { event, constants: calculationConstants }) !== null)
	}
	// The panel's Save sends every ticket it fills as one request.
	const saveReplays = (changes: SlotChange[]) => {
		setFailed(false)
		saveMany(changes)
	}

	const oguri = useOguriLeaves("pvp/runs", runsQuery.data !== undefined && catalogue.status === "ready")

	if (runsQuery.isError) return <Notice>Your runs didn't load. Reload the page to try again.</Notice>
	if (catalogue.status === "error") {
		return <Notice>The uma list didn't load. Reload the page to try again.</Notice>
	}
	if (runsQuery.isPending || catalogue.status !== "ready") {
		return (
			<OguriLoading in="page" ref={oguri}>Loading your runs…</OguriLoading>
		)
	}

	const runs = runsQuery.data
	const shared: Shared = {
		umasById: catalogue.umasById,
		umas: catalogueUmas,
		skillsById: catalogue.skillsById,
		event,
		logPlaces,
		onLogPlaces: setLogPlaces,
		places: shape.places,
		points: shape.points,
		wonByChips: beatenBy(runs).umas.slice(0, WON_BY_CHIPS).map((entry) => entry.uma),
		oshiIds,
		veterans,
		loggedWin,
		onOpenMyTeam,
	}
	const today = runDayAt(event, calculationConstants, new Date(), shape)
	const tab: DayTab = chosenTab ?? openingTab(runs, today, shape)
	const openOn = (day: number) => (day in openByDay ? openByDay[day] : defaultOpenTicket(runs, day, shape.tickets))
	const setOpen = (day: number, ticket: number | null) => setOpenByDay((open) => ({ ...open, [day]: ticket }))

	const write = (slot: PvpRunSlot, change: RunChange) => {
		setFailed(false)
		setTab(tab)
		// Pin the day's open ticket as it is now, unless the player already chose
		// one (a ticket just started opens itself in the same click).
		if (slot.stage === "day") {
			const pinned = openOn(slot.day)
			setOpenByDay((open) => (slot.day in open ? open : { ...open, [slot.day]: pinned }))
		}
		tapped()
		save(slot, change)
		if (finalsWin && slot.stage === "final") {
			const before = findRun(runs, slot)
			const after = change(before ? contentOf(before) : emptyContent())
			const now = after && finalsWin.wonNow(event, before, after)
			if (now) afterAnswer(() => setWon(now))
		}
	}
	// One change on many unraced tickets (EveryTicketLeft, DayBulk). The slots
	// go out together as ONE request through the event's save queue, and so
	// does Undo, which writes back what each held (null: nothing, so it is
	// cleared), from the runs as they are now. The league, the Round 2 group
	// and "Did not qualify" stay as they are at the Undo (restoredContent).
	const bulk = (slots: PvpRunSlot[], change: RunChange, message: string) => {
		setFailed(false)
		const before = slots.map((slot) => {
			const run = findRun(runs, slot)
			return { slot, content: run ? contentOf(run) : null }
		})
		saveMany(slots.map((slot) => ({ slot, change })))
		toast.success(message, {
			action: { label: "Undo", onClick: () => saveMany(before.map(({ slot, content }) => ({ slot, change: (current) => restoredContent(content, current) }))) },
		})
	}
	const bulkTeam = (slots: PvpRunSlot[], choice: LineupChoice, where: string) =>
		bulk(slots, (current) => withLineup(current, choice), `${choice.label} is on ${where}.`)
	const bulkClear = (slots: PvpRunSlot[], where: string) => bulk(slots, clearLineup, `Cleared the teams from ${where}.`)
	// No team in My team and nothing logged yet: there is nothing a ticket could copy.
	const noLineups = eventTeams.length === 0 && !runs.some((run) => run.runners.length > 0)
	const final = findRun(runs, { stage: "final" })
	// Null: no carats on this event (a LoH, or a CM the site has no amounts for).
	const carats = caratContext(event, runs, calculationConstants, championsMeetingRankData)
	const missFinals = () => write({ stage: "final" }, (current) => ({ ...current, missed_finals: true }))

	return (
		<div ref={page} className="flex flex-col gap-3.5 sm:gap-5">
			{finalsWin && won && (
				<finalsWin.FinalsWin
					event={event} won={won} umasById={shared.umasById} oshiIds={oshiIds}
					onShare={() => {
						const share = page.current?.querySelector<HTMLElement>('button[title="Share picture"]')
						share?.scrollIntoView({ block: "center" })
						share?.click()
					}}
					onGone={() => setWon(null)}
				/>
			)}
			<WinRateStrip event={event} runs={runs} today={today} shape={shape} carats={carats} />

			<div className="flex flex-wrap items-end justify-between gap-x-4 gap-y-2">
				{shape.rounds ? (
					<DayTabs tab={tab} today={today} runs={runs} final={final} shape={shape} onChange={setTab} />
				) : (
					<LeagueTabs tab={tab} runs={runs} final={final} shape={shape} onChange={setTab} />
				)}
				<span className="flex flex-wrap items-center gap-3">
					<SaveStatus mode="account" saveState={failed ? "error" : saving ? "saving" : "saved"} hasTeam={runs.length > 0} />
					{/* A CM only, like the import: umadump's Champions replays are all it reads. */}
					{shape.rounds && <UmadumpButton reader="cmRuns" className="btn btn-sm" />}
					{/* From the first race logged, a ticket's or the Finals'. */}
					{runs.some((run) => run.races.length > 0) && (
						<ShareRunsButton event={event} runs={runs} umasById={shared.umasById} oshiIds={oshiIds} veterans={veterans} />
					)}
				</span>
			</div>

			{/* A CM only: the import reads Champions replays (notes/cm-runs-plan-2.md, PR 5). */}
			{shape.rounds && (
				<ReplayImport
					// A fresh panel per source and after each Save or Clear.
					key={`${replaySource.from}-${replaySource.round}`}
					open={replaysOpen}
					onToggle={() => setReplaysOpen(!replaysOpen)}
					ctx={replays}
					runs={runs}
					folderFiles={replaySource.from === "folder" ? folderReplays : undefined}
					onSave={saveReplays}
					onSaved={(day) => setTab(day)}
					onClear={() => setReplaySource({ from: "files", round: replaySource.round + 1 })}
				/>
			)}

			{!noLineups && (
				<EveryTicketLeft
					runs={runs}
					choices={lineupChoices(runs, eventTeams, shape.days + 1, 1)}
					today={today}
					shape={shape}
					onTeam={(slots, choice) => bulkTeam(slots, choice, "every ticket left")}
					onClear={(slots) => bulkClear(slots, "every ticket left")}
				/>
			)}

			<div className="grid items-start gap-3.5 lg:grid-cols-[minmax(0,1fr)_22.5rem] lg:gap-5">
				{/* `relative` and the day are for what a finished day pays (motion/pvp/dayPays.ts). */}
				<section className="card-panel relative min-w-0" data-day={tab} aria-label={tab === "final" ? (shape.rounds ? "Finals" : "Placement") : dayLabel(tab, shape)}>
					{tab !== "final" ? (
						<DayHeader event={event} day={tab} today={today} runs={runs} shape={shape} carats={carats} />
					) : shape.rounds ? (
						<FinalsHeader event={event} constants={calculationConstants} runs={runs} carats={carats} />
					) : (
						<TopHeader run={final} />
					)}
					{tab === "final" && !shape.rounds ? (
						<TopBody
							run={final}
							choices={topChoices(runs, eventTeams, shape)}
							shared={shared}
							onWrite={(change) => write({ stage: "final" }, change)}
						/>
					) : noLineups && !(tab === "final" && final?.missed_finals) ? (
						<NoTeamYet onOpenMyTeam={onOpenMyTeam} onMissed={tab === "final" ? missFinals : undefined} />
					) : tab === "final" ? (
						<FinalsBody
							run={final}
							choices={lineupChoices(runs, eventTeams, shape.days + 1, 1)}
							shared={shared}
							onWrite={(change) => write({ stage: "final" }, change)}
							onMissed={missFinals}
						/>
					) : (
						<DayTickets
							day={tab}
							today={today}
							runs={runs}
							teams={eventTeams}
							shape={shape}
							carats={carats}
							open={openOn(tab)}
							onOpen={(ticket) => setOpen(tab, ticket)}
							shared={shared}
							onWrite={write}
							onTeam={(slots, choice) => bulkTeam(slots, choice, `${dayLabel(tab, shape)}'s tickets`)}
							onClear={(slots) => bulkClear(slots, `${dayLabel(tab, shape)}'s tickets`)}
							onSkip={(slots) => {
								setTab(tab)
								bulk(slots, () => ({ ...emptyContent(), skipped: true }), slots.length === 1 ? "1 ticket marked skipped." : `${slots.length} tickets marked skipped.`)
							}}
						/>
					)}
				</section>

				<Summary runs={runs} event={event} shape={shape} carats={carats} umasById={shared.umasById} oshiIds={oshiIds} veterans={veterans} />
			</div>
		</div>
	)
}

/**
 * The ticket a day opens on: the first one in progress (a lineup, races to
 * go, not stopped), unless an unlogged ticket comes before it. Nothing when
 * every ticket is done, or the next one hasn't started.
 */
function defaultOpenTicket(runs: PvpRun[], day: number, tickets: number): number | null {
	for (let ticket = 1; ticket <= tickets; ticket++) {
		const state = rowState(findRun(runs, { stage: "day", day, ticket }))
		if (state === "unlogged") return null
		if (state === "started") return ticket
	}
	return null
}

/** ticketState, with a row that holds no lineup and no skip read as unlogged (nothing to draw). */
function rowState(run: PvpRun | undefined): TicketState {
	if (run && run.runners.length === 0 && !run.skipped) return "unlogged"
	return ticketState(run)
}

/** "Ticket 3", "Tickets 3 and 4", "Tickets 2, 3 and 4". */
function ticketList(tickets: number[]): string {
	if (tickets.length === 1) return `Ticket ${tickets[0]}`
	return `Tickets ${tickets.slice(0, -1).join(", ")} and ${tickets[tickets.length - 1]}`
}

/** "1 ticket used, 3 skipped". */
function ticketsText({ used, skipped }: { used: number; skipped: number }): string {
	return `${used} ${used === 1 ? "ticket" : "tickets"} used${skipped ? `, ${skipped} skipped` : ""}`
}

/** "Ticket 2" on the same day, else "Day 1, Ticket 2". A LoH's numbers need no day. */
function ticketSource(run: PvpRun, shape: RunShape, sameDay: boolean): string {
	const number = ticketNumber(run.day ?? 1, run.ticket ?? 1, shape)
	return sameDay || !shape.rounds ? `Ticket ${number}` : `Day ${run.day}, Ticket ${number}`
}

/**
 * Who could run a ticket: the event's teams from My team, and only those (owner,
 * 2026-11-12: a ticket always holds a team). The team the latest earlier
 * ticket ran comes first, since most players run the same team all day, so
 * the one-tap button repeats it. An unnamed team is "Team 2" (TeamBuilder's
 * rule); a named one carries that as its badge.
 */
function lineupChoices(runs: PvpRun[], teams: PvpTeam[], day: number, ticket: number): LineupChoice[] {
	const choices: LineupChoice[] = teams.map((team, index) => {
		const named = team.name.trim()
		return {
			key: team.key,
			label: named || `Team ${index + 1}`,
			badge: named ? `Team ${index + 1}` : null,
			previous: false,
			team: team.id,
			runners: lineupFromTeam(team.members),
		}
	})
	const previous = previousRun(runs, day, ticket)
	// The team it follows, else (filled before the link existed) the same three.
	const ranBefore = previous
		? choices.findIndex((choice) => (previous.team !== null && choice.team === previous.team) || sameLineup(choice.runners, previous.runners))
		: -1
	if (ranBefore > 0) choices.unshift(...choices.splice(ranBefore, 1))
	return choices
}

/**
 * Who could have run a LoH's Top 96: the lineups logged on the days, since it
 * has to be a team the player registered. With nothing logged the site can't
 * know what that was, so it offers the event's teams.
 */
function topChoices(runs: PvpRun[], teams: PvpTeam[], shape: RunShape): LineupChoice[] {
	const registered = registeredLineups(runs)
	if (registered.length === 0) return lineupChoices(runs, teams, shape.days + 1, 1)
	return registered.map((run) => ({
		key: `ticket-${run.day}-${run.ticket}`,
		label: `Same three as ${ticketSource(run, shape, false)}`,
		badge: null,
		previous: true,
		team: null,
		runners: run.runners,
	}))
}

/**
 * "Use Team 1 for all of them": one tap puts a team on every ticket not raced
 * yet (unracedSlots: today's and later days', and the Finals), replacing what
 * was there, where it took a tap per ticket, 17 in all. A button per team
 * (the team, 2026-11-05), and Clear once any of them holds a team. Gone once
 * fewer than two tickets are left: a single ticket starts from its own row.
 */
function EveryTicketLeft({ runs, choices, today, shape, onTeam, onClear }: {
	runs: PvpRun[]
	choices: LineupChoice[]
	today: number | null
	shape: RunShape
	onTeam: (slots: PvpRunSlot[], choice: LineupChoice) => void
	onClear: (slots: PvpRunSlot[]) => void
}) {
	const slots = unracedSlots(runs, today, shape)
	if (slots.length < 2 || choices.length === 0) return null
	// Two slots or more, and only one can be the Finals, so there is always a ticket.
	const tickets = slots.filter((slot) => slot.stage === "day").length
	const finals = slots.some((slot) => slot.stage === "final")
	const what = `${tickets} ${tickets === 1 ? "ticket" : "tickets"}${finals ? " and the Finals" : ""}`
	const withTeam = slots.filter((slot) => (findRun(runs, slot)?.runners.length ?? 0) > 0)
	return (
		<section aria-label="Every ticket left" className="card-panel">
			<div className="flex flex-wrap items-center gap-2.5 px-3 py-2.5 sm:px-3.5">
				<p className="min-w-0 flex-1 basis-56 text-[13px] text-gray-300 sm:text-sm">
					{what} not raced yet{withTeam.length > 0 ? `, ${withTeam.length} with a team on` : ""}.
				</p>
				<span className="flex flex-wrap gap-1.5 sm:gap-2">
					{choices.map((choice) => (
						<button key={choice.key} type="button" className={SMALL_BUTTON} onClick={() => onTeam(slots, choice)}>
							<Users aria-hidden="true" />
							{`Use ${choice.label} for all of them`}
						</button>
					))}
					{withTeam.length > 0 && (
						<button type="button" className={SMALL_BUTTON} onClick={() => onClear(withTeam)}>
							Clear them
						</button>
					)}
				</span>
			</div>
		</section>
	)
}

/**
 * One day's tickets in one go (the team, 2026-11-05: fill every ticket of one
 * day at once): a team on each ticket of the day not raced yet, or Clear.
 * Shown while two or more of the day's tickets are unraced.
 */
function DayBulk({ day, runs, choices, shape, onTeam, onClear }: {
	day: number
	runs: PvpRun[]
	choices: LineupChoice[]
	shape: RunShape
	onTeam: (slots: PvpRunSlot[], choice: LineupChoice) => void
	onClear: (slots: PvpRunSlot[]) => void
}) {
	const slots = unracedSlots(runs, null, shape, day)
	if (slots.length < 2 || choices.length === 0) return null
	const withTeam = slots.filter((slot) => (findRun(runs, slot)?.runners.length ?? 0) > 0)
	return (
		<div className="mx-2 mt-2 flex flex-wrap items-center gap-1.5 sm:mx-2.5 sm:mt-2.5 sm:gap-2" aria-label={`All of ${dayLabel(day, shape)}`} role="group">
			<span className="text-xs text-gray-400">All {slots.length} not raced:</span>
			{choices.map((choice) => (
				<button key={choice.key} type="button" className={SMALL_BUTTON} onClick={() => onTeam(slots, choice)}>
					{choice.label}
				</button>
			))}
			{withTeam.length > 0 && (
				<button type="button" className={SMALL_BUTTON} onClick={() => onClear(withTeam)}>
					Clear
				</button>
			)}
		</div>
	)
}

/** The first choice as the one-tap button's words. */
function startLabel(choice: LineupChoice): string {
	return choice.previous ? choice.label : `Use ${choice.label}`
}

/**
 * A ticket's content with a choice's lineup, following its team (null for the
 * Top 96's "Same three as"). A race won by a spot the new lineup leaves empty
 * goes back to "not run"; one won by nobody in particular stays won.
 */
function withLineup(current: PvpRunContent, choice: Pick<LineupChoice, "runners" | "team">): PvpRunContent {
	const spots = new Set(choice.runners.map((runner) => runner.position))
	if (spots.size > 0) spots.add(WINNER_NOT_SAID)
	return {
		...current,
		runners: choice.runners,
		team: choice.team,
		races: current.races.filter((race) => race.winner === null || spots.has(race.winner)),
	}
}

function umaName(umasById: Map<number, CatalogueUma>, runner: PvpRunRunner | undefined): string {
	return (runner && umasById.get(runner.uma)?.name) ?? "Unknown uma"
}

// ── The day tabs ─────────────────────────────────────────────────────────

/**
 * Round 1, Round 2 and Finals, each a label over its tabs. From `sm` the groups
 * sit side by side; below it the tabs are a five-column grid under one row of
 * labels. The groups are `display: contents` there, so the labels and tabs are
 * the grid's own items: the labels lock to row 1 and the tabs to row 2, and
 * each flows into the next free column.
 */
function DayTabs({ tab, today, runs, final, shape, onChange }: DayTabsProps) {
	const rounds = [1, 2].map((round) => ({
		round,
		days: Array.from({ length: shape.days }, (_, index) => index + 1).filter((day) => roundOfDay(day) === round),
	}))
	const label = "row-start-1 card-heading"
	return (
		<div role="tablist" aria-label="Day" className="grid w-full grid-cols-5 gap-1.5 sm:flex sm:w-auto sm:flex-wrap sm:gap-6">
			{rounds.map(({ round, days }) => (
				<div key={round} className="contents sm:flex sm:flex-col sm:gap-2">
					<span className={`${label} col-span-2`} aria-hidden="true">
						Round {round}
					</span>
					<div className="contents sm:flex sm:gap-2">
						{days.map((day) => (
							<DayTabButton key={day} day={day} today={today === day} runs={runs} shape={shape} active={tab === day} onPick={() => onChange(day)} />
						))}
					</div>
				</div>
			))}
			<div className="contents sm:flex sm:flex-col sm:gap-2">
				<span className={label} aria-hidden="true">
					Finals
				</span>
				{/* Fills its group, which is as tall as the rounds': the day tabs' figures make them the taller ones. */}
				<TabFrame active={tab === "final"} onPick={() => onChange("final")} row="row-start-2 sm:flex-1">
					<span className={`flex items-center gap-2 text-xs font-bold sm:text-[15px] ${tab === "final" ? "text-brand" : "text-gray-100"} max-sm:flex-col max-sm:gap-1.5`}>
						<Crown className="h-4 w-4" aria-hidden="true" />
						Finals
					</span>
					<span className="hidden text-xs text-gray-300 sm:block">
						{final?.placement ? `${ordinal(final.placement)}${final.finals_group ? `, Group ${final.finals_group}` : ""}` : final?.missed_finals ? "Did not qualify" : "One race"}
					</span>
				</TabFrame>
			</div>
		</div>
	)
}

/**
 * A League of Heroes has no rounds to label, so its seven tabs just wrap: four
 * across on a phone, one row from `sm` where there's room.
 */
function LeagueTabs({ tab, runs, final, shape, onChange }: Omit<DayTabsProps, "today">) {
	return (
		<div role="tablist" aria-label="Tickets" className="grid w-full grid-cols-4 gap-1.5 sm:flex sm:w-auto sm:flex-wrap sm:gap-2">
			{Array.from({ length: shape.days }, (_, index) => index + 1).map((day) => (
				<DayTabButton key={day} day={day} today={false} runs={runs} shape={shape} active={tab === day} onPick={() => onChange(day)} row="" />
			))}
			<TabFrame active={tab === "final"} onPick={() => onChange("final")} row="">
				<span className={`flex items-center gap-2 text-xs font-bold sm:text-[15px] ${tab === "final" ? "text-brand" : "text-gray-100"} max-sm:flex-col max-sm:gap-1.5`}>
					<Medal className="h-4 w-4" aria-hidden="true" />
					Placement
				</span>
				<span className="hidden text-xs text-gray-300 sm:block">{final?.placement ? ordinal(final.placement) : "Your placement"}</span>
			</TabFrame>
		</div>
	)
}

function TabFrame({ active, onPick, row = "row-start-2", children }: { active: boolean; onPick: () => void; row?: string; children: ReactNode }) {
	return (
		<button
			type="button"
			role="tab"
			aria-selected={active}
			onClick={onPick}
			className={`${row} flex min-h-16.5 min-w-0 flex-col items-center justify-center gap-1.5 rounded-[10px] border px-1 py-2 text-center transition sm:min-h-19.5 sm:min-w-33 sm:items-start sm:justify-between sm:gap-2 sm:rounded-xl sm:px-3 sm:py-2.5 sm:text-left ${
				active ? "border-brand bg-brand/10" : "border-edge bg-gray-800/60 hover:border-gray-500"
			}`}
		>
			{children}
		</button>
	)
}

function DayTabButton({ day, today, runs, shape, active, onPick, row }: {
	day: number
	today: boolean
	runs: PvpRun[]
	shape: RunShape
	active: boolean
	onPick: () => void
	row?: string
}) {
	const tally = summarizeRuns(runsOf(runs, { day })).total
	const points = tallyPoints(runsOf(runs, { day }))
	return (
		<TabFrame active={active} onPick={onPick} row={row}>
			<span className="flex w-full items-center justify-center gap-1 sm:justify-between sm:gap-2.5">
				{today && <span className="size-1.5 rounded-full bg-brand sm:hidden" aria-hidden="true" />}
				<span className={`text-[13px] font-bold sm:text-[15px] ${active ? "text-brand" : "text-gray-100"}`}>
					{/* Four LoH tabs share a phone's width: the range alone fits. */}
					{shape.rounds ? `Day ${day}` : (
						<>
							<span className="sr-only sm:not-sr-only">Tickets </span>
							{ticketRange(day, shape)}
						</>
					)}
				</span>
				{today && (
					<span className="max-sm:sr-only rounded-full bg-brand px-1.75 py-px text-[11px] font-bold text-black">Today</span>
				)}
			</span>
			{/* One segment per ticket: grey unlogged, ringed started, half gold raced some, gold done or stopped, outlined skipped. */}
			<span className="flex gap-0.5 sm:gap-0.75" aria-hidden="true">
				{Array.from({ length: shape.tickets }, (_, index) => {
					const run = findRun(runs, { stage: "day", day, ticket: index + 1 })
					return <span key={index} className={`block h-1 w-2.5 rounded-xs sm:h-1.25 sm:w-4.5 sm:rounded-sm ${segmentClass(run)}`} />
				})}
			</span>
			<span className="text-[11px] text-gray-300 sm:text-xs">
				{shape.points ? (
					// A LoH: the tickets' points (utils/pvpRuns.ts, "A LoH race is scored").
					<>
						<Figure className="sm:hidden" text={points.scored ? formatPoints(points.points) : "–"} />
						<Figure className="max-sm:hidden" text={points.scored ? `${formatPoints(points.points)} points` : tally.raced ? "No places yet" : "Not started"} />
					</>
				) : (
					<>
						<Figure className="sm:hidden" text={tally.raced ? `${tally.wins}/${tally.raced}` : "–"} />
						<Figure className="max-sm:hidden" text={tally.raced ? `${tally.wins} of ${tally.raced} won` : "Not started"} />
					</>
				)}
			</span>
		</TabFrame>
	)
}

function segmentClass(run: PvpRun | undefined): string {
	const state = rowState(run)
	if (state === "unlogged") return "bg-gray-600"
	if (state === "skipped") return "ring-1 ring-inset ring-gray-500"
	if (state === "done" || state === "stopped") return "bg-brand"
	return run && run.races.length ? "bg-brand/45" : "bg-gray-800 ring-1 ring-inset ring-brand/55"
}

// ── A day ────────────────────────────────────────────────────────────────

function CardHeader({ eyebrow, title, score, detail, carats, tickets }: {
	eyebrow: string
	title: string
	score: string
	detail: string
	/** "120 carats", once it is known. */
	carats?: string | null
	/** The Finals' "4 uma, 4 support tickets". */
	tickets?: string | null
}) {
	return (
		<header className="flex items-center justify-between gap-3 border-b border-edge px-3.5 py-3.5 sm:gap-4 sm:px-5 sm:py-4.5">
			<div className="flex flex-col gap-px sm:gap-0.5">
				<span className="text-xs font-semibold text-brand">{eyebrow}</span>
				<h2 className="font-display text-[22px] font-bold leading-tight text-gray-50 sm:text-[28px]">{title}</h2>
			</div>
			<div className="text-right">
				<div className="font-display text-[22px] font-bold leading-tight text-gray-50 sm:text-[28px]"><Figure from="end" text={score} /></div>
				<div className="text-xs text-gray-400 sm:text-[13px]"><Figure from="end" text={detail} /></div>
				{carats && <div className="mt-0.5 text-[13px] font-bold text-gray-100 sm:text-sm" data-day-pay=""><Figure from="end" text={carats} /></div>}
				{tickets && <div className="text-xs text-gray-400 sm:text-[13px]">{tickets}</div>}
			</div>
		</header>
	)
}

function DayHeader({ event, day, today, runs, shape, carats }: { event: RaceEvent; day: number; today: number | null; runs: PvpRun[]; shape: RunShape; carats: CaratContext | null }) {
	const earned = carats && dayCarats(runs, day, carats)
	const tally = summarizeRuns(runsOf(runs, { day })).total
	const points = tallyPoints(runsOf(runs, { day }))
	// During registration Day 1 says when Round 1 starts, as the Finals header gives its date.
	const when = shape.rounds && day === today ? " · Today" : day === 1 && today === CM_NOT_STARTED ? ` · Starts ${formatDate(event.start_date)}` : ""
	return (
		<CardHeader
			eyebrow={`${shape.rounds ? `Round ${roundOfDay(day)}` : "League of Heroes"}${when}`}
			title={dayLabel(day, shape)}
			score={shape.points ? pointsText(points) : tally.raced ? `${tally.wins} of ${tally.raced}` : "–"}
			detail={
				shape.points
					? points.scored
						? `points from ${points.scored} ${points.scored === 1 ? "race" : "races"}`
						: tally.raced
							? "Log places to add up points"
							: "Nothing logged yet"
					: tally.raced
						? `races won · ${formatRate(tally)}`
						: "Nothing logged yet"
			}
			carats={earned === null ? null : caratsText(earned)}
		/>
	)
}

function DayTickets({ day, today, runs, teams, shape, carats, open, onOpen, shared, onWrite, onTeam, onClear, onSkip }: {
	day: number
	today: number | null
	runs: PvpRun[]
	teams: PvpTeam[]
	shape: RunShape
	carats: CaratContext | null
	open: number | null
	onOpen: (ticket: number | null) => void
	shared: Shared
	onWrite: (slot: PvpRunSlot, change: RunChange) => void
	onTeam: (slots: PvpRunSlot[], choice: LineupChoice) => void
	onClear: (slots: PvpRunSlot[]) => void
	onSkip: (slots: PvpRunSlot[]) => void
}) {
	// A day that is over, with tickets that have nothing logged: offered as
	// skipped in one tap, never assumed (the player may still type them in).
	const unlogged = isPastDay(day, today) ? unloggedTickets(runs, day, shape.tickets) : []
	return (
		<>
			{carats && <EventQuestions day={day} carats={carats} onWrite={(change) => onWrite({ stage: "final" }, change)} />}
			{unlogged.length > 0 && (
				<div className="mx-2 mt-2 flex flex-col gap-2 rounded-[10px] border border-brand/30 bg-brand/5 px-3 py-2.5 sm:mx-2.5 sm:mt-2.5 sm:flex-row sm:flex-wrap sm:items-center sm:gap-3 sm:px-3.5">
					<span className="text-[13px] text-gray-200 sm:flex-[1_1_260px] sm:text-sm">
						{shape.rounds ? `Day ${day}` : "The League of Heroes"} is over. Nothing is logged for{" "}
						{ticketList(unlogged.map((ticket) => ticketNumber(day, ticket, shape)))}.
					</span>
					<button
						type="button"
						className="btn self-start max-sm:min-h-10 sm:self-auto"
						onClick={() => onSkip(unlogged.map((ticket): PvpRunSlot => ({ stage: "day", day, ticket })))}
					>
						Mark the rest skipped
					</button>
				</div>
			)}
			<DayBulk day={day} runs={runs} choices={lineupChoices(runs, teams, day, 1)} shape={shape} onTeam={onTeam} onClear={onClear} />
			<ol className="flex flex-col gap-1.5 p-2 sm:p-2.5">
				{Array.from({ length: shape.tickets }, (_, index) => {
					const ticket = index + 1
					const slot: PvpRunSlot = { stage: "day", day, ticket }
					return (
						<li key={`runs-${day}-${ticket}`}>
							<TicketRow
								title={`Ticket ${ticketNumber(day, ticket, shape)}`}
								eyebrow={shape.rounds ? `Day ${day} · Round ${roundOfDay(day)}` : "League of Heroes"}
								run={findRun(runs, slot)}
								earned={carats && ticketCarats(runs, day, ticket, carats)}
								choices={lineupChoices(runs, teams, day, ticket)}
								open={open === ticket}
								onOpen={(isOpen) => onOpen(isOpen ? ticket : null)}
								shared={shared}
								onWrite={(change) => onWrite(slot, change)}
							/>
						</li>
					)
				})}
			</ol>
		</>
	)
}

/**
 * What the carats need to know (utils/runCarats.ts), asked on the day card once
 * per Champions Meeting: the league, and on Days 3 and 4 the Round 2 group.
 * A second tap clears. The league is the one the Finals log asks for too.
 */
function EventQuestions({ day, carats, onWrite }: { day: number; carats: CaratContext; onWrite: (change: RunChange) => void }) {
	return (
		<div className="flex flex-wrap gap-x-7 gap-y-2 border-b border-edge px-3.5 py-2.5 sm:px-5">
			<LeagueChoice league={carats.league} onWrite={onWrite} inline />
			{roundOfDay(day) === 2 && (
				<ChoiceGroup
					label="Your Round 2 group"
					options={(["A", "B"] as const).map((group) => ({ key: group, label: `Group ${group}`, on: carats.roundTwoGroup === group }))}
					inline
					onPick={(group) =>
						onWrite((current) => ({ ...current, round_two_group: (current.round_two_group === group ? "" : group) as PvpFinalsGroup }))
					}
				/>
			)}
		</div>
	)
}

/** A ticket's row on the day's list, closed or open, in each of its states. */
function TicketRow({ title, eyebrow, run, earned, choices, open, onOpen, shared, onWrite }: {
	title: string
	/** Over the lineup picker: "Day 3 · Round 2". */
	eyebrow: string
	run: PvpRun | undefined
	/** What it paid, once it is finished and the league (and group) is said. */
	earned: TicketCarats | null
	choices: LineupChoice[]
	open: boolean
	onOpen: (open: boolean) => void
	shared: Shared
	/** A change to the ticket as it is when the save runs (pvpRunQueries.ts says why). */
	onWrite: (change: RunChange) => void
}) {
	const [picking, setPicking] = useState(false)
	const state = rowState(run)
	const box = "rounded-xl border"
	const quiet = `${box} border-edge bg-gray-900/40`

	if (state === "skipped") {
		return (
			<section aria-label={title} className={`${quiet} flex min-h-14.5 items-center gap-2.5 px-2.5 py-2 sm:min-h-15.5 sm:gap-4.5 sm:px-3.5`}>
				<span className="flex min-w-0 flex-1 flex-col gap-px sm:w-28 sm:flex-none sm:gap-0.5">
					<span className="text-sm font-bold text-gray-300 sm:text-[15px]">{title}</span>
					<span className="text-[11px] text-gray-400 sm:text-xs">
						<span>Skipped</span>
						<span className="sm:hidden">. Not used, so nothing counts.</span>
					</span>
				</span>
				<span className="hidden flex-1 text-[13px] text-gray-400 sm:block">Not used, so nothing counts.</span>
				{/* Back to how it was: its lineup if it had one, else nothing logged. */}
				<button
					type="button"
					className={SMALL_BUTTON}
					onClick={() => onWrite((current) => (current.runners.length ? { ...current, skipped: false } : null))}
				>
					Undo
				</button>
			</section>
		)
	}

	if (state === "unlogged" || !run) {
		const first = choices.at(0)
		const start = (choice: LineupChoice) => {
			setPicking(false)
			onOpen(true)
			onWrite((current) => withLineup(current, choice))
		}
		return (
			<section aria-label={title} className={quiet}>
				<div className="flex flex-wrap items-center gap-2.5 px-2.5 py-2.5 sm:min-h-15.5 sm:gap-4.5 sm:px-3.5">
					<TicketTitle title={title} status="Not logged yet" muted />
					<span className="flex gap-1.25 sm:flex-1 sm:gap-1.5" aria-hidden="true">
						{RACES.map((race) => (
							<span key={race} className="size-6.5 rounded-md border-[1.5px] border-dashed border-gray-700 sm:size-7.5 sm:rounded-[7px]" />
						))}
					</span>
					<button
						type="button"
						className={`${SMALL_BUTTON} ml-auto sm:order-last sm:ml-0`}
						onClick={() => onWrite(() => ({ ...emptyContent(), skipped: true }))}
					>
						Skip
					</button>
					{/* A button per team, the one the ticket before ran first (the team,
					    2026-11-05: every team, not Team 1 alone); they wrap on a phone. */}
					<span className="flex w-full flex-wrap gap-1.5 sm:w-auto sm:gap-2">
						{first && (
							<button type="button" className={`btn-main ${TALL_BUTTON} flex-auto sm:flex-none`} onClick={() => start(first)}>
								<Repeat aria-hidden="true" />
								{startLabel(first)}
							</button>
						)}
						{choices.slice(1).map((choice) => (
							<button key={choice.key} type="button" className={TALL_BUTTON} onClick={() => start(choice)}>
								{startLabel(choice)}
							</button>
						))}
						<button type="button" className={TALL_BUTTON} aria-expanded={picking} onClick={() => setPicking((isOpen) => !isOpen)}>
							Pick a team
						</button>
					</span>
				</div>
				{picking && (
					<LineupPicker eyebrow={eyebrow} heading={`Who ran ${title}?`} choices={choices} shared={shared} onPick={start} />
				)}
			</section>
		)
	}

	const { wins, raced } = tallyRun(run)
	// A LoH ticket's points: its races with all three placed (utils/pvpRuns.ts).
	const ticketPoints = shared.points ? tallyPoints([run]) : null
	const status =
		state === "stopped"
			? `Stopped after ${raced}`
			: state === "done"
				? `All ${RUN_RACES} raced`
				: raced === 0
					? `${RUN_RACES} races to go`
					: `${RUN_RACES - raced} to go`
	return (
		<section aria-label={title} data-run={`${run.day}-${run.ticket}`} className={`${box} ${open ? "border-brand/40 bg-gray-800/60" : "border-edge bg-gray-900/40"}`}>
			<button
				type="button"
				aria-expanded={open}
				aria-label={`${title}, ${status}${ticketPoints ? (ticketPoints.scored ? `, ${formatPoints(ticketPoints.points)} points` : "") : raced ? `, ${wins} of ${raced} won` : ""}${earned ? `, ${ticketCaratsText(earned)}` : ""}`}
				onClick={() => onOpen(!open)}
				className="flex min-h-14.5 w-full items-center gap-2.5 rounded-xl px-2.5 py-2 text-left sm:min-h-15.5 sm:gap-4.5 sm:px-3.5 sm:py-2.5"
			>
				<TicketTitle title={title} status={status} />
				{/* The three faces on a closed row, from sm: they tell a mid-day lineup change apart. */}
				<span className="hidden shrink-0 sm:flex" aria-hidden="true">
					<Faces runners={run.runners} shared={shared} className="w-7" />
				</span>
				{/* The carats sit under the squares on a phone, where the row has no room beside them. */}
				{/* min-w-fit: the squares keep their room, so on a phone a wide font's "1,000 pts" takes a second line and not theirs. */}
				<span className="flex min-w-fit flex-1 flex-col gap-1 sm:flex-row sm:items-center sm:justify-between sm:gap-3">
					<span className="flex gap-1.25 sm:gap-1.5" data-pips="">
						{RACES.map((race) => (
							<Pip key={race} race={race} run={run} shared={shared} />
						))}
					</span>
					{earned && <span className="text-[11px] font-semibold whitespace-nowrap text-gray-200 sm:text-[13px]" data-pay={earned.carats - earned.cost}>{ticketCaratsText(earned)}</span>}
				</span>
				<span className="min-w-10 text-right font-display text-xl leading-tight font-bold text-gray-50 sm:min-w-12 sm:text-2xl">
					{ticketPoints ? (
						<>
							<Figure text={pointsText(ticketPoints)} />
							{ticketPoints.scored > 0 && <span data-beside="" className="text-[13px] font-medium text-gray-400 sm:text-[15px]"> pts</span>}
						</>
					) : (
						<>
							<Figure text={raced ? `${wins}` : "–"} />
							{raced > 0 && <span data-beside="" className="text-[13px] font-medium text-gray-400 sm:text-[15px]">/{raced}</span>}
						</>
					)}
				</span>
				<ChevronDown className={`h-4 w-4 shrink-0 text-gray-400 fold-arrow ${open ? "rotate-180" : ""}`} aria-hidden="true" />
			</button>
			{!open && run.note && <p className="-mt-1 truncate px-2.5 pb-2 text-xs text-gray-400 sm:px-3.5">{run.note}</p>}
			<Fold isOpen={open} className="flex flex-col gap-3.5 px-2.5 pb-3.5 pt-1 sm:gap-4.5 sm:px-3.5 sm:pb-4.5 sm:pt-1.5">
				<LineupBlock title={title} eyebrow={eyebrow} run={run} choices={choices} shared={shared} onWrite={onWrite} />
				<RaceGrid title={title} run={run} shared={shared} onWrite={onWrite} />
				<div className="flex flex-col gap-2 empty:hidden sm:flex-row sm:flex-wrap sm:items-center sm:justify-between sm:gap-2.5">
					{state === "started" && (
						<button type="button" className="btn self-start max-sm:min-h-10" onClick={() => onWrite((current) => ({ ...current, skipped: true }))}>
							{raced ? "Skip the rest" : "Skip this ticket"}
						</button>
					)}
					{state === "stopped" && (
						<span className="flex items-center justify-between gap-2.5 text-xs text-gray-300 sm:text-[13px]">
							Stopped after {raced === 1 ? "1 race" : `${raced} races`}
							<button type="button" className="btn max-sm:min-h-10" onClick={() => onWrite((current) => ({ ...current, skipped: false }))}>
								Undo
							</button>
						</span>
					)}
				</div>
				<NoteField note={run.note} label={`Note for ${title}`} onWrite={onWrite} />
			</Fold>
		</section>
	)
}

function TicketTitle({ title, status, muted = false }: { title: string; status: string; muted?: boolean }) {
	return (
		<span className="flex w-18.5 shrink-0 flex-col gap-px sm:w-28 sm:gap-0.5">
			<span className={`text-sm font-bold sm:text-[15px] ${muted ? "text-gray-200" : "text-gray-100"}`}>{title}</span>
			<span className="text-[11px] text-gray-400 sm:text-xs">{status}</span>
		</span>
	)
}

/** One race on a closed row: the winner's face, a check for a win nobody was named for, a cross for a loss, a dash if stopped before it, else its number. */
function Pip({ race, run, shared }: { race: number; run: PvpRun; shared: Shared }) {
	const size = "size-6.5 rounded-md sm:size-7.5 sm:rounded-[7px]"
	const entry = run.races.find((candidate) => candidate.race === race)
	if (entry?.winner === WINNER_NOT_SAID) {
		return (
			<span title={`Race ${race}: won, not sure who`} className={`${size} flex items-center justify-center text-brand ring-2 ring-brand`}>
				<Check className="h-3.5 w-3.5" aria-hidden="true" />
			</span>
		)
	}
	if (entry && entry.winner !== null) {
		const runner = run.runners.find((candidate) => candidate.position === entry.winner)
		const uma = runner && shared.umasById.get(runner.uma)
		const label = `Race ${race}: ${umaName(shared.umasById, runner)} won`
		return (
			<FramedUma
				src={uma?.portrait ?? uma?.image ?? null} layers={uma?.portrait_layers} small={uma?.portrait_layers_small}
				oshi={runner ? shared.oshiIds.has(runner.uma) : false}
				word={standInWord(uma)}
				alt={label}
				title={label}
				className="w-6.5 ring-2 ring-brand sm:w-7.5"
			/>
		)
	}
	if (entry) {
		return (
			<span title={`Race ${race}: lost`} className={`${size} flex items-center justify-center border border-highlight/55 bg-highlight/15 text-highlight`}>
				<X className="h-3.5 w-3.5" aria-hidden="true" />
			</span>
		)
	}
	if (run.skipped) {
		return (
			<span title={`Race ${race}: not run, stopped early`} className={`${size} flex items-center justify-center border border-edge bg-gray-900/60`}>
				<span className="h-0.5 w-2.5 rounded-full bg-gray-500 sm:w-3" />
			</span>
		)
	}
	return (
		<span
			title={`Race ${race}: not raced yet`}
			data-blank=""
			className={`${size} flex items-center justify-center border-[1.5px] border-dashed border-gray-600 text-[11px] font-semibold text-gray-400 sm:text-xs`}
		>
			{race}
		</span>
	)
}

/** Three faces overlapping, each edged in the card's fill so they read apart. */
function Faces({ runners, shared, className }: { runners: PvpRunRunner[]; shared: Shared; className: string }) {
	return (
		<>
			{runners.map((runner, index) => {
				const uma = shared.umasById.get(runner.uma)
				return (
					<FramedUma
						key={runner.position}
						src={uma?.portrait ?? uma?.image ?? null} layers={uma?.portrait_layers} small={uma?.portrait_layers_small}
						oshi={shared.oshiIds.has(runner.uma)}
						word={standInWord(uma)}
						className={`${className} shadow-[0_0_0_2px_var(--card-fill)] ${index ? "-ml-2" : ""}`}
					/>
				)
			})}
		</>
	)
}

/**
 * The lineups to copy, as cards: three faces, the choice's name, the three
 * names, and a badge. Under a ticket that has none yet ("Pick a team") or
 * one being swapped ("Change umas").
 */
function LineupPicker({ eyebrow, heading, choices, shared, onPick }: {
	eyebrow: string
	heading: string
	choices: LineupChoice[]
	shared: Shared
	onPick: (choice: LineupChoice) => void
}) {
	return (
		<div className="mx-2 mb-2 flex flex-col gap-2.5 rounded-xl border border-brand/40 bg-gray-800/60 p-3 sm:mx-2.5 sm:mb-2.5 sm:gap-3.5 sm:p-3.5">
			<div className="flex items-center justify-between gap-3">
				<span className="flex flex-col gap-0.5">
					<span className="text-xs font-semibold text-brand">{eyebrow}</span>
					<span className="text-base font-bold text-gray-50 sm:text-[17px]">{heading}</span>
				</span>
				<span className="hidden text-xs text-gray-300 sm:inline">Pick one, you can swap later</span>
			</div>
			{choices.map((choice) => (
				<button
					key={choice.key}
					type="button"
					onClick={() => onPick(choice)}
					className={`flex items-center gap-3 rounded-xl border p-2.5 text-left transition sm:gap-3.5 sm:p-3 ${
						choice.previous ? "border-brand bg-brand/10 hover:bg-brand/15" : "border-gray-600 bg-gray-900/60 hover:border-gray-400"
					}`}
				>
					<span className="flex shrink-0" aria-hidden="true">
						<Faces runners={choice.runners} shared={shared} className="w-9 sm:w-10" />
					</span>
					<span className="flex min-w-0 flex-1 flex-col gap-0.5">
						<span className={`text-sm font-bold ${choice.previous ? "text-brand" : "text-gray-100"}`}>{choice.label}</span>
						<span className="truncate text-xs text-gray-300">
							{choice.runners.map((runner) => umaName(shared.umasById, runner)).join(", ")}
						</span>
					</span>
					{choice.badge && (
						<span
							className={`shrink-0 text-xs ${
								choice.previous ? "rounded-full bg-brand px-2.25 py-0.75 font-bold text-black" : "text-gray-400"
							}`}
						>
							{choice.badge}
						</span>
					)}
				</button>
			))}
			<p className="text-[13px] text-gray-400">
				Ran someone else?{" "}
				<button type="button" className="font-semibold text-brand hover:text-brand/75" onClick={shared.onOpenMyTeam}>
					Build another team in My Team
				</button>
			</p>
		</div>
	)
}

/**
 * "Who ran it": the lineup once, each runner with her style and veteran, and
 * Change umas / Clear. Shared by an open ticket and the Finals.
 */
function LineupBlock({ title, eyebrow, run, choices, shared, onWrite }: {
	title: string
	eyebrow: string
	run: PvpRun
	choices: LineupChoice[]
	shared: Shared
	onWrite: (change: RunChange) => void
}) {
	const [picking, setPicking] = useState(false)
	const [confirmClear, setConfirmClear] = useState(false)
	// "follows Team 1" while nothing is raced: a My team edit still changes it.
	const followed = run.team !== null && isUnraced(run) ? choices.find((choice) => choice.team === run.team)?.label : undefined
	return (
		<div className="flex flex-col gap-2.5">
			<div className="flex items-center justify-between gap-2 sm:gap-3">
				<span className="card-heading">
					Who Ran It
					{followed && <span className="ml-1.5 font-sans text-xs font-semibold text-gray-400">· follows {followed}</span>}
				</span>
				<div className="flex gap-1.5 sm:gap-2">
					<button type="button" className={SMALL_BUTTON} aria-expanded={picking} onClick={() => setPicking((isOpen) => !isOpen)}>
						<ArrowLeftRight aria-hidden="true" />
						Change umas
					</button>
					{confirmClear ? (
						<button
							type="button"
							className={`btn-danger ${SMALL_BUTTON}`}
							onClick={() => {
								setConfirmClear(false)
								onWrite(() => null)
							}}
							onBlur={() => setConfirmClear(false)}
						>
							Clear it?
						</button>
					) : (
						<button type="button" className={`btn-icon ${SMALL_BUTTON} max-sm:w-9`} aria-label={`Clear ${title}`} onClick={() => setConfirmClear(true)}>
							<Trash2 />
						</button>
					)}
				</div>
			</div>
			{picking && (
				<div className="-mx-2 sm:-mx-2.5">
					<LineupPicker
						eyebrow={eyebrow}
						heading={`Who ran ${title}?`}
						choices={choices}
						shared={shared}
						onPick={(choice) => {
							setPicking(false)
							onWrite((current) => withLineup(current, choice))
						}}
					/>
				</div>
			)}
			<ul className="grid grid-cols-3 gap-1.5 sm:gap-2">
				{run.runners.map((runner) => {
					const uma = shared.umasById.get(runner.uma)
					return (
						// From sm the portrait is as tall as the card's text column: one
						// line of name (20px), the style (16px) and the veteran button
						// (28px), 4px apart, is 72px, and so is the portrait (w-18). The
						// column is held to that so a long name can't outgrow her. On a
						// phone the card stacks, and the portrait fills its width.
						<li
							key={runner.position}
							className={`${INSET} flex min-w-0 flex-col items-center gap-1.5 p-1.5 pb-2 text-center sm:flex-row sm:gap-3 sm:pb-1.5 sm:text-left`}
						>
							<FramedUma
								src={uma?.portrait ?? uma?.image ?? null} layers={uma?.portrait_layers} small={uma?.portrait_layers_small} sizes={96}
								oshi={shared.oshiIds.has(runner.uma)}
								hover={hoverCardProps("uma", runner.uma)}
								alt={uma?.name ?? ""}
								className="w-full max-w-24 shrink-0 sm:w-18"
							/>
							<div className="flex min-w-0 max-w-full flex-col items-center gap-1 sm:max-h-18 sm:items-start">
								<span className="line-clamp-2 max-w-full text-xs font-semibold text-gray-100 sm:line-clamp-1 sm:text-sm" title={uma?.name}>
									{uma?.name ?? "Unknown uma"}
								</span>
								<StyleTag style={runner.style} debuffer={runner.is_debuffer === true} />
								{!uma?.placeholder && (
									<VeteranPicker
										uma={uma}
										value={runner.trained_uma}
										veterans={shared.veterans}
										oshi={shared.oshiIds.has(runner.uma)}
										buttonClassName={(linked) =>
											`block h-7 max-w-full truncate rounded-md px-1.75 text-[11px] leading-6.5 transition hover:border-gray-400 sm:px-2 sm:text-xs ${
												linked
													? "border border-gray-600 bg-gray-800 font-bold text-brand"
													: "border border-dashed border-gray-600 font-semibold text-gray-300"
											}`
										}
										onChange={(trainedUma) =>
											onWrite((current) => ({
												...current,
												runners: current.runners.map((entry) =>
													entry.position === runner.position ? { ...entry, trained_uma: trainedUma } : entry
												),
											}))
										}
									/>
								)}
							</div>
						</li>
					)
				})}
			</ul>
		</div>
	)
}

/**
 * A running style's word with a dot in its Hakuraku colour (index.css,
 * --color-style-*), and the debuffer's "D" after it. The small mark (16px) is
 * the style line's own height, so the card's 72px column still holds.
 */
function StyleTag({ style, debuffer = false }: { style: MemberStyle; debuffer?: boolean }) {
	return (
		<span className="flex items-center gap-1.25 text-[11px] text-gray-300 sm:gap-1.5 sm:text-xs">
			<span className="size-1.75 shrink-0 rounded-full sm:size-2" style={{ background: styleColor(style) }} aria-hidden="true" />
			{STYLE_LABELS[style]}
			{debuffer && <DebufferMark size="sm" />}
		</span>
	)
}

/**
 * A yes/no kept per device in localStorage ("on" / "off"), as an external
 * store whose server snapshot is its fallback, like courseMapStore's
 * switches: /app is prerendered, so a render never reads localStorage
 * itself. Storage blocked: it lasts this page's life.
 */
function deviceSwitch(key: string, fallback: boolean): () => [boolean, (on: boolean) => void] {
	let value: boolean | null = null
	const listeners = new Set<() => void>()
	const read = () => {
		try {
			const stored = localStorage.getItem(key)
			return stored === null ? fallback : stored === "on"
		} catch {
			return fallback
		}
	}
	const subscribe = (listener: () => void) => {
		listeners.add(listener)
		return () => listeners.delete(listener)
	}
	const set = (next: boolean) => {
		value = next
		try {
			localStorage.setItem(key, next ? "on" : "off")
		} catch {
			// Storage blocked: this page's life only.
		}
		listeners.forEach((listener) => listener())
	}
	return function useDeviceSwitch() {
		return [useSyncExternalStore(subscribe, () => (value ??= read()), () => fallback), set]
	}
}

/**
 * "Log places", per device (notes/cm-runs-plan-2.md: a PC filling places and
 * a phone tapping want different answers). Off to start.
 */
const useLogPlaces = deviceSwitch("uma-runs-log-places", false)

/**
 * A League of Heroes' "Log places": on to start (the team, 2026-11-25), since
 * its points come only from places. Its own key, so a CM's choice doesn't carry over.
 */
const useLohLogPlaces = deviceSwitch("uma-runs-log-places-loh", true)

/**
 * "Not sure who won", per device (notes/runs-without-winners-plan.md): the
 * column for a win nobody is named for. Off to start, so the grid everybody taps
 * stays as it is.
 */
const useNotSure = deviceSwitch("uma-runs-not-sure", false)

/**
 * The "Fill from replays" panel open or folded, per device (owner, 2026-11-25:
 * it took a lot of room). Open to start, so a player finds it once.
 */
const useReplaysOpen = deviceSwitch("uma-runs-replays-open", true)

/**
 * The strip's buttons, 1st to the race's runners (PVP_RACE_RUNNERS in the API:
 * 9 in a CM, 12 in a LoH), with each width's grid as a literal class so
 * Tailwind sees it.
 */
const PLACE_GRID: Record<number, string> = { 9: "grid-cols-9", 12: "grid-cols-12" }
const placeChoices = (places: number) => Array.from({ length: places }, (_, index) => index + 1)

/**
 * The "Log places" switch over a ticket's races (mock 01), a CM's or a League
 * of Heroes' (notes/loh-places-plan.md). One switch for both, per device.
 */
function PlacesSwitch({ on, onChange }: { on: boolean; onChange: (on: boolean) => void }) {
	return (
		<button
			type="button"
			role="switch"
			aria-checked={on}
			aria-label="Log places"
			onClick={() => onChange(!on)}
			className="flex shrink-0 items-center gap-2.5 rounded-lg py-0.5 text-left"
		>
			{/* The track and knob. A white knob on brand: the grey scale flips on the light themes, so grey-50 went dark there. */}
			<span className={`switch-track relative h-5.5 w-10 shrink-0 rounded-full border ${on ? "border-brand bg-brand" : "border-gray-600 bg-gray-700"}`} aria-hidden="true">
				<span className={`absolute top-0.5 left-0.5 size-4 rounded-full ${on ? "translate-x-4.5 bg-white" : "bg-gray-300"}`} />
			</span>
			<span className="flex flex-col" aria-hidden="true">
				<span className="text-xs font-bold text-gray-50 sm:text-[13px]">Log places</span>
				<span className="text-[11px] text-gray-400">On this device</span>
			</span>
		</button>
	)
}

/**
 * The open ticket's races: a column per runner and one for Loss, a row per
 * race, and a Total row counting each column. One tap logs a race, a tap on
 * the chosen button clears it back to "not run". A cell shows where its uma
 * finished whenever that's known, switch or not (decision 1).
 *
 * With "Log places" on one race at a time is open, with a place strip per uma
 * under it (1 to 9 in a CM, 1 to 12 in a LoH), and the places ARE the input (notes/cm-runs-plan-2.md,
 * decision 7): a 1st is a win, all three placed with no 1st a loss. The open
 * race is the next one to place (nextRaceToPlace) unless the player tapped a
 * race's name or result; placing the last of the three hands it back, so the
 * next race opens by itself and a race is 3 taps. A result button still works
 * with the switch on: a winner is her 1st, and the strips stay for the rest.
 *
 * "Not sure who won" adds a column between the umas and Loss, for a win the
 * player can't name an uma for (WINNER_NOT_SAID). A ticket that has such a win
 * always shows it. A Champions Meeting's only: a League of Heroes race is
 * scored by its places, and the API refuses it there.
 *
 * Every loss gets a Won by, switch or not (decision 6). Its chips open by
 * themselves only on the loss just logged, never on older ones.
 *
 * Note that setPlace makes a race a loss on its FIRST non-1st place (a race
 * row always has a winner field), so "a loss was just logged" is worked out
 * from the race as the tap leaves it: all placed with no 1st, or a Loss tap.
 */
function RaceGrid({ title, run, shared, onWrite }: {
	title: string
	run: PvpRun
	shared: Shared
	onWrite: (change: RunChange) => void
}) {
	// The race the strips sit under: undefined follows nextRaceToPlace, null is none.
	const [chosenRace, setChosenRace] = useState<number | null | undefined>(undefined)
	// The loss whose Won by chips are open, or null.
	const [wonByOpen, setWonByOpen] = useState<number | null>(null)
	const [notSure, setNotSure] = useNotSure()
	const showNotSure = !shared.points && (notSure || !namesEveryWin(run))
	// A spot per runner, then WINNER_NOT_SAID when it shows, then null for Loss.
	const columns: Array<number | null> = [...run.runners.map((runner) => runner.position), ...(showNotSure ? [WINNER_NOT_SAID] : []), null]
	const placing = shared.logPlaces
	const openRace = placing ? (chosenRace === undefined ? nextRaceToPlace(run) : chosenRace) : null
	// The race `race` as a change would leave it, read from the run on screen
	// (the cache is written before the save, so that is the latest).
	const after = (change: (content: PvpRunContent) => PvpRunContent, race: number) =>
		change(contentOf(run)).races.find((entry) => entry.race === race)

	const onResult = (race: number, column: number | null, on: boolean) => {
		if (on) {
			// The second tap clears the race: nothing left to place or name.
			setChosenRace(undefined)
			if (wonByOpen === race) setWonByOpen(null)
			onWrite((current) => logRace(current, race, undefined))
			return
		}
		if (column === null) setWonByOpen(race)
		else if (wonByOpen === race) setWonByOpen(null)
		// With places on, a winner tapped is her 1st (setPlace logs the win).
		const change = (current: PvpRunContent) =>
			placing && column !== null && column !== WINNER_NOT_SAID ? setPlace(current, race, column, 1) : logRace(current, race, column)
		// The strips stay on this race until all three are placed, which they can't be with nobody named.
		if (placing) setChosenRace(column === WINNER_NOT_SAID || fullyPlaced(after(change, race), run.runners) ? undefined : race)
		onWrite(change)
	}

	const onPlace = (race: number, position: number, place: number | null) => {
		const before = run.races.find((entry) => entry.race === race)
		const change = (current: PvpRunContent) => setPlace(current, race, position, place)
		const next = after(change, race)
		// The tap that places the last of the three moves on; a fix to a race
		// already placed stays put, so a second fix needs no reopening.
		if (!fullyPlaced(before, run.runners) && fullyPlaced(next, run.runners)) {
			setChosenRace(undefined)
			// Three places and no 1st: a loss, so ask who won it.
			if (next?.winner === null) setWonByOpen(race)
		}
		if (next?.winner !== null && wonByOpen === race) setWonByOpen(null)
		onWrite(change)
	}

	// The label column is a CSS variable so one class switches it at sm.
	const grid = "grid gap-1.25 [--label:50px] [--points:38px] sm:gap-1.5 sm:[--label:76px] sm:[--points:56px]"
	// A LoH adds a Points column at the end: each race's, the ticket's in Total.
	const template: CSSProperties = {
		gridTemplateColumns: `var(--label) repeat(${columns.length}, minmax(0, 1fr))${shared.points ? " var(--points)" : ""}`,
	}
	const pointsCell = (value: number | null, strong = false) => (
		<Figure
			from="end"
			className={`text-right font-display font-bold tabular-nums ${strong ? "text-base sm:text-lg" : "text-sm sm:text-base"} ${value === null ? "text-gray-500" : "text-gray-50"}`}
			text={value === null ? "–" : formatPoints(value)}
		/>
	)
	return (
		<div className="flex flex-col gap-1.5" role="group" aria-label="Who won each race">
			<div className="mb-1 flex items-start justify-between gap-3">
				<p className="text-xs text-gray-300 sm:text-[13px]">
					{placing
						? shared.points
							? "Tap where each of your umas finished. Their points add up once all three are placed."
							: "Tap where each of your umas finished. A 1st is a win, and three places with no 1st is a loss."
						: shared.points
							? "Tap the uma that finished first, or Loss. Turn on Log places to count points."
							: "Tap the uma that finished first, or Loss. Tap it again to clear."}
				</p>
				<PlacesSwitch on={shared.logPlaces} onChange={shared.onLogPlaces} />
			</div>
			<div className={`${grid} items-end pb-0.5 sm:pb-1`} style={template}>
				<span className="col-name pb-1.5 max-sm:invisible">Who won</span>
				{columns.map((column) => {
					const runner = run.runners.find((candidate) => candidate.position === column)
					if (column === WINNER_NOT_SAID) {
						return (
							<div key="not-sure" className="flex min-w-0 flex-col items-center gap-0.75 sm:flex-row sm:gap-2 sm:px-0.5">
								<NotSureSquare className="size-7.5 rounded-[7px] border-gray-600 sm:size-8 sm:rounded-lg" />
								<span className="flex min-w-0 flex-col gap-px">
									<span className="text-[10px] font-semibold whitespace-nowrap text-gray-300 sm:hidden">Not sure</span>
									<span className="hidden text-xs font-semibold text-gray-300 sm:block">Won</span>
									<span className="hidden truncate text-[11px] text-gray-400 sm:block">Not sure who</span>
								</span>
							</div>
						)
					}
					if (!runner) {
						return (
							<div key="loss" className="flex min-w-0 flex-col items-center gap-0.75 sm:flex-row sm:gap-2 sm:px-0.5">
								<span className="flex size-7.5 shrink-0 items-center justify-center rounded-[7px] border-[1.5px] border-dashed border-gray-600 text-gray-400 sm:size-8 sm:rounded-lg">
									<X className="h-3.5 w-3.5" aria-hidden="true" />
								</span>
								<span className="flex min-w-0 flex-col gap-px">
									<span className="text-[10px] font-semibold text-gray-300 sm:text-xs">Loss</span>
									<span className="hidden truncate text-[11px] text-gray-400 sm:block">None of yours won</span>
								</span>
							</div>
						)
					}
					const uma = shared.umasById.get(runner.uma)
					return (
						<div key={runner.position} className="flex min-w-0 flex-col items-center gap-0.75 sm:flex-row sm:gap-2 sm:px-0.5">
							<FramedUma
								src={uma?.portrait ?? uma?.image ?? null} layers={uma?.portrait_layers} small={uma?.portrait_layers_small}
								oshi={shared.oshiIds.has(runner.uma)}
								hover={hoverCardProps("uma", runner.uma)}
								word={standInWord(uma)}
								alt=""
								className="w-7.5 shrink-0 sm:w-8"
							/>
							<span className="flex min-w-0 flex-col gap-px">
								<span className="hidden truncate text-xs font-semibold text-gray-200 sm:block" title={uma?.name}>
									{uma?.name ?? "Unknown uma"}
								</span>
								<StyleTag style={runner.style} debuffer={runner.is_debuffer === true} />
							</span>
						</div>
					)
				})}
				{shared.points && <span className="col-name pb-1.5 text-right max-sm:text-xs">Points</span>}
			</div>
			{RACES.map((race) => {
				const entry = run.races.find((candidate) => candidate.race === race)
				// A race a stopped ticket doesn't list was skipped: the player said it never ran.
				const skipped = entry === undefined && run.skipped
				const open = openRace === race
				const loss = entry !== undefined && entry.winner === null
				// Mid-placing (some of the three placed), a race is a loss only
				// until a 1st turns up, so its Won by waits unless asked for.
				const midPlacing = open && (entry?.places?.length ?? 0) > 0 && !fullyPlaced(entry, run.runners)
				const showWonBy = loss && (wonByOpen === race || Boolean(entry?.lost_to) || !midPlacing)
				const label = `${title}, race ${race}`
				const status = open ? "Open" : skipped ? "Skipped" : null
				return (
					<Fragment key={race}>
						<div className={`${grid} items-center`} style={template} data-race={race}>
							{placing ? (
								// With places on, a race's name opens its strips (to fix an
								// older race, or place one logged with a winner only).
								<button
									type="button"
									aria-expanded={open}
									aria-label={`${label}: places`}
									onClick={() => setChosenRace(open ? null : race)}
									className="flex min-h-11 flex-col items-start justify-center rounded-md text-left hover:text-brand"
								>
									<RaceName race={race} logged={entry !== undefined} status={status} />
								</button>
							) : (
								<span className="flex flex-col">
									<RaceName race={race} logged={entry !== undefined} status={status} />
								</span>
							)}
							{columns.map((column) => {
								const runner = run.runners.find((candidate) => candidate.position === column)
								return (
									<RaceButton
										key={column ?? "loss"}
										label={`${label}: ${column === null ? "Loss" : column === WINNER_NOT_SAID ? "Won, not sure who" : `${umaName(shared.umasById, runner)} won`}`}
										loss={column === null}
										decided={entry !== undefined}
										skipped={skipped}
										on={entry !== undefined && entry.winner === column}
										place={column === null ? null : placeOf(entry, column)}
										onClick={(on) => onResult(race, column, on)}
									/>
								)
							})}
							{shared.points && pointsCell(racePoints(entry, run.runners))}
						</div>
						{open && (
							<PlaceStrips
								label={label}
								entry={entry}
								runners={run.runners}
								shared={shared}
								onPlace={(position, place) => onPlace(race, position, place)}
							/>
						)}
						{showWonBy && entry && (
							<WonBy
								label={label}
								entry={entry}
								open={wonByOpen === race}
								onOpen={(isOpen) => setWonByOpen(isOpen ? race : null)}
								shared={shared}
								onPick={(uma) => onWrite((current) => setLostTo(current, race, uma))}
							/>
						)}
					</Fragment>
				)
			})}
			<div className={`${grid} mt-0.5 items-center border-t border-edge pt-2 sm:mt-1 sm:pt-2.5`} style={template}>
				<span className="text-xs font-semibold text-gray-300 sm:text-[13px]">Total</span>
				{columns.map((column) => {
					const count = run.races.filter((race) => race.winner === column).length
					return (
						<Figure
							key={column ?? "loss"}
							className={`text-center font-display text-base font-bold sm:text-lg ${
								count === 0 ? "text-gray-400" : column === null ? "text-highlight" : "text-gray-50"
							}`}
							text={`${count}`}
						/>
					)
				})}
				{shared.points && pointsCell(tallyPoints([run]).scored ? tallyPoints([run]).points : null, true)}
			</div>
			{!shared.points && (
				<button type="button" aria-pressed={showNotSure} onClick={() => setNotSure(!showNotSure)} className="btn mt-2 self-start max-sm:min-h-10 sm:mt-3">
					{showNotSure && <Check aria-hidden="true" />}
					Not sure who won
				</button>
			)}
		</div>
	)
}

/** "Race 3" over its state ("Open", "Skipped"). */
function RaceName({ race, logged, status }: { race: number; logged: boolean; status: string | null }) {
	return (
		<>
			<span className={`text-xs font-semibold sm:text-[13px] ${logged ? "text-gray-100" : "text-gray-400"}`}>Race {race}</span>
			{status && <span className="text-[11px] font-semibold text-gray-400">{status}</span>}
		</>
	)
}

/**
 * A place strip per uma for one race (mocks 01 and 02): 1 to 9 in a CM, 1 to
 * 12 in a LoH. One tap places her,
 * a tap on her place clears it. A place another of yours holds is greyed and
 * can't be tapped: two of yours never share one, and the API refuses it.
 *
 * At 390 px the portrait sits beside the strip (the canvas's layout): the
 * buttons share what's left through `grid-cols-9` / `grid-cols-12`, equal
 * fractions with a zero minimum, so the strip shrinks with the card and can't
 * push the page sideways. They're taller than wide there, which a thumb can
 * still hit; a LoH's twelve are about 20px wide at 390, so their gap shrinks.
 */
function PlaceStrips({ label, entry, runners, shared, onPlace }: {
	label: string
	entry: PvpRunRace | undefined
	runners: PvpRunRunner[]
	shared: Shared
	onPlace: (position: number, place: number | null) => void
}) {
	return (
		<div role="group" aria-label={`${label}: where your umas finished`} className="flex flex-col gap-1.5 py-0.5">
			{runners.map((runner) => {
				const uma = shared.umasById.get(runner.uma)
				const mine = placeOf(entry, runner.position)
				const name = umaName(shared.umasById, runner)
				return (
					<div key={runner.position} className="grid grid-cols-[1.75rem_minmax(0,1fr)] items-center gap-1.5 sm:grid-cols-[2rem_minmax(0,1fr)] sm:gap-2">
						<FramedUma
							src={uma?.portrait ?? uma?.image ?? null} layers={uma?.portrait_layers} small={uma?.portrait_layers_small}
							oshi={shared.oshiIds.has(runner.uma)}
							hover={hoverCardProps("uma", runner.uma)}
							word={standInWord(uma)}
							alt=""
							className="w-7 sm:w-8"
						/>
						<div className={`grid ${PLACE_GRID[shared.places] ?? "grid-cols-9"} ${shared.places > 9 ? "gap-0.5" : "gap-1"} sm:gap-1.5`}>
							{placeChoices(shared.places).map((place) => {
								const on = mine === place
								const taken = !on && (entry?.places ?? []).some((held) => held.place === place && held.position !== runner.position)
								const look = on
									? place === 1
										? "border-brand bg-brand text-black"
										: "border-brand bg-brand/20 text-gray-50"
									: taken
										? "cursor-not-allowed border-dashed border-gray-700 text-gray-600 line-through"
										: "border-edge bg-gray-900/60 text-gray-200 hover:border-brand"
								return (
									<button
										key={place}
										type="button"
										aria-pressed={on}
										disabled={taken}
										aria-label={`${label}: ${name} finished ${ordinal(place)}`}
										onClick={() => onPlace(runner.position, on ? null : place)}
										className={`h-10 min-w-0 rounded-lg border text-[13px] font-bold transition ${look}`}
									>
										{place}
									</button>
								)
							})}
						</div>
					</div>
				)
			})}
		</div>
	)
}

/**
 * Who won a lost race (decision 6: on every loss, and skippable). Open, it
 * offers up to four chips, the umas that beat this player most this event
 * (the most recent first on a tie: beatenBy), and "Other…", the full uma
 * picker. Named, it's one line with Change; unnamed and closed, one quiet
 * button. Only the uma is set by hand: its style comes from replays, since a
 * guessed style would muddy the stats.
 */
function WonBy({ label, entry, open, onOpen, shared, onPick }: {
	/** "Ticket 2, race 4" or "The Finals race". */
	label: string
	entry: PvpRunRace
	open: boolean
	onOpen: (open: boolean) => void
	shared: Shared
	onPick: (uma: number | null) => void
}) {
	const [picking, setPicking] = useState(false)
	const beaten = entry.lost_to ? shared.umasById.get(entry.lost_to) : undefined
	const pick = (uma: number | null) => {
		setPicking(false)
		onOpen(false)
		onPick(uma)
	}
	const chip = "inline-flex min-h-9 min-w-0 max-w-full items-center gap-1.5 rounded-full border text-xs font-semibold transition"
	return (
		<>
			{open ? (
				<div role="group" aria-label={`${label}: who won it`} className="flex flex-wrap items-center gap-1.5 rounded-[10px] border border-highlight/40 bg-highlight/10 px-2.5 py-2 sm:gap-2 sm:px-3">
					<span className="mr-0.5 text-xs font-semibold text-highlight">Won by</span>
					{shared.wonByChips.map((id) => {
						const uma = shared.umasById.get(id)
						if (!uma) return null
						const on = entry.lost_to === id
						return (
							<button
								key={id}
								type="button"
								aria-pressed={on}
								title={uma.title}
								onClick={() => pick(id)}
								className={`${chip} py-1 pl-1 pr-3 ${on ? "border-brand text-gray-50" : "border-edge bg-gray-900/60 text-gray-100 hover:border-brand"}`}
							>
								<FramedUma src={uma.portrait ?? uma.image ?? null} layers={uma.portrait_layers} small={uma.portrait_layers_small} oshi={shared.oshiIds.has(id)} alt="" className="w-6 shrink-0" />
								<span className="truncate">{uma.name}</span>
							</button>
						)
					})}
					<button type="button" onClick={() => setPicking(true)} className={`${chip} border-edge bg-gray-900/60 px-3 text-gray-100 hover:border-brand`}>
						Other…
					</button>
					<button type="button" onClick={() => onOpen(false)} className="ml-auto min-h-9 px-1.5 text-xs text-gray-400 underline underline-offset-2 hover:text-gray-200">
						Skip
					</button>
				</div>
			) : beaten ? (
				<div className="flex min-w-0 items-center gap-2 text-xs text-gray-400 sm:text-[13px]">
					<span className="shrink-0">Won by</span>
					<FramedUma src={beaten.portrait ?? beaten.image ?? null} layers={beaten.portrait_layers} small={beaten.portrait_layers_small} oshi={shared.oshiIds.has(beaten.id)} alt="" className="w-5.5 shrink-0" />
					<span className="truncate font-semibold text-gray-100" title={beaten.title}>{beaten.name}</span>
					<button
						type="button"
						aria-label={`${label}: change who won it`}
						onClick={() => onOpen(true)}
						className="min-h-8 shrink-0 px-1 text-gray-400 underline underline-offset-2 hover:text-gray-200"
					>
						Change
					</button>
				</div>
			) : (
				<button
					type="button"
					aria-label={`${label}: who won it?`}
					onClick={() => onOpen(true)}
					className="min-h-8 self-start px-0.5 text-xs text-gray-400 underline underline-offset-2 hover:text-gray-200 sm:text-[13px]"
				>
					Won by…
				</button>
			)}
			{picking && (
				<PvpCardPicker
					pool="uma"
					items={shared.umas}
					title={`${label}: the uma that won`}
					skillsById={shared.skillsById}
					event={shared.event}
					style={null}
					recommended={NO_PICKS}
					blockReason={() => null}
					selectedId={entry.lost_to ?? null}
					onPick={(id) => pick(id)}
					onRemove={() => pick(null)}
					onClose={() => setPicking(false)}
				/>
			)}
		</>
	)
}

/**
 * One button of the race grid: gold with "Won" when it won, red with "Lost" for
 * a picked loss, a hollow ring while the race is open, and the uma's place
 * ("4th") once it's logged. A race the player skipped (a stopped ticket) is
 * dashed with a dash in it, like its square on the closed row. It
 * still takes a tap: logging it means it ran after all, and logRace takes the
 * stop back.
 */
function RaceButton({ label, loss, decided, skipped, on, place, onClick }: {
	label: string
	loss: boolean
	decided: boolean
	skipped: boolean
	on: boolean
	/** Where this column's uma finished, or null (always null for Loss). */
	place: number | null
	onClick: (on: boolean) => void
}) {
	const look = on
		? loss
			? "border-highlight/60 bg-highlight/15 text-highlight"
			: "border-brand bg-brand text-black"
		: decided
			? "border-edge text-gray-400 hover:border-brand"
			: skipped
				? "border-dashed border-gray-700 hover:border-brand"
				: "border-edge bg-gray-900/60 text-gray-300 hover:border-brand"
	return (
		<button
			type="button"
			aria-pressed={on}
			aria-label={label}
			onClick={() => onClick(on)}
			className={`flex h-11 min-w-0 items-center justify-center gap-1 rounded-[9px] border text-xs font-bold transition sm:gap-1.5 sm:rounded-[10px] sm:text-[13px] ${look}`}
		>
			{on && !loss && (
				<span className="flex flex-col items-center leading-tight">
					<span className="flex items-center gap-1">
						<Check className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
						Won
					</span>
					{place !== null && <span className="text-[11px] font-semibold">{ordinal(place)}</span>}
				</span>
			)}
			{on && loss && (
				<>
					<X className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
					<span>Lost</span>
				</>
			)}
			{!on && place !== null && <span className="text-gray-200">{ordinal(place)}</span>}
			{!decided && !skipped && <span className="size-3 rounded-full border-[1.5px] border-gray-600 sm:size-3.5" aria-hidden="true" />}
			{skipped && <span className="h-0.5 w-2.5 rounded-full bg-gray-500 sm:w-3" aria-hidden="true" />}
		</button>
	)
}

/**
 * The ticket's note (`PvpRun.note`, 120 characters; notes/cm-runs-plan.md,
 * section 1). Saved when the field loses focus or on Enter, not per key: a
 * save is a PUT. Keyed by the saved note, so a save from elsewhere refills it.
 */
function NoteField({ note, label, onWrite }: { note: string; label: string; onWrite: (change: RunChange) => void }) {
	return (
		<label className="field-label flex flex-col gap-1.5">
			Note
			<input
				key={note}
				type="text"
				maxLength={120}
				defaultValue={note}
				aria-label={label}
				placeholder="Anything to remember about this ticket"
				onBlur={(blur) => {
					const next = blur.target.value.trim()
					if (next !== note) onWrite((current) => ({ ...current, note: next }))
				}}
				onKeyDown={(key) => {
					if (key.key === "Enter") key.currentTarget.blur()
				}}
				className="field max-sm:h-11"
			/>
		</label>
	)
}

/** Before any team exists and nothing is logged: one way forward, to My team. */
function NoTeamYet({ onOpenMyTeam, onMissed }: {
	onOpenMyTeam: () => void
	/** On the Finals: missing them needs no team. */
	onMissed?: () => void
}) {
	return (
		<div className="flex flex-col items-center gap-3.5 px-4 py-7 text-center sm:px-6">
			<span className="flex gap-2" aria-hidden="true">
				{[0, 1, 2].map((index) => (
					<span key={index} className="size-13 rounded-[10px] border-[1.5px] border-dashed border-gray-600" />
				))}
			</span>
			<h3 className="card-heading">Who's running this CM?</h3>
			<p className="max-w-100 text-sm leading-relaxed text-gray-300">
				Build your team in My Team first. After that, each ticket copies it in with one tap.
			</p>
			<button type="button" className={`btn-main ${TALL_BUTTON}`} onClick={onOpenMyTeam}>
				<Users aria-hidden="true" />
				Open My Team
			</button>
			{onMissed && <MissedButton onClick={onMissed} />}
		</div>
	)
}

// ── The Finals ───────────────────────────────────────────────────────────

function FinalsHeader({ event, constants, runs, carats }: { event: RaceEvent; constants: CalculationConstants; runs: PvpRun[]; carats: CaratContext | null }) {
	const run = findRun(runs, { stage: "final" })
	const earned = carats && finalsCarats(runs, carats)
	// The Finals start cm_finals_hours after the event does (cmDayAt's rule).
	const start = parseApiDate(event.start_date)
	const finalsDate = start ? formatDate(new Date(start.getTime() + constants.cm_finals_hours * 3_600_000).toISOString()) : ""
	const placement = run?.placement ?? null
	// Only the Open League is named, so the line stays short on a phone.
	const league = run?.finals_league === "open" ? ", Open League" : ""
	return (
		<CardHeader
			eyebrow={finalsDate ? `${finalsDate} · One race` : "One race"}
			title="Finals"
			score={placement ? ordinal(placement) : "–"}
			detail={placement ? (run?.finals_group ? `in Group ${run.finals_group}${league}` : "Group not set") : run?.missed_finals ? "Did not qualify" : "Not logged yet"}
			carats={earned && caratsText(earned.carats)}
			tickets={earned && finalsTicketsText(earned)}
		/>
	)
}

function TopHeader({ run }: { run: PvpRun | undefined }) {
	const placement = run?.placement ?? null
	return (
		<CardHeader
			eyebrow="Final bracket"
			title="Placement"
			score={placement ? ordinal(placement) : "–"}
			detail={placement ? "your placement" : "Not logged yet"}
		/>
	)
}

/**
 * The Top 96: the team entered, where the player finished, and a note. The
 * placement saves when the field loses focus or on Enter, like NoteField, and
 * a number the game can't give goes back to the saved one. Taking the team off
 * leaves the placement and note: LineupBlock's clear means the whole row on a
 * ticket, and nothing here is a ticket's.
 */
function TopBody({ run, choices, shared, onWrite }: {
	run: PvpRun | undefined
	choices: LineupChoice[]
	shared: Shared
	onWrite: (change: RunChange) => void
}) {
	const saved = run?.placement ?? null
	const save = (input: HTMLInputElement) => {
		const text = input.value.trim()
		const next = text === "" ? null : Number(text)
		if (next !== null && !(Number.isInteger(next) && next >= 1 && next <= LOH_MAX_PLACEMENT)) {
			input.value = saved === null ? "" : String(saved)
			toast.error(`A placement is 1 to ${LOH_MAX_PLACEMENT.toLocaleString("en-US")}.`)
			return
		}
		if (next !== saved) onWrite((current) => ({ ...current, placement: next }))
	}
	return (
		<div className="flex flex-col gap-4 px-3.5 pb-5 pt-4 sm:gap-5 sm:px-5 sm:pb-6 sm:pt-5">
			<p className="text-sm text-gray-200 sm:text-[15px]">Everyone in a League of Heroes gets a placement, Top 96 or not. Made the Top 96? Add the team you entered too.</p>
			{run && run.runners.length > 0 ? (
				<LineupBlock
					title="Top 96"
					eyebrow="Top 96"
					run={run}
					choices={choices}
					shared={shared}
					onWrite={(change) => onWrite((current) => change(current) ?? { ...current, runners: [] })}
				/>
			) : (
				choices.length > 0 && (
					<LineupStart
						question="Which team did you enter? It has to be one you registered."
						eyebrow="Top 96"
						choices={choices}
						shared={shared}
						onPick={(choice) => onWrite((current) => withLineup(current, choice))}
					/>
				)
			)}
			<label className="field-label flex w-40 flex-col gap-1.5">
				Your placement
				<input
					key={saved ?? "none"}
					type="number"
					inputMode="numeric"
					min={1}
					max={LOH_MAX_PLACEMENT}
					defaultValue={saved ?? ""}
					onBlur={(blur) => save(blur.target)}
					onKeyDown={(key) => {
						if (key.key === "Enter") key.currentTarget.blur()
					}}
					className="field max-sm:h-11"
				/>
			</label>
			<NoteField note={run?.note ?? ""} label="Note for your placement" onWrite={onWrite} />
		</div>
	)
}

/**
 * A row with no lineup yet (the Finals, the Top 96): the first choice in one
 * tap, or the whole list as cards. With `everyTeam`, a button per team, the
 * one run last first, as a ticket shows them (team board "CM Runs, Finals
 * Team select", 2026-11-17: the Finals offered only the last team). The Top 96
 * keeps one button: its choices are long "Same three as..." lines.
 */
function LineupStart({ question, eyebrow, choices, shared, onPick, everyTeam = false, after }: {
	question: string
	eyebrow: string
	choices: LineupChoice[]
	shared: Shared
	onPick: (choice: LineupChoice) => void
	everyTeam?: boolean
	/** Another way to answer, after the teams ("Did not qualify"). */
	after?: ReactNode
}) {
	const [picking, setPicking] = useState(false)
	const first = choices.at(0)
	const start = (choice: LineupChoice) => {
		setPicking(false)
		onPick(choice)
	}
	return (
		<>
			<div className="flex flex-col gap-3 sm:items-start sm:gap-3.5">
				<p className="text-sm text-gray-200 sm:text-[15px]">{question}</p>
				<span className="flex flex-col gap-2 sm:flex-row sm:flex-wrap">
					{first && (
						<button type="button" className={`btn-main ${TALL_BUTTON}`} onClick={() => start(first)}>
							<Repeat aria-hidden="true" />
							{startLabel(first)}
						</button>
					)}
					{everyTeam && choices.slice(1).map((choice) => (
						<button key={choice.key} type="button" className={TALL_BUTTON} onClick={() => start(choice)}>
							{startLabel(choice)}
						</button>
					))}
					<button type="button" className={TALL_BUTTON} aria-expanded={picking} onClick={() => setPicking((isOpen) => !isOpen)}>
						Pick a team
					</button>
					{after}
				</span>
			</div>
			{picking && <LineupPicker eyebrow={eyebrow} heading={question} choices={choices} shared={shared} onPick={start} />}
		</>
	)
}

/** The Finals the player never reached: no team needed, no race, 0 carats. */
function MissedButton({ onClick }: { onClick: () => void }) {
	return (
		<button type="button" className={TALL_BUTTON} onClick={onClick}>
			Did not qualify
		</button>
	)
}

/** "Your league": asked on the day card and in the Finals log, one answer. */
function LeagueChoice({ league, onWrite, inline }: { league: PvpFinalsLeague; onWrite: (change: RunChange) => void; inline?: boolean }) {
	return (
		<ChoiceGroup
			label="Your league"
			options={([["graded", "Graded"], ["open", "Open"]] as const).map(([key, name]) => ({ key, label: name, on: league === key }))}
			wide
			inline={inline}
			// A second tap on the chosen league clears it, as with the group.
			onPick={(picked) => onWrite((current) => ({ ...current, finals_league: (current.finals_league === picked ? "" : picked) as PvpFinalsLeague }))}
		/>
	)
}

function FinalsBody({ run, choices, shared, onWrite, onMissed }: {
	run: PvpRun | undefined
	choices: LineupChoice[]
	shared: Shared
	onWrite: (change: RunChange) => void
	onMissed: () => void
}) {
	// The Won by chips, open on the loss just logged (RaceGrid's rule).
	const [wonByOpen, setWonByOpen] = useState(false)
	if (run?.missed_finals) {
		return (
			<div className="px-3.5 py-5 sm:px-5 sm:py-7">
				{/* A lineup put on before stays with the row, so Undo brings it back. */}
				<button
					type="button"
					className={TALL_BUTTON}
					aria-label="Undo did not qualify"
					onClick={() => onWrite((current) => ({ ...current, missed_finals: false }))}
				>
					Undo
				</button>
			</div>
		)
	}
	if (!run || run.runners.length === 0) {
		return (
			<div className="px-3.5 pb-5.5 pt-5 sm:px-5 sm:pb-8 sm:pt-7">
				<LineupStart
					question="Who ran the Finals?"
					eyebrow="Finals"
					everyTeam
					choices={choices}
					shared={shared}
					onPick={(choice) => onWrite((current) => withLineup(current, choice))}
					after={<MissedButton onClick={onMissed} />}
				/>
			</div>
		)
	}

	const race = run.races.find((entry) => entry.race === 1)
	const columns: Array<number | null> = [...run.runners.map((runner) => runner.position), null]
	// One race, so no open race to pick: the strips show with the switch on,
	// or once a place is logged (decision 1).
	const placing = shared.logPlaces || (race?.places?.length ?? 0) > 0
	// A win is 1st place for the player, so a winner fills a blank placement.
	// Two different places: `placement` is the player's 1st to 3rd of the
	// three trainers, the strips each uma's 1st to 9th of the nine runners.
	const withPlacement = (next: PvpRunContent): PvpRunContent => {
		const winner = next.races.find((entry) => entry.race === 1)?.winner
		return { ...next, placement: typeof winner === "number" && next.placement === null ? 1 : next.placement }
	}
	const onResult = (column: number | null, on: boolean) => {
		setWonByOpen(!on && column === null)
		onWrite((current) => {
			if (on) return { ...current, races: setRace(current.races, 1, undefined) }
			// With places on, a winner tapped is her 1st, as on a ticket.
			if (placing && column !== null) return withPlacement(setPlace(current, 1, column, 1))
			return withPlacement({ ...current, races: setRace(current.races, 1, column) })
		})
	}
	const onPlace = (position: number, place: number | null) => {
		const change = (current: PvpRunContent) => withPlacement(setPlace(current, 1, position, place))
		const next = change(contentOf(run)).races.find((entry) => entry.race === 1)
		// The last of the three placed with no 1st: a loss, so ask who won it.
		if (!fullyPlaced(race, run.runners) && fullyPlaced(next, run.runners) && next?.winner === null) setWonByOpen(true)
		if (next?.winner !== null) setWonByOpen(false)
		onWrite(change)
	}
	const lostRace = race !== undefined && race.winner === null
	const midPlacing = (race?.places?.length ?? 0) > 0 && !fullyPlaced(race, run.runners)
	return (
		<div className="flex flex-col gap-4 px-3 pb-4.5 pt-3.5 sm:gap-5.5 sm:px-5 sm:pb-6 sm:pt-4.5">
			<LineupBlock title="Finals" eyebrow="Finals" run={run} choices={choices} shared={shared} onWrite={onWrite} />
			<div className="flex flex-col gap-4 sm:flex-row sm:flex-wrap sm:gap-7">
				<LeagueChoice league={run.finals_league ?? ""} onWrite={onWrite} />
				<ChoiceGroup
					label="Your group"
					options={(["A", "B"] as const).map((group) => ({ key: group, label: `Group ${group}`, on: run.finals_group === group }))}
					wide
					// A second tap on the chosen group clears it.
					onPick={(group) =>
						onWrite((current) => ({ ...current, finals_group: (current.finals_group === group ? "" : group) as PvpFinalsGroup }))
					}
				/>
				<ChoiceGroup
					label="Your placement"
					options={[1, 2, 3].map((place) => ({ key: String(place), label: ordinal(place), on: run.placement === place }))}
					onPick={(place) =>
						onWrite((current) => ({ ...current, placement: current.placement === Number(place) ? null : Number(place) }))
					}
				/>
			</div>
			<div className="flex flex-col gap-1.5 sm:gap-2" role="group" aria-label="Who won the Finals race">
				<span className="flex items-end justify-between gap-3">
					<span className="card-heading">Who Won the Race</span>
					<PlacesSwitch on={shared.logPlaces} onChange={shared.onLogPlaces} />
				</span>
				<div className="grid grid-cols-2 gap-1.5 sm:grid-cols-4">
					{columns.map((column) => {
						const runner = run.runners.find((candidate) => candidate.position === column)
						const uma = runner && shared.umasById.get(runner.uma)
						const on = race !== undefined && race.winner === column
						const loss = column === null
						const look = on
							? loss
								? "border-highlight/60 bg-highlight/15 text-highlight"
								: "border-brand bg-brand text-black"
							: race
								? "border-edge text-gray-300 hover:border-brand"
								: "border-edge bg-gray-900/60 text-gray-300 hover:border-brand"
						return (
							<button
								key={column ?? "loss"}
								type="button"
								aria-pressed={on}
								aria-label={`The Finals race: ${loss ? "Loss" : `${umaName(shared.umasById, runner)} won`}`}
								onClick={() => onResult(column, on)}
								className={`flex min-h-13 min-w-0 items-center gap-2 rounded-[10px] border px-2.5 py-1.5 text-left text-xs font-bold transition sm:min-h-14 sm:text-[13px] ${look}`}
							>
								{runner ? (
									<FramedUma
										src={uma?.portrait ?? uma?.image ?? null} layers={uma?.portrait_layers} small={uma?.portrait_layers_small}
										oshi={shared.oshiIds.has(runner.uma)}
										className="w-7.5 shrink-0 sm:w-8"
									/>
								) : (
									<span className="flex size-7.5 shrink-0 items-center justify-center rounded-[7px] border-[1.5px] border-dashed border-current sm:size-8 sm:rounded-lg">
										<X className="h-3.5 w-3.5" aria-hidden="true" />
									</span>
								)}
								<span className="flex min-w-0 flex-col">
									<span className="line-clamp-2">{loss ? "Loss" : umaName(shared.umasById, runner)}</span>
									{on && <span className="text-[11px] font-semibold">{loss ? "Lost" : "Won"}</span>}
								</span>
							</button>
						)
					})}
				</div>
				{lostRace && race && (wonByOpen || Boolean(race.lost_to) || !midPlacing) && (
					<WonBy
						label="The Finals race"
						entry={race}
						open={wonByOpen}
						onOpen={setWonByOpen}
						shared={shared}
						onPick={(uma) => onWrite((current) => setLostTo(current, 1, uma))}
					/>
				)}
				<ShowWinOffer event={shared.event} logged={shared.loggedWin} />
				<p className="mt-1 text-xs text-gray-400 sm:mt-1.5 sm:text-[13px]">
					One of yours winning means you placed 1st, so that fills in by itself.
				</p>
			</div>
			{placing && (
				<div className="flex flex-col gap-1.5 sm:gap-2">
					<span className="card-heading">Where Your Umas Finished, of Nine</span>
					<PlaceStrips label="The Finals race" entry={race} runners={run.runners} shared={shared} onPlace={onPlace} />
				</div>
			)}
			{/* A team put on every ticket at once lands here too, so a lineup doesn't mean they qualified. */}
			{isUnraced(run) && <span className="flex"><MissedButton onClick={onMissed} /></span>}
			<NoteField note={run.note} label="Note for the Finals" onWrite={onWrite} />
		</div>
	)
}

/**
 * "Show the win on your post", under a winner just tapped: only when the
 * player's gallery post for this CM has the same umas and styles and shows no
 * win yet. It can be pressed once the Finals' save is in, since the server
 * reads the win from there. Hiding it again is on the post itself.
 */
function ShowWinOffer({ event, logged: { win, saving } }: { event: RaceEvent; logged: Shared["loggedWin"] }) {
	const { post } = useMyTeamPost(refForRaceEvent(event), win !== null)
	if (!post || !canShowWin(post, win)) return null
	return (
		<ShowResultButton
			publicId={post.public_id}
			result="show_win"
			show
			saving={saving}
			className={`self-start ${TALL_BUTTON}`}
			onDone={() => toast.success("Your post shows the win.")}
		>
			Show the win on your post
		</ShowResultButton>
	)
}

/** A row of radio buttons; a tap on the chosen one clears it. */
function ChoiceGroup({ label, options, wide = false, inline = false, onPick }: {
	label: string
	options: Array<{ key: string; label: string; on: boolean }>
	/** Wider buttons (Graded / Open, Group A / Group B). */
	wide?: boolean
	/** The label beside smaller buttons, for the day card. On a phone the buttons keep to the right edge, so two groups line up. */
	inline?: boolean
	onPick: (key: string) => void
}) {
	const size = inline ? "min-w-22 max-sm:min-h-10" : `max-sm:min-h-11 ${wide ? "sm:min-w-26" : "sm:min-w-18"}`
	return (
		<div role="radiogroup" aria-label={label} className={inline ? "flex w-full items-center justify-between gap-3 sm:w-auto" : "flex flex-col gap-1.5 sm:gap-2"}>
			<span className="card-heading">{label}</span>
			<div className={`switch-tray ${inline ? "" : "grid sm:inline-flex sm:self-start"}`} style={{ gridTemplateColumns: `repeat(${options.length}, minmax(0, 1fr))` }}>
				{options.map((option) => (
					<button
						key={option.key}
						type="button"
						role="radio"
						aria-checked={option.on}
						onClick={() => onPick(option.key)}
						className={size}
					>
						{option.label}
					</button>
				))}
			</div>
		</div>
	)
}

// ── The totals ───────────────────────────────────────────────────────────

/** A LoH's best ticket by points, or an en dash before any race has all three placed. */
function bestPointsText(runs: PvpRun[]): string {
	const best = bestTicketPoints(runs)
	return best === null ? "–" : formatPoints(best)
}

/**
 * The phone's three numbers, over the tabs: the win rate, today's races (the
 * Finals once Round 2 has ended) and the current round's best ticket. The per-uma
 * bars stay in the Summary, which a phone shows under the day.
 */
function WinRateStrip({ event, runs, today, shape, carats }: { event: RaceEvent; runs: PvpRun[]; today: number | null; shape: RunShape; carats: CaratContext | null }) {
	const earned = carats && eventCarats(runs, carats).total
	const { total } = summarizeRuns(runsOf(runs, {}))
	const points = tallyPoints(runsOf(runs, {}))
	// Before Round 1 no day is today, so the middle cell shows Day 1, the day the view opens on.
	const shown = today === null ? null : Math.max(1, today)
	// A LoH has no today to show (utils/pvpRuns.ts), so that cell is its Top 96.
	const day = shown === null || !shape.rounds ? null : summarizeRuns(runsOf(runs, { day: shown })).total
	const final = findRun(runs, { stage: "final" })
	const round = shown === null ? 2 : roundOfDay(shown)
	const cell = "border-l border-edge pl-2.5"
	return (
		<section aria-label={shape.points ? "Points so far" : "Win rate so far"} className="card-panel flex flex-col gap-2.5 px-3.5 pb-3.5 pt-3 sm:hidden">
			<h2 className="section-heading">{splitEventName(event).title} So Far</h2>
			<dl className="grid grid-cols-[1.2fr_1fr_1fr] gap-2">
				{shape.points ? (
					<div>
						<dt className="num-label">Points</dt>
						<dd className="num-value"><Figure from="start" text={formatPoints(eventPoints(points))} /></dd>
						<dd className="mt-1 text-[11px] text-gray-400"><Figure from="start" text={perTicketText(points) ?? "Log places to count"} /></dd>
					</div>
				) : (
					<div>
						<dt className="num-label">Win rate</dt>
						<dd className="num-value"><Figure from="start" text={formatRate(total)} /></dd>
						<dd className="mt-1 text-[11px] text-gray-400"><Figure from="start" text={`${total.wins} of ${total.raced} races`} /></dd>
					</div>
				)}
				{day ? (
					<div className={cell}>
						<dt className="num-label">{today === CM_NOT_STARTED ? "Day 1" : "Today"}</dt>
						<dd className="num-value"><Figure from="start" text={day.raced ? `${day.wins}/${day.raced}` : "–"} /></dd>
						<dd className="mt-0.5 text-[11px] text-gray-400">races won</dd>
					</div>
				) : (
					<div className={cell}>
						<dt className="num-label">{shape.rounds ? "Finals" : "Placement"}</dt>
						<dd className="num-value">{final?.placement ? ordinal(final.placement) : "–"}</dd>
						<dd className="mt-0.5 text-[11px] text-gray-400">{shape.rounds ? finalsDetail(final, "One race") : "your placement"}</dd>
					</div>
				)}
				<div className={cell}>
					<dt className="num-label">{shape.rounds ? `Round ${round} best` : "Best"}</dt>
					<dd className="num-value"><Figure from="start" text={shape.points ? bestPointsText(runs) : bestText(runs, shape.rounds ? round : undefined)} /></dd>
					<dd className="mt-0.5 text-[11px] text-gray-400">{shape.points ? "points, one ticket" : "one ticket"}</dd>
				</div>
			</dl>
			<p className="flex flex-wrap justify-between gap-x-3 text-[11px] text-gray-400">
				<Figure from="start" text={ticketsText(ticketCounts(runs))} />
				{earned !== null && <Figure from="end" className="font-semibold text-gray-200" text={`${caratsText(earned)} earned`} />}
			</p>
		</section>
	)
}

/**
 * The side column: the win rate, tickets used, each round's best ticket and
 * the Finals; each uma (each veteran) with a bar; each day. On a phone only
 * the per-uma part shows: WinRateStrip carries the headline numbers.
 */
function Summary({ runs, event, shape, carats, umasById, oshiIds, veterans }: {
	runs: PvpRun[]
	event: RaceEvent
	shape: RunShape
	carats: CaratContext | null
	umasById: Map<number, CatalogueUma>
	oshiIds: ReadonlySet<number>
	veterans: TrainedUma[]
}) {
	const earned = carats && eventCarats(runs, carats)
	const known = earned?.payouts.flatMap((amount, index) => (amount === null ? [] : [index < shape.days ? `Day ${index + 1}` : "Finals"])) ?? []
	const dayRuns = runsOf(runs, {})
	const { total, unnamed, umas: tallies } = summarizeRuns(dayRuns)
	// A LoH's headline is points, not a win rate (notes/loh-places-plan.md).
	const points = tallyPoints(dayRuns)
	// Places and who beat you (notes/cm-runs-plan-2.md): over every logged race, the Finals included.
	// Places over the same day tickets as the win rates beside them ("Days 1
	// to 4. The Finals race counts on its own."): with the Finals in, a line
	// read "2 of 11 won" over "top 3 in 10 of 10". Beaten by is the whole
	// event, the Finals too: it answers "who beat me this CM".
	const places = placeTallies(dayRuns)
	const reasons = lossReasons(dayRuns)
	const beaten = beatenBy(runs)
	// A ticket with a lineup and nothing raced yet makes a "0 of 0" row: left out.
	const umas = tallies.filter((tally) => tally.raced > 0)
	const final = findRun(runs, { stage: "final" })
	// Each tally's style, from the runs it ran in (a tally is an uma and veteran, not a style).
	const styles = runStyles(dayRuns)
	const footnote = shape.rounds ? `Days 1 to ${shape.days}. The Finals race counts on its own.` : `All ${shape.days * shape.tickets} tickets.`
	return (
		<aside aria-label={shape.points ? "Your points" : "Your win rates"} className="card-panel min-w-0">
			<div className="hidden flex-col gap-3.5 border-b border-edge px-5 py-4.5 sm:flex">
				<h2 className="section-heading">{splitEventName(event).title} So Far</h2>
				{shape.points ? (
					<div className="flex items-end gap-3">
						<Figure className="font-display text-[56px] font-bold leading-[0.9] text-gray-50" text={formatPoints(eventPoints(points))} />
						<span className="flex flex-col gap-0.5 pb-0.5">
							<span className="text-sm font-semibold text-gray-200">points</span>
							<Figure from="start" className="text-[13px] text-gray-400" text={perTicketText(points) ?? "Log places to count them"} />
							<Figure from="start" className="text-[13px] text-gray-400" text={ticketsText(ticketCounts(runs))} />
						</span>
					</div>
				) : (
					<div className="flex items-end gap-3">
						<Figure className="font-display text-[56px] font-bold leading-[0.9] text-gray-50" text={formatRate(total)} />
						<span className="flex flex-col gap-0.5 pb-0.5">
							<span className="text-sm font-semibold text-gray-200">win rate</span>
							<Figure from="start" className="text-[13px] text-gray-400" text={`${total.wins} of ${total.raced} races`} />
							<Figure from="start" className="text-[13px] text-gray-400" text={ticketsText(ticketCounts(runs))} />
						</span>
					</div>
				)}
				{shape.rounds ? (
					<dl className="grid grid-cols-3 gap-2">
						<Stat label="Round 1 best" value={bestText(runs, 1)} />
						<Stat label="Round 2 best" value={bestText(runs, 2)} />
						<Stat
							label="Finals"
							value={final?.placement ? ordinal(final.placement) : "–"}
							detail={finalsDetail(final, "Not run yet")}
						/>
						{/* Names what it adds up while a day or the Finals is still missing. */}
						{earned && earned.total !== null && (
							<Stat
								label="Carats earned"
								value={earned.total.toLocaleString("en-US")}
								detail={known.length < earned.payouts.length ? known.join(", ") : undefined}
								className="col-span-3"
							/>
						)}
					</dl>
				) : (
					<dl className="grid grid-cols-2 gap-2">
						<Stat label="Best ticket" value={bestPointsText(runs)} detail="points" />
						<Stat label="Placement" value={final?.placement ? ordinal(final.placement) : "–"} detail={final?.placement ? undefined : "Not logged"} />
					</dl>
				)}
			</div>

			<div className="flex flex-col gap-3.5 p-3.5 sm:gap-4 sm:border-b sm:border-edge sm:px-5 sm:py-4.5">
				<h3 className="card-heading">By Uma</h3>
				{umas.length === 0 ? (
					<p className="text-[13px] text-gray-400">Log a race to see how each uma does.</p>
				) : (
					<ul className="flex flex-col gap-3.5 sm:gap-4">
						{umas.map((tally) => {
							const key = `${tally.uma}:${tally.trained_uma ?? ""}`
							const uma = umasById.get(tally.uma)
							const style = styles.get(key)
							// A LoH uma's headline is her points over the races she has a place in.
							const placed = places.get(key)
							return (
								<li key={key} className="flex items-center gap-2.5 sm:gap-3">
									<FramedUma
										src={uma?.portrait ?? uma?.image ?? null} layers={uma?.portrait_layers} small={uma?.portrait_layers_small}
										oshi={oshiIds.has(tally.uma)}
										hover={hoverCardProps("uma", tally.uma)}
										alt=""
										className="w-9.5 shrink-0 sm:w-10.5"
									/>
									<div className="flex min-w-0 flex-1 flex-col gap-1.25 sm:gap-1.5">
										<div className="flex items-baseline justify-between gap-2">
											<span className="truncate text-[13px] font-semibold text-gray-100 sm:text-sm" title={uma?.name}>
												{uma?.name ?? "Unknown uma"}
											</span>
											<Figure
												className="shrink-0 font-display text-base font-bold whitespace-nowrap text-gray-50 sm:text-[17px]"
												text={shape.points ? (placed ? `${formatPoints(placed.points)} pts` : "–") : umaRate(tally)}
											/>
										</div>
										<div className="flex justify-between gap-2 text-[11px] text-gray-400 sm:text-xs">
											<span className="flex min-w-0 items-center gap-1.5">
												{style && <StyleTag style={style} />}
												<VeteranLink
													veteran={veterans.find((veteran) => veteran.id === tally.trained_uma)}
													linked={tally.trained_uma !== null}
													hasVeterans={veteransOf(veterans, tally.uma).length > 0}
												/>
											</span>
											<Figure
												from="end"
												className="shrink-0"
												text={shape.points ? (placed ? perRaceText(placed) : "No places yet") : umaWins(tally)}
											/>
										</div>
										{placed && (
											<div className="text-[11px] text-gray-400 sm:text-xs">
												{placesText(placed)}
											</div>
										)}
										{/* From replays only: the game's reason, per race she lost (mock 04). Only
										    the reasons with a confirmed label count (utils/pvpRuns.ts), so a
										    runner whose codes are all unlabelled has no line. */}
										{(reasons.get(key)?.length ?? 0) > 0 && (
											<div className="text-[11px] text-gray-400 sm:text-xs">
												Why she lost:{" "}
												<span className="font-semibold text-gray-200">
													{reasons.get(key)?.map(({ label, count }) => `${label} ${count}`).join(", ")}
												</span>
											</div>
										)}
									</div>
								</li>
							)
						})}
						{unnamed.wins > 0 && (
							<li className="flex items-center gap-2.5 sm:gap-3">
								<NotSureSquare className="size-9.5 rounded-[8px] border-gray-500 sm:size-10.5" />
								<div className="flex min-w-0 flex-1 flex-col gap-1.25 sm:gap-1.5">
									<div className="flex items-baseline justify-between gap-2">
										<span className="text-[13px] font-semibold text-gray-100 sm:text-sm">Not sure who</span>
										<Figure className="shrink-0 font-display text-base font-bold text-gray-50 sm:text-[17px]" text={formatRate(unnamed)} />
									</div>
									<Figure from="end" className="self-end text-[11px] text-gray-400 sm:text-xs" text={`${unnamed.wins} of ${unnamed.raced} won`} />
								</div>
							</li>
						)}
					</ul>
				)}
				<p className="border-t border-edge pt-2.5 text-[11px] text-gray-400 sm:hidden">{footnote}</p>
			</div>

			{beaten.named > 0 && (
				<div className="flex flex-col gap-2.5 border-t border-edge p-3.5 sm:px-5 sm:py-4.5">
					<h3 className="card-heading">Beaten By</h3>
					<ul className="flex flex-col gap-2">
						{beaten.umas.slice(0, 5).map(({ uma: id, losses }) => {
							const uma = umasById.get(id)
							return (
								<li key={id} className="flex items-center gap-2.5">
									<FramedUma src={uma?.portrait ?? uma?.image ?? null} layers={uma?.portrait_layers} small={uma?.portrait_layers_small} oshi={oshiIds.has(id)} hover={hoverCardProps("uma", id)} alt="" className="w-8 shrink-0" />
									<span className="min-w-0 flex-1 truncate text-[13px] text-gray-100" title={uma?.name}>{uma?.name ?? "Unknown uma"}</span>
									<span className="shrink-0 text-xs text-gray-400">{`${losses} of ${beaten.named} named losses`}</span>
								</li>
							)
						})}
					</ul>
				</div>
			)}

			<div className="hidden flex-col gap-3 px-5 py-4.5 sm:flex">
				<h3 className="card-heading">{shape.rounds ? "By Day" : "By Tickets"}</h3>
				<div className={`grid gap-2 ${shape.rounds ? "grid-cols-4" : "grid-cols-3"}`}>
					{Array.from({ length: shape.days }, (_, index) => {
						const day = index + 1
						const tally = summarizeRuns(runsOf(runs, { day })).total
						const dayPoints = tallyPoints(runsOf(runs, { day }))
						return (
							// Little room at the sides: "100%" fills a quarter of the panel in the widest font.
							<div key={day} className="num-tile px-1.5 py-1.5">
								<div className="num-label">{shape.rounds ? `Day ${day}` : ticketRange(day, shape)}</div>
								{shape.points ? (
									<>
										<div className={`num-value ${dayPoints.scored ? "" : "text-gray-400"}`}><Figure from="start" text={pointsText(dayPoints)} /></div>
										<div className="text-[11px] text-gray-400">{dayPoints.scored ? "points" : tally.raced ? "No places yet" : "Not started"}</div>
									</>
								) : (
									<>
										<div className={`num-value ${tally.raced ? "" : "text-gray-400"}`}><Figure from="start" text={formatRate(tally)} /></div>
										<div className="text-[11px] text-gray-400"><Figure from="start" text={tally.raced ? `${tally.wins} of ${tally.raced}` : "Not started"} /></div>
										{tally.raced > 0 && earned && earned.payouts[index] !== null && (
											<div className="text-[11px] font-semibold text-gray-200">{caratsText(earned.payouts[index])}</div>
										)}
									</>
								)}
							</div>
						)
					})}
				</div>
				<p className="text-xs text-gray-400">{footnote}</p>
			</div>
		</aside>
	)
}

/**
 * A summary row's veteran: her label or memo and her grade and score
 * ("A+ 13,815"; utils/veteranGrade.ts), stats in the tooltip, linked to her on the
 * Collection page, which scrolls to and rings her (`?veteran=`). A linked
 * veteran since deleted reads as such. A runner with none says so only when
 * the account has a veteran of that uma to pick.
 */
function VeteranLink({ veteran, linked, hasVeterans }: { veteran: TrainedUma | undefined; linked: boolean; hasVeterans: boolean }) {
	if (!linked) return hasVeterans ? <span className="truncate">No veteran picked</span> : null
	if (!veteran) return <span className="truncate text-gray-500">(a deleted veteran)</span>
	return (
		<Link
			to={`/app/collection?veteran=${veteran.id}`}
			className="truncate font-bold text-brand hover:text-brand/75"
			title={statsTitle(veteran)}
		>
			{veteranText(veteran)}
		</Link>
	)
}

/**
 * A number a race changes: it rolls then, with every other one in view
 * (motion/pvp/logRace.ts). `from`: the side it stands on, for the old number to
 * stand there too until it turns. The `{null}` is the number roller's (motion/roll.ts).
 */
function Figure({ text, from, className }: { text: string; from?: "start" | "end"; className?: string }) {
	return <span data-figure={from ?? ""} className={className}>{text}{null}</span>
}

function Stat({ label, value, detail, className = "" }: { label: string; value: string; detail?: string; className?: string }) {
	return (
		<div className={`num-tile px-2.5 py-2 ${className}`}>
			<dt className="num-label">{label}</dt>
			<dd className="num-value"><Figure from="start" text={value} /></dd>
			{detail && <dd className="text-[11px] text-gray-400">{detail}</dd>}
		</div>
	)
}

function Notice({ children }: { children: ReactNode }) {
	return <p className="card-panel p-4 text-sm text-gray-300">{children}</p>
}
