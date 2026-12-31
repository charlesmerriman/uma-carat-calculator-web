/**
 * The CM Runs view's pure helpers: slots, the day a CM is on, lineups, and
 * win rates. No React, no fetches, so every rule here has a plain test
 * (src/__tests__/pvpRuns.test.ts).
 *
 * THE COUNTING RULES
 * ------------------
 * A race is won when one of the player's three finishes first, so it has ONE
 * winner at most and an uma's wins add up to the team's. A race with no row
 * has not been run and counts nowhere; a race with a null winner is a loss
 * and counts in the denominator. Worked example, one ticket:
 *
 *   races   Oguri, Loss, Oguri, Maruzensky, (not run yet)
 *   ticket  3 wins of 4 run = 75%
 *   Oguri   2 of 4 = 50%, Maruzensky 1 of 4 = 25%, Gold Ship 0 of 4
 *
 * Each uma is measured against every race she ran in, won by anyone or lost.
 * Two different veterans of one uma are two rows (owner, 2026-10-26): a tally
 * is per uma AND veteran, and a runner with no veteran linked is her own row.
 *
 * A WIN NOBODY WAS NAMED FOR (notes/runs-without-winners-plan.md)
 * --------------------------------------------------------------
 * On a CM ticket `winner` may be WINNER_NOT_SAID: one of theirs won, and the
 * player doesn't remember who. The ticket, day, event, best ticket and carats
 * only ask "won or lost", so they are exact. For the umas there are two rules:
 *
 *   beside a "Not sure who" row  every race counts, and that row holds the wins
 *                                nobody was named for, so the rows still add up
 *                                to the team's (By Uma, CM History, the picture)
 *   with no such row             the whole ticket is left out (namesEveryWin):
 *                                By Veteran, and the API's Rankings and win
 *                                rates on a gallery post
 *
 * An uma with no named win on tickets that have such wins shows a dash and
 * never 0% (umaRate): nobody knows she didn't win. The worked example is in
 * src/test/unnamedWins.ts.
 *
 * SKIPPED TICKETS (owner, 2026-10-26)
 * -----------------------------------
 * A ticket's `skipped` flag is the player saying the races it does not list
 * never ran: none listed = the ticket went unused, some = they stopped after
 * those. It changes no win rate (an unlisted race was never counted) and only
 * the player sets it: a past day's empty ticket may just not be typed in yet,
 * so the view offers "Mark the rest skipped" and never assumes it. Logging a
 * race the ticket did not list takes the skip back (logRace): it ran after all.
 *
 * The limits mirror the API (models/pvp_run.py): a CM is 4 days of 4 tickets
 * of 5 races, Round 1 days 1-2 and Round 2 days 3-4, then one final race. A
 * League of Heroes is 30 tickets of 5 races with no rounds, then the Top 96:
 * the team the player entered, one they registered, and a placement they type
 * in, with no race (the two brackets are only watched; our game-data expert, 2026-10-30).
 * Every player gets a placement, not only the Top 96, so it runs 1 to
 * LOH_MAX_PLACEMENT (our game-data expert, 2026-11-25).
 *
 * A LoH TICKET ISN'T TIED TO A DAY. Five arrive each day, but a player can hold
 * up to ten and race them later (our game-data expert, 2026-10-30), so a ticket logged
 * under "day" 2 may have run on day 3. The API still stores them as days 1-6 of
 * 5 (`PVP_RUN_DAYS`), and here that is only a way to group them: the view says
 * "Tickets 6-10" and "Ticket 7", never a day, and nothing is called today or
 * over until the whole event is. RunShape is the one place the two differ.
 *
 * A LoH RACE IS SCORED, NOT WON (our game-data expert, 2026-11-25; notes/loh-places-plan.md).
 * Twelve run (your three, the opponent's three and six NPCs) and each of yours
 * earns points by where she finished (LOH_PLACE_POINTS). A race's points are
 * your three's added up, once all three have a place; a ticket's are its
 * races'. They're worked out here from the stored places and never saved, so
 * a balance change is one edit to the table. `winner` keeps its meaning, "one
 * of yours finished 1st", so the place rules are a CM's; only the view swaps
 * the win rate for points. Worked example, one race:
 *
 *   places  Oguri 4th, Maruzensky 1st, Gold Ship 11th
 *   points  30 + 100 + 10 = 140
 */

import { parseApiDate } from "./dateFormat"
import { refForRaceEvent } from "./pvpEvent"
import type { CalculationConstants, RaceEvent } from "../types"
import type { PvpRun, PvpRunContent, PvpRunRace, PvpRunRunner, PvpRunSlot } from "../types/pvpRun"
import type { MemberStyle, PvpTeamMember } from "../types/pvpTeam"

export const CM_RUN_DAYS = 4
export const CM_RUN_TICKETS = 4
export const RUN_RACES = 5
/** Round 1 is days 1-2, Round 2 days 3-4. */
export const CM_DAYS_PER_ROUND = 2
/** The highest LoH placement the API takes (PVP_LOH_MAX_PLACEMENT): a ceiling, not a field size. */
export const LOH_MAX_PLACEMENT = 1_000_000

/**
 * What an event kind's runs look like. `rounds`: a CM's two rounds and its one
 * final race. `places`: runners in a race, so a place is 1st to this (the
 * API's PVP_RACE_RUNNERS). `points`: a race is scored by LOH_PLACE_POINTS, and
 * the view shows points where a CM shows a win rate.
 */
export interface RunShape {
	days: number
	tickets: number
	rounds: boolean
	places: number
	points: boolean
}
export const CM_SHAPE: RunShape = { days: CM_RUN_DAYS, tickets: CM_RUN_TICKETS, rounds: true, places: 9, points: false }
export const LOH_SHAPE: RunShape = { days: 6, tickets: 5, rounds: false, places: 12, points: true }

export function runShape(event: Pick<RaceEvent, "event_type">): RunShape {
	return event.event_type === "champions_meeting" ? CM_SHAPE : LOH_SHAPE
}

/**
 * A race's `winner` when one of the player's umas won and they didn't say which
 * (the API's PVP_WINNER_NOT_SAID). Never a spot: whatever looks the winner up
 * among the runners asks for this first.
 */
export const WINNER_NOT_SAID = 9

/** Whether every race won on the ticket says who won it. */
export function namesEveryWin(run: Pick<PvpRun, "races">): boolean {
	return run.races.every((race) => race.winner !== WINNER_NOT_SAID)
}

const DAY_MS = 86_400_000

export function slotOf(run: PvpRun): PvpRunSlot {
	return run.stage === "final" ? { stage: "final" } : { stage: "day", day: run.day ?? 0, ticket: run.ticket ?? 0 }
}

export function sameSlot(a: PvpRunSlot, b: PvpRunSlot): boolean {
	if (a.stage === "final" || b.stage === "final") return a.stage === b.stage
	return a.day === b.day && a.ticket === b.ticket
}

export function findRun(runs: PvpRun[], slot: PvpRunSlot): PvpRun | undefined {
	return runs.find((run) => sameSlot(slotOf(run), slot))
}

/** "Round 1" for days 1-2, "Round 2" for days 3-4. */
export function roundOfDay(day: number): number {
	return Math.ceil(day / CM_DAYS_PER_ROUND)
}

/**
 * cmDayAt's answer before Round 1 starts: no day is today and none is over.
 * The view still opens on Day 1 (Math.max(1, today)).
 */
export const CM_NOT_STARTED = 0

/**
 * The CM day `now` falls on: 1 from the start date, a new day every 24 hours.
 * Days count from the event's own start time, which is how the game's rounds
 * are spaced (Round 2 is `cm_round_two_hours` = 48 in, and runs two days).
 *
 * The race days have quiet time on both sides, and neither is a day:
 *
 *   before the start     CM_NOT_STARTED. The start date is Round 1, and
 *                        registration opens three days earlier
 *                        (`cm_registration_opens_hours`). Holding at 1 there
 *                        badged Day 1 "Today" the moment CM 21's registration
 *                        post went out (2026-10-28).
 *   after Round 2 ends   null, so every day is over and the view opens on the
 *                        Finals. Round 2 ends 96 hours in, and the Finals are
 *                        a day later (`cm_finals_hours` = 120); finals
 *                        registration fills the gap. Holding at 4 called Day 4
 *                        "Today" all through it (owner, 2026-10-28).
 *
 * Worked through CM 21 (start 2026-10-31 22:00 UTC): Oct 30 is 0, Nov 1 21:59
 * is 1, Nov 4 21:59 is 4, Nov 4 22:00 onward is null.
 */
export function cmDayAt(event: RaceEvent, constants: CalculationConstants, now: Date): number | null {
	const start = parseApiDate(event.start_date)
	if (!start) return 1
	const elapsed = now.getTime() - start.getTime()
	if (elapsed < 0) return CM_NOT_STARTED
	const roundTwoEnds = constants.cm_round_two_hours * 3_600_000 + CM_DAYS_PER_ROUND * DAY_MS
	if (elapsed >= roundTwoEnds) return null
	return Math.min(CM_RUN_DAYS, Math.floor(elapsed / DAY_MS) + 1)
}

/**
 * The event day `now` falls on, for either kind. A LoH has no round times yet
 * (its `loh_*` constants are unset until known), so it counts 24 hours a day
 * from its start date, like a CM, and is over after day 6.
 */
export function runDayAt(event: RaceEvent, constants: CalculationConstants, now: Date, shape: RunShape): number | null {
	if (shape.rounds) return cmDayAt(event, constants, now)
	const start = parseApiDate(event.start_date)
	if (!start) return 1
	const elapsed = now.getTime() - start.getTime()
	if (elapsed < 0) return CM_NOT_STARTED
	// 1 for the whole event: only "not started", "running" and "over" mean
	// anything, since a saved ticket can run on any later day.
	return elapsed >= shape.days * DAY_MS ? null : 1
}

/** A ticket's number on screen: 1 to 4 a day in a CM, 1 to 30 straight through a LoH. */
export function ticketNumber(day: number, ticket: number, shape: RunShape): number {
	return shape.rounds ? ticket : (day - 1) * shape.tickets + ticket
}

/** What a tab of tickets is called: "Day 2", or "Tickets 6-10" in a LoH. */
export function dayLabel(day: number, shape: RunShape): string {
	return shape.rounds ? `Day ${day}` : `Tickets ${ticketRange(day, shape)}`
}

/** "6-10": a LoH tab's tickets. */
export function ticketRange(day: number, shape: RunShape): string {
	return `${ticketNumber(day, 1, shape)}-${ticketNumber(day, shape.tickets, shape)}`
}

/**
 * The tab the view opens on. A CM opens on the day it's on. A LoH opens on the
 * first tickets with anything left to log, because the clock can't say which
 * ticket a player is on. Both open on the Finals or the Top 96 once it's over.
 */
export function openingTab(runs: PvpRun[], today: number | null, shape: RunShape): number | "final" {
	if (today === null) return "final"
	if (shape.rounds) return Math.max(1, today)
	for (let day = 1; day <= shape.days; day++) {
		for (let ticket = 1; ticket <= shape.tickets; ticket++) {
			const state = ticketState(findRun(runs, { stage: "day", day, ticket }))
			if (state === "unlogged" || state === "started") return day
		}
	}
	return "final"
}

/** A team's members as a ticket's lineup: the uma, style, debuffer flag and veteran per spot, no deck. */
export function lineupFromTeam(members: PvpTeamMember[]): PvpRunRunner[] {
	return [...members]
		.sort((a, b) => a.position - b.position)
		.map(({ position, uma, style, is_debuffer, trained_uma }) => ({
			position,
			uma,
			style,
			is_debuffer: is_debuffer ?? false,
			trained_uma: trained_uma ?? null,
		}))
}

/**
 * The tickets that show each different lineup logged on the days, latest
 * first: the teams a player registered, which is what a LoH's Top 96 allows
 * (our game-data expert, 2026-10-30).
 */
export function registeredLineups(runs: PvpRun[]): PvpRun[] {
	const found: PvpRun[] = []
	const latestFirst = runs
		.filter((run) => run.stage === "day" && run.runners.length > 0)
		.sort((a, b) => (b.day ?? 0) - (a.day ?? 0) || (b.ticket ?? 0) - (a.ticket ?? 0))
	for (const run of latestFirst) {
		if (!found.some((kept) => sameLineup(kept.runners, run.runners))) found.push(run)
	}
	return found
}

/** Two lineups with the same uma, style, debuffer flag and veteran in every spot (the API's lineup entry). */
export function sameLineup(a: PvpRunRunner[], b: PvpRunRunner[]): boolean {
	if (a.length !== b.length) return false
	const sorted = (lineup: PvpRunRunner[]) => [...lineup].sort((x, y) => x.position - y.position)
	const left = sorted(a)
	const right = sorted(b)
	return left.every((runner, index) => {
		const other = right[index]
		return (
			runner.position === other.position &&
			runner.uma === other.uma &&
			runner.style === other.style &&
			(runner.is_debuffer ?? false) === (other.is_debuffer ?? false) &&
			(runner.trained_uma ?? null) === (other.trained_uma ?? null)
		)
	})
}

/**
 * The same umas in the same styles, in any order: what "same team" means for a
 * Finals win on a gallery post (backend gallery_wins.same_lineup). Looser than
 * sameLineup on purpose: a run holds no cards, and a changed spot, veteran or
 * debuffer mark is still the team that won. Counted, not just found: a team may
 * hold a stand-in twice.
 */
export function sameUmasAndStyles(a: Array<Pick<PvpRunRunner, "uma" | "style">>, b: Array<Pick<PvpRunRunner, "uma" | "style">>): boolean {
	const key = (lineup: typeof a) => lineup.map(({ uma, style }) => `${uma}:${style}`).sort().join(",")
	return key(a) === key(b)
}

/**
 * Whether a logged race of the event, a ticket's or the Finals', was run by
 * these umas in these styles: what win rates on a gallery post need (backend
 * gallery_wins.run_record). A lost race counts; a lineup with no race doesn't,
 * nor does a ticket with a win nobody was named for.
 */
export function hasRaced(runs: PvpRun[], lineup: Array<Pick<PvpRunRunner, "uma" | "style">>): boolean {
	return runs.some((run) => run.races.length > 0 && namesEveryWin(run) && sameUmasAndStyles(run.runners, lineup))
}

/** A Champions Meeting Finals won by one of the player's umas. */
export interface FinalsWin {
	/** Who won: the catalogue id. */
	uma: number
	/** Null when the player didn't log their group. */
	group: "A" | "B" | null
	/** The team that raced. */
	lineup: Array<Pick<PvpRunRunner, "uma" | "style">>
}

/**
 * The Finals win in an event's runs, or null (backend gallery_wins.finals_win).
 * A placement of 2nd or 3rd beside a winner contradicts it, so that is no win;
 * a blank one is fine. A League of Heroes placement has no race, so never one.
 */
export function finalsWin(runs: PvpRun[]): FinalsWin | null {
	const final = findRun(runs, { stage: "final" })
	if (!final || (final.placement !== null && final.placement !== 1)) return null
	const winner = final.races.find((entry) => entry.race === 1)?.winner
	const runner = final.runners.find((entry) => entry.position === winner)
	return runner ? { uma: runner.uma, group: final.finals_group || null, lineup: final.runners } : null
}

/**
 * Whether a CM's Finals have started (backend gallery_wins.finals_begun): its
 * start plus `cm_finals_hours`. A predicted or missing start answers no.
 */
export function finalsBegun(event: Pick<RaceEvent, "start_date" | "is_predicted">, constants: CalculationConstants, now: Date): boolean {
	const start = event.is_predicted ? null : parseApiDate(event.start_date)
	return start !== null && now.getTime() >= start.getTime() + constants.cm_finals_hours * 3_600_000
}

/**
 * The ticket a new one copies its lineup from: the latest earlier ticket with
 * one (players usually run the same three all day), else null, and the view
 * offers the event's teams. Returned whole so the view can name it ("Same
 * three as Day 1, Ticket 4"). The final asks with day 5, ticket 1.
 */
export function previousRun(runs: PvpRun[], day: number, ticket: number): PvpRun | null {
	const earlier = runs
		.filter((run) => run.stage === "day" && run.runners.length > 0)
		.filter((run) => (run.day ?? 0) < day || ((run.day ?? 0) === day && (run.ticket ?? 0) < ticket))
		.sort((a, b) => (a.day ?? 0) - (b.day ?? 0) || (a.ticket ?? 0) - (b.ticket ?? 0))
	return earlier.at(-1) ?? null
}

/** An empty ticket's content: a lineup and nothing else. */
export function emptyContent(runners: PvpRunRunner[] = []): PvpRunContent {
	return {
		runners, races: [], finals_group: "", finals_league: "", round_two_group: "", missed_finals: false,
		placement: null, note: "", skipped: false, team: null,
	}
}

/** A run's content, the part a PUT sends. */
export function contentOf(run: PvpRun): PvpRunContent {
	const { runners, races, finals_group, placement, note, skipped, team } = run
	return { runners, races, finals_group, ...eventAnswers(run), placement, note, skipped, team: team ?? null }
}

/**
 * What the player said about the whole Champions Meeting, which its final's
 * row holds: the league, the Round 2 group and "did not qualify". Blank from
 * an API older than a field, and always blank on a ticket or a LoH.
 */
function eventAnswers(content: PvpRunContent) {
	return {
		finals_league: content.finals_league ?? "",
		round_two_group: content.round_two_group ?? "",
		missed_finals: content.missed_finals ?? false,
	}
}

/**
 * What a slot holds once cleared: nothing, except that a final keeps the
 * player's answers (backend pvp_runs._clear_slot). The screen has to agree, or
 * the league would look unsaid and the next save would blank it for real.
 */
export function clearedContent(current: PvpRunContent): PvpRunContent | null {
	const answers = eventAnswers(current)
	return Object.values(answers).some(Boolean) ? { ...emptyContent(), ...answers } : null
}

/**
 * A slot put back to what it held before a bulk change (null: nothing), with
 * the answers as they are now: one given since isn't part of what is undone.
 */
export function restoredContent(before: PvpRunContent | null, current: PvpRunContent): PvpRunContent | null {
	return before && { ...before, ...eventAnswers(current) }
}

/**
 * The races with race `race` set to `winner`: a spot, WINNER_NOT_SAID, `null` for a loss, or
 * `undefined` to mark it not run (the row goes). Kept in race order.
 */
export function setRace(races: PvpRunRace[], race: number, winner: number | null | undefined): PvpRunRace[] {
	const others = races.filter((entry) => entry.race !== race)
	const old = races.find((entry) => entry.race === race)
	const next = winner === undefined ? others : [...others, coherentRace({ ...old, race, winner })]
	return next.sort((a, b) => a.race - b.race)
}

/**
 * A race kept coherent with its winner (notes/cm-runs-plan-2.md): a win
 * drops another runner's 1st and its own place unless it is 1st, a loss (and a
 * win nobody was named for) drops any 1st, and only a loss keeps a Won by. A field the race never had
 * stays left out: the server keeps what it stores for a field a PUT leaves
 * out, so a key is only sent once this client knows it.
 */
function coherentRace(entry: PvpRunRace): PvpRunRace {
	const { winner } = entry
	const loss = winner === null
	const next: PvpRunRace = { race: entry.race, winner }
	if (entry.places !== undefined) {
		next.places = entry.places.filter((place) =>
			loss ? place.place !== 1 : place.position === winner ? place.place === 1 : place.place !== 1
		)
	}
	if (entry.lost_to !== undefined) next.lost_to = loss ? entry.lost_to : null
	if (entry.lost_to_style !== undefined) next.lost_to_style = loss ? entry.lost_to_style : ""
	return next
}

/** Where the uma in `position` finished race `race`, or null. */
export function placeOf(entry: PvpRunRace | undefined, position: number): number | null {
	return entry?.places?.find((place) => place.position === position)?.place ?? null
}

/**
 * The ticket with one runner's place in a race set (or cleared with null).
 * With places on, the places are the input (the plan's decision 7): 1st makes
 * her the winner; a place for a race not logged yet logs it as a loss until
 * one of yours is 1st; taking 1st away from the winner makes it a loss, and so
 * does placing all of them with no 1st on a win nobody was named for. A place
 * another of yours held moves to this one.
 */
export function setPlace(content: PvpRunContent, race: number, position: number, place: number | null): PvpRunContent {
	const entry = content.races.find((candidate) => candidate.race === race)
	const places = (entry?.places ?? []).filter((candidate) => candidate.position !== position && candidate.place !== place)
	if (place !== null) places.push({ position, place, loss_reason: "" })
	places.sort((a, b) => a.position - b.position)
	const first = places.find((candidate) => candidate.place === 1)?.position
	const noneFirst = entry?.winner === position || (entry?.winner === WINNER_NOT_SAID && places.length >= content.runners.length)
	const winner = first !== undefined ? first : noneFirst ? null : (entry?.winner ?? null)
	const next = coherentRace({ ...entry, race, winner, places })
	const added = entry === undefined
	const races = [...content.races.filter((candidate) => candidate.race !== race), next].sort((a, b) => a.race - b.race)
	return { ...content, races, skipped: content.skipped && !added }
}

/** The ticket with the uma that won a lost race set, or cleared with null. Only a loss has one. */
export function setLostTo(content: PvpRunContent, race: number, uma: number | null): PvpRunContent {
	return {
		...content,
		races: content.races.map((entry) => (entry.race === race && entry.winner === null ? { ...entry, lost_to: uma } : entry)),
	}
}

/**
 * A League of Heroes uma's points by where she finished: 1st 100, 2nd 60, 3rd
 * 40, 4th 30, 5th 20, and 6th to 12th all LOH_POINTS_PAST_FIFTH. The JP table
 * (our game-data expert, via the Suppenpen wiki, 2026-11-25); check it again when LoH
 * reaches Global. Never stored: every total is worked out from the places.
 */
export const LOH_PLACE_POINTS = [100, 60, 40, 30, 20] as const
export const LOH_POINTS_PAST_FIFTH = 10

export function placePoints(place: number): number {
	return LOH_PLACE_POINTS[place - 1] ?? LOH_POINTS_PAST_FIFTH
}

/** A race's points: its runners' added up once every one has a place, else null. */
export function racePoints(entry: PvpRunRace | undefined, runners: Array<Pick<PvpRunRunner, "position">>): number | null {
	if (!entry || !fullyPlaced(entry, runners)) return null
	return runners.reduce((sum, runner) => sum + placePoints(placeOf(entry, runner.position) ?? 0), 0)
}

/** Points over some tickets: the sum, and how many races and tickets it came from. */
export interface PointsTally {
	points: number
	/** Races with all three placed: the only ones with points. */
	scored: number
	/** Tickets with at least one scored race, for "points per ticket". */
	tickets: number
}

export function tallyPoints(runs: Array<Pick<PvpRun, "races" | "runners">>): PointsTally {
	const tally: PointsTally = { points: 0, scored: 0, tickets: 0 }
	for (const run of runs) {
		let any = false
		for (const race of run.races) {
			const points = racePoints(race, run.runners)
			if (points === null) continue
			tally.points += points
			tally.scored += 1
			any = true
		}
		if (any) tally.tickets += 1
	}
	return tally
}

/**
 * The points every League of Heroes player holds before spending a ticket
 * (our game-data expert, 2026-11-25), so an empty run reads 4,000, not 0. It counts only in
 * the event's total (eventPoints): a ticket's, a day's and an uma's points stay
 * what her races earned.
 */
export const LOH_STARTING_POINTS = 4000

/** The event's running total: the starting points plus every scored race. */
export function eventPoints(tally: PointsTally): number {
	return LOH_STARTING_POINTS + tally.points
}

/** "1,240": points read with a thousands comma. */
export function formatPoints(points: number): string {
	return points.toLocaleString("en-US")
}

/** Some tickets' points, or an en dash before any race has all three placed. */
export function pointsText(tally: PointsTally): string {
	return tally.scored ? formatPoints(tally.points) : "–"
}

/** "220 per ticket" over the tickets with points, or null before any. */
export function perTicketText(points: PointsTally): string | null {
	return points.tickets ? `${formatPoints(Math.round(points.points / points.tickets))} per ticket` : null
}

/** "41 a race": an uma's points over the races she has a place in. */
export function perRaceText({ points, placed }: Pick<PlaceTally, "points" | "placed">): string {
	return `${formatPoints(Math.round(points / placed))} a race`
}

/** A LoH's best ticket by points, or null before any race has all three placed. */
export function bestTicketPoints(runs: PvpRun[]): number | null {
	const scored = runsOf(runs, {}).map((run) => tallyPoints([run])).filter((tally) => tally.scored > 0)
	return scored.length ? Math.max(...scored.map((tally) => tally.points)) : null
}

/** An uma's (and veteran's) places over the races she has one in. */
export interface PlaceTally {
	uma: number
	trained_uma: number | null
	placed: number
	/** The sum of her places, for the average. */
	total: number
	/** Races she finished 1st to 3rd. */
	top3: number
	/** Her League of Heroes points over those races (placePoints). */
	points: number
}

/** Each uma and veteran's places, keyed `uma:veteran` like the win tallies. Only races with a place count. */
export function placeTallies(runs: Array<Pick<PvpRun, "races" | "runners">>): Map<string, PlaceTally> {
	const tallies = new Map<string, PlaceTally>()
	for (const run of runs) {
		for (const race of run.races) {
			for (const place of race.places ?? []) {
				const runner = run.runners.find((candidate) => candidate.position === place.position)
				if (!runner) continue
				const key = `${runner.uma}:${runner.trained_uma ?? ""}`
				const tally = tallies.get(key) ?? { uma: runner.uma, trained_uma: runner.trained_uma ?? null, placed: 0, total: 0, top3: 0, points: 0 }
				tally.placed += 1
				tally.total += place.place
				tally.points += placePoints(place.place)
				if (place.place <= 3) tally.top3 += 1
				tallies.set(key, tally)
			}
		}
	}
	return tallies
}

/**
 * Where a race sits in the event, for "most recent": day, then ticket, then
 * race, with the Finals after every day. A run's `updated_at` can't say it:
 * two losses on one ticket share it, and a note edit moves it.
 */
function raceOrder(run: Pick<PvpRun, "stage" | "day" | "ticket">, race: number): number {
	const day = run.stage === "final" ? CM_RUN_DAYS + 1 : (run.day ?? 0)
	// Up to 30 tickets in a LoH tab set and 5 races a ticket: 100s and 1000s keep them apart.
	return day * 10_000 + (run.ticket ?? 0) * 100 + race
}

/**
 * The game's loss reasons in words, only where someone has checked the game
 * means the same (notes/cm-runs-plan-2.md, "Loss reasons"). The owner's CM 22
 * replays showed the two aptitude codes on exactly the runners with a G on
 * dirt and an E at a mile.
 *
 * ONLY THESE ARE SHOWN (owner, 2026-12-20). Every other code is still stored
 * per runner just as the replay wrote it (`PvpRunRacePlace.loss_reason`), but
 * nobody can say what it means, so the site hides it until it's confirmed:
 * never the raw code, never a guessed word. Confirming one later is one entry
 * here, and it then shows for every replay already imported; no migration,
 * no API change.
 *
 * A Map, not an object literal, so a code can never match an inherited
 * property name.
 */
const LOSS_REASON_LABELS = new Map<string, string>([
	["ProperGround", "Ground aptitude"],
	["ProperDistance", "Distance aptitude"],
])

/**
 * Each uma and veteran's loss reasons (from replays) in words, keyed
 * `uma:veteran` like placeTallies, most first. Only a code with a label
 * counts: "Win", "Lose" and blank say nothing about why and have none, and an
 * unconfirmed code is hidden (above). An uma with no labelled reason gets no
 * entry, so her "Why she lost" line isn't drawn.
 *
 * Counted by label, so two codes ever given the same words add up to one
 * entry instead of showing it twice.
 */
export function lossReasons(runs: Array<Pick<PvpRun, "races" | "runners">>): Map<string, Array<{ label: string; count: number }>> {
	const counts = new Map<string, Map<string, number>>()
	for (const run of runs) {
		for (const race of run.races) {
			for (const place of race.places ?? []) {
				const label = LOSS_REASON_LABELS.get(place.loss_reason ?? "")
				if (!label) continue
				const runner = run.runners.find((candidate) => candidate.position === place.position)
				if (!runner) continue
				const key = `${runner.uma}:${runner.trained_uma ?? ""}`
				const byLabel = counts.get(key) ?? new Map<string, number>()
				byLabel.set(label, (byLabel.get(label) ?? 0) + 1)
				counts.set(key, byLabel)
			}
		}
	}
	return new Map(
		[...counts.entries()].map(([key, byLabel]) => [
			key,
			[...byLabel.entries()].sort(([a, x], [b, y]) => y - x || a.localeCompare(b)).map(([label, count]) => ({ label, count })),
		])
	)
}

/** The umas that beat the player, most losses first (the most recent loss first on a tie), over the losses that name one. */
export function beatenBy(runs: Array<Pick<PvpRun, "races" | "stage" | "day" | "ticket">>): { umas: Array<{ uma: number; losses: number }>; named: number } {
	const counts = new Map<number, { losses: number; latest: number }>()
	let named = 0
	for (const run of runs) {
		for (const race of run.races) {
			if (race.winner !== null || !race.lost_to) continue
			named += 1
			const entry = counts.get(race.lost_to) ?? { losses: 0, latest: -1 }
			entry.losses += 1
			entry.latest = Math.max(entry.latest, raceOrder(run, race.race))
			counts.set(race.lost_to, entry)
		}
	}
	const umas = [...counts.entries()]
		.sort(([, a], [, b]) => b.losses - a.losses || b.latest - a.latest)
		.map(([uma, { losses }]) => ({ uma, losses }))
	return { umas, named }
}

/** Every spot of the lineup has a place in this race. */
export function fullyPlaced(entry: PvpRunRace | undefined, runners: Array<Pick<PvpRunRunner, "position">>): boolean {
	return runners.length > 0 && runners.every((runner) => placeOf(entry, runner.position) !== null)
}

/**
 * The race the place strips open on, with "Log places" on: the first race
 * that is part-placed, or not logged yet (and not skipped). A race logged with
 * a winner and no places doesn't count, or a ticket logged before places
 * existed would open on Race 1 forever, nor does a win nobody was named for,
 * whose umas can't all be placed. null when nothing is left.
 */
export function nextRaceToPlace(run: Pick<PvpRun, "races" | "runners" | "skipped">): number | null {
	for (let race = 1; race <= RUN_RACES; race++) {
		const entry = run.races.find((candidate) => candidate.race === race)
		if (entry === undefined) {
			// A stopped ticket's unlisted races never ran.
			if (!run.skipped) return race
			continue
		}
		if (entry.winner !== WINNER_NOT_SAID && (entry.places?.length ?? 0) > 0 && !fullyPlaced(entry, run.runners)) return race
	}
	return null
}

/**
 * The ticket with race `race` set as setRace does. Logging a race the ticket
 * did not list takes a skip back: the player says it ran after all (they were
 * slow to type it in, owner 2026-10-26). Changing or clearing a listed race
 * keeps the skip, so "stopped after 2" stays stopped after a winner is fixed.
 *
 * A race with all of yours placed and none 1st can't be a win, so "won, not
 * sure who" on one takes its places off: the last tap is what the player means.
 */
export function logRace(content: PvpRunContent, race: number, winner: number | null | undefined): PvpRunContent {
	const added = winner !== undefined && !content.races.some((entry) => entry.race === race)
	const races = setRace(content.races, race, winner).map((entry) =>
		entry.race === race && winner === WINNER_NOT_SAID && fullyPlaced(entry, content.runners) ? { ...entry, places: [] } : entry
	)
	return { ...content, races, skipped: content.skipped && !added }
}

// ── Skips ────────────────────────────────────────────────────────────────

/**
 * Where a day's ticket stands, from its row (undefined = no row):
 *
 *   unlogged  no row: not played yet, or played and not typed in yet
 *   skipped   the player skipped it whole (no races listed)
 *   stopped   the player stopped after the races listed
 *   started   a lineup, fewer than five races so far
 *   done      all five raced
 */
export type TicketState = "unlogged" | "skipped" | "stopped" | "started" | "done"

export function ticketState(run: Pick<PvpRun, "races" | "skipped"> | undefined): TicketState {
	if (!run) return "unlogged"
	if (run.skipped) return run.races.length ? "stopped" : "skipped"
	return run.races.length >= RUN_RACES ? "done" : "started"
}

/** Day tickets played (a race or more listed, stopped ones too) and skipped whole. */
export function ticketCounts(runs: PvpRun[]): { used: number; skipped: number } {
	const days = runs.filter((run) => run.stage === "day")
	return {
		used: days.filter((run) => run.races.length > 0).length,
		skipped: days.filter((run) => ticketState(run) === "skipped").length,
	}
}

/** The tickets of `day` with no row at all: what "Mark the rest skipped" marks. */
export function unloggedTickets(runs: PvpRun[], day: number, tickets = CM_RUN_TICKETS): number[] {
	return Array.from({ length: tickets }, (_, index) => index + 1).filter(
		(ticket) => !findRun(runs, { stage: "day", day, ticket })
	)
}

/**
 * A day that is over, given cmDayAt's answer for now: every day before it,
 * and all of them once Round 2 has ended (null). Before the event starts
 * cmDayAt is CM_NOT_STARTED (0), so nothing is over yet.
 */
export function isPastDay(day: number, today: number | null): boolean {
	return today === null || day < today
}

// ── One team for many tickets ────────────────────────────────────────────

/**
 * A ticket the bulk tools may change: nothing raced, skipped, placed or
 * grouped on it, and no "did not qualify", so at most a lineup (and a note).
 * Once a race is logged a ticket is what happened and keeps its lineup
 * (notes/runs-follow-team-plan.md). The league and the Round 2 group don't
 * count: they are said on Day 1, days before the Finals whose row holds them.
 */
export function isUnraced(run: PvpRun | undefined): boolean {
	return !run || (run.races.length === 0 && !run.skipped && run.placement === null && run.finals_group === "" && !run.missed_finals)
}

/**
 * The slots "Use Team 1 for all of them" and "Clear" act on (the team,
 * 2026-11-05: replace or clear every team, or a day's): the unraced tickets of
 * `day`, or with no day every unraced ticket on a day that isn't over, then
 * the Finals. A past day's unplayed tickets are left for "Mark the rest
 * skipped" in the all-days case, but a day picked by hand is taken whole. A
 * LoH's Top 96 is a registered team, never filled in bulk.
 */
export function unracedSlots(runs: PvpRun[], today: number | null, shape: RunShape = CM_SHAPE, day: number | null = null): PvpRunSlot[] {
	const slots: PvpRunSlot[] = []
	for (let each = 1; each <= shape.days; each++) {
		if (day === null ? isPastDay(each, today) : each !== day) continue
		for (let ticket = 1; ticket <= shape.tickets; ticket++) {
			const slot: PvpRunSlot = { stage: "day", day: each, ticket }
			if (isUnraced(findRun(runs, slot))) slots.push(slot)
		}
	}
	const final: PvpRunSlot = { stage: "final" }
	if (day === null && shape.rounds && isUnraced(findRun(runs, final))) slots.push(final)
	return slots
}

/** An unraced ticket with its lineup taken off: gone (no row) unless it holds a note. */
export function clearLineup(current: PvpRunContent): PvpRunContent | null {
	return current.note ? { ...current, runners: [], races: [], team: null } : null
}

/** The line under the Finals' placement: "Group A", "Did not qualify", or `none` with nothing logged. */
export function finalsDetail(final: PvpRun | undefined, none: string): string {
	if (final?.missed_finals) return "Did not qualify"
	if (final?.finals_group) return `Group ${final.finals_group}`
	return final?.placement ? "Group not set" : none
}

// ── Win rates ────────────────────────────────────────────────────────────

export interface Tally {
	wins: number
	/** Races run, wins and losses together. */
	raced: number
}

export interface UmaTally extends Tally {
	uma: number
	/** The veteran that ran, or null when none was linked. */
	trained_uma: number | null
	/** Wins on the tickets she ran that nobody was named for: any of them may be hers. */
	unnamed: number
}

export interface RunsSummary {
	total: Tally
	/** The wins nobody was named for, over every race run: the "Not sure who" row, drawn when it has any. */
	unnamed: Tally
	/** One per uma that ran, most races first, then most wins. */
	umas: UmaTally[]
}

const EMPTY: Tally = { wins: 0, raced: 0 }

/** Wins and races run for one run. */
export function tallyRun(run: Pick<PvpRun, "races">): Tally {
	return { wins: run.races.filter((race) => race.winner !== null).length, raced: run.races.length }
}

/** The team's and each uma's (each veteran's) wins over `runs`. See the header for the rules. */
export function summarizeRuns(runs: Array<Pick<PvpRun, "races" | "runners">>): RunsSummary {
	const total = { ...EMPTY }
	let unnamedWins = 0
	const byUma = new Map<string, UmaTally>()
	for (const run of runs) {
		const { wins, raced } = tallyRun(run)
		total.wins += wins
		total.raced += raced
		const unnamed = run.races.filter((race) => race.winner === WINNER_NOT_SAID).length
		unnamedWins += unnamed
		for (const runner of run.runners) {
			const veteran = runner.trained_uma ?? null
			const key = `${runner.uma}:${veteran ?? ""}`
			const tally = byUma.get(key) ?? { uma: runner.uma, trained_uma: veteran, wins: 0, raced: 0, unnamed: 0 }
			tally.raced += raced
			tally.wins += run.races.filter((race) => race.winner === runner.position).length
			tally.unnamed += unnamed
			byUma.set(key, tally)
		}
	}
	const umas = [...byUma.values()].sort((a, b) => b.raced - a.raced || b.wins - a.wins)
	return { total, unnamed: { wins: unnamedWins, raced: total.raced }, umas }
}

/** Nobody was named for some wins she may have had, and she is named for none: her rate isn't known. */
export function winsUnknown(tally: UmaTally): boolean {
	return tally.wins === 0 && tally.unnamed > 0
}

/** An uma's win rate, "17%", or an en dash when it isn't known (winsUnknown). */
export function umaRate(tally: UmaTally): string {
	return winsUnknown(tally) ? "–" : formatRate(tally)
}

/** "3 of 18 won", or how many races she ran when her wins aren't known. */
export function umaWins(tally: UmaTally): string {
	if (winsUnknown(tally)) return `${tally.raced} ${tally.raced === 1 ? "race" : "races"}`
	return `${tally.wins} of ${tally.raced} won`
}

/** The day tickets of one round, or of one day. */
export function runsOf(runs: PvpRun[], filter: { round?: number; day?: number }): PvpRun[] {
	return runs.filter(
		(run) =>
			run.stage === "day" &&
			(filter.day === undefined || run.day === filter.day) &&
			(filter.round === undefined || roundOfDay(run.day ?? 0) === filter.round)
	)
}

/**
 * The most wins on one ticket in a round: the game counts a round's best
 * attempt, so this is the number the round's result came from. No round: the
 * whole event (a LoH). null when nothing there was raced.
 */
export function bestTicketWins(runs: PvpRun[], round?: number): number | null {
	const raced = runsOf(runs, { round }).filter((run) => run.races.length > 0)
	return raced.length ? Math.max(...raced.map((run) => tallyRun(run).wins)) : null
}

/** "4 of 5", a round's best ticket in words, or an en dash when nothing was raced. No round: the whole event. */
export function bestText(runs: PvpRun[], round?: number): string {
	const best = bestTicketWins(runs, round)
	return best === null ? "–" : `${best} of ${RUN_RACES}`
}

/**
 * The style each uma (each veteran) ran, keyed `uma:veteran` like the tallies.
 * A tally isn't tied to a style, so one who changed hers shows the last one.
 */
export function runStyles(runs: Array<Pick<PvpRun, "runners">>): Map<string, MemberStyle> {
	const styles = new Map<string, MemberStyle>()
	for (const run of runs) {
		for (const runner of run.runners) styles.set(`${runner.uma}:${runner.trained_uma ?? ""}`, runner.style)
	}
	return styles
}

/** "Average place 2.4 · top 3 in 9 of 10". */
export function placesText({ total, placed, top3 }: Pick<PlaceTally, "total" | "placed" | "top3">): string {
	return `Average place ${(total / placed).toFixed(1)} · top 3 in ${top3} of ${placed}`
}

// ── History (the Collection's CM history tab) ───────────────────────────

/** One event's line in the history. The counting is the CM Runs view's. */
export interface EventHistory {
	event: RaceEvent
	runs: PvpRun[]
	/** Days 1 to 4 (every day, for LoH), as the CM Runs view counts them. */
	total: Tally
	/** Each uma (each veteran) that raced, most races first. */
	umas: UmaTally[]
	/** The wins nobody was named for (RunsSummary.unnamed). */
	unnamed: Tally
	final: PvpRun | undefined
}

/**
 * The runs grouped by event, newest event first. `events` is every event in
 * date order (raceEventsInOrder); a run whose event isn't in it (removed in
 * the admin) is left out. An event shows once anything was logged, even a
 * skipped ticket; a league or a Round 2 group alone is nothing logged.
 */
export function eventHistory(runs: PvpRun[], events: RaceEvent[]): EventHistory[] {
	const byEvent = new Map<string, PvpRun[]>()
	for (const run of runs) {
		const key = `${run.kind}-${run.event}`
		byEvent.set(key, [...(byEvent.get(key) ?? []), run])
	}
	const history: EventHistory[] = []
	for (const event of [...events].reverse()) {
		const ref = refForRaceEvent(event)
		const own = byEvent.get(`${ref.kind}-${ref.id}`)
		if (!own?.some((run) => run.runners.length > 0 || run.note || !isUnraced(run))) continue
		const { total, unnamed, umas } = summarizeRuns(runsOf(own, {}))
		history.push({ event, runs: own, total, unnamed, umas: umas.filter((tally) => tally.raced > 0), final: findRun(own, { stage: "final" }) })
	}
	return history
}

export interface VeteranRecord extends Tally {
	trained_uma: number
	uma: number
	/** How many events she raced in. */
	events: number
}

/**
 * Each linked veteran's record across every event ("which of my Oguris wins
 * most"): the same counting as one event's, over every day ticket that names
 * every win. The list compares veterans and has no "Not sure who" row, so a
 * ticket with an unnamed win would only lower hers. Best win rate first, then
 * most races. Runners with no veteran linked are left out: the event rows
 * already count them.
 */
export function veteranRecords(runs: PvpRun[]): VeteranRecord[] {
	const dayRuns = runsOf(runs, {}).filter(namesEveryWin)
	const events = new Map<number, Set<string>>()
	for (const run of dayRuns) {
		if (!run.races.length) continue
		for (const runner of run.runners) {
			if (runner.trained_uma == null) continue
			const seen = events.get(runner.trained_uma) ?? new Set<string>()
			seen.add(`${run.kind}-${run.event}`)
			events.set(runner.trained_uma, seen)
		}
	}
	const rate = (tally: Tally) => (tally.raced ? tally.wins / tally.raced : 0)
	return summarizeRuns(dayRuns)
		.umas.filter((tally): tally is UmaTally & { trained_uma: number } => tally.trained_uma !== null && tally.raced > 0)
		.map(({ uma, trained_uma, wins, raced }) => ({ uma, trained_uma, wins, raced, events: events.get(trained_uma)?.size ?? 0 }))
		.sort((a, b) => rate(b) - rate(a) || b.raced - a.raced)
}

/** "75%", or an en dash when nothing was raced. Whole percent, rounded. */
export function formatRate({ wins, raced }: Tally): string {
	return raced ? `${Math.round((wins / raced) * 100)}%` : "–"
}

/** "1st", "2nd", "3rd", "11th", "22nd", "12,345th" (a LoH placement can run to 1,000,000). */
export function ordinal(place: number): string {
	// en-US always: the suffix is English, so the digits follow it.
	const digits = place.toLocaleString("en-US")
	const lastTwo = place % 100
	if (lastTwo >= 11 && lastTwo <= 13) return `${digits}th`
	return `${digits}${["th", "st", "nd", "rd"][place % 10] ?? "th"}`
}
