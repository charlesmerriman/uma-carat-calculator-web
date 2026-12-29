/**
 * The carat forecast: free carats over time, with a drop at each planned
 * banner. The data behind `CaratForecast`, kept pure so it can be tested
 * without rendering a chart.
 *
 * HOW THE LINE IS BUILT
 * ---------------------
 * Between banners the line is "what you hold today, plus everything earned
 * since, minus what earlier banners took": `offset + incomeTo(day)`, where
 * `incomeTo` is the engine's own function (utils/incomeProjection), so a day on
 * the chart and a banner row can never disagree about income.
 *
 * At each banner's end date the line meets that banner's row value (its
 * `freeCarats`, what the row's "Carats (Est.)" box shows), then drops by what
 * the row's pulls spend (`freeCaratsSpent`). The drop is drawn at the END date
 * because that is the checkpoint the row's number is measured at.
 *
 * A row can move that checkpoint to its banner's start or the end of its free
 * pulls ("Count to"). Its dot and drop go with it. So everywhere below, a
 * banner's "end" is the date its row is counted to: countedAt(entry).
 *
 * A BANNER INSIDE ANOTHER'S WINDOW (owner's call, 2026-10-21)
 * -----------------------------------------------------------
 * The engine charges banners in START order (projectionWalkOrder); a timeline
 * runs in END order. They agree for ordinary banners, which run back to back.
 * They part ways when one banner sits inside another's window (the outer one
 * starts earlier and ends later). The engine charges the outer one first, so
 * the inner row's number already has the outer one's pulls taken off, while
 * the outer row's number has none of the inner one's.
 *
 * No line can pass through both dots, so the chart takes the OUTER banner's
 * pulls off early: at the inner banner's end, the first moment a row counts
 * them as spent (the same rule BackgroundSpend.at follows). The inner dot then
 * sits on the line. The outer dot keeps its row's own numbers at its own end
 * date and floats above the line, with no drop of its own, because its drop
 * has already happened (`chargedEarly`). The line is right everywhere after.
 * A dashed line joins the floating dot to the top of its drop (owner,
 * 2026-11-16: a player read the lone dot as misplaced), so the reader can
 * see which drop is its own.
 *
 * A BANNER THAT WAS OVER before the balances are from is not on the chart at
 * all. Its pulls are already out of those balances (isCharged), so it has no
 * dot and no drop, and its end date is not a moment another banner's pulls
 * can come off at.
 *
 * Every other dot still re-anchors the line to its row if the two differ
 * (they agree to the carat in practice; a floored paid balance is the case
 * it covers). The rows stay the source of truth, and the chart never invents
 * a figure the rows don't show.
 *
 * A DAY'S POINT IS THE END OF THAT UTC DAY (2026-12-27). Rewards are paid at
 * 15:00 and 22:00 UTC. While the points sat on midnights, every one of them was
 * missing from its own date: hovering 2027/1/12 left out the Champions Meeting
 * paid that evening and showed it on 1/13.
 *
 * SSR SHARDS WALK WITH THE REST (the Shards view, 2026-12-27). They are one more
 * balance on the same steps, so the order the rows are charged in is worked out
 * once. A row takes them for its reserved copies and not for its pulls, so what
 * it takes is kept apart (`ForecastMarker.crystals`): a banner that spends
 * crystals alone changes nothing in the other two views.
 *
 * Everything is UTC days and instants (utils/utcDates), like the engine.
 */

import type { BannerResources } from "../hooks/bannerResources"
import type { IncomeLedgerRow } from "../types/ledger"
import type { UserPlannedBanner } from "../types"
import type { MaxPullBreakdown } from "./bannerHelpers"
import { plannedBannerTarget } from "./bannerHelpers"
import { countedAt, isCharged } from "./incomeProjection"
import type { IncomeProjection, WalkEntry } from "./incomeProjection"
import { hasLadder, paidUnit } from "./paidBanner"
import type { PaidUnit } from "./paidBanner"
import { endedBefore } from "./projectionAnchor"
import { isExcludedFromProjection } from "./rowOptions"
import { inCrystals, type UncapCrystals } from "./uncapCrystals"
import { addUtcDays, endOfUtcDay, utcDaysBetween } from "./utcDates"

/** One vertex of the line. `t` is epoch milliseconds. */
export interface ForecastPoint {
	t: number
	/** Free carats: the carats view's line. */
	value: number
	/** Paid carats, uma and support tickets: what the pulls lines are made of. */
	paid: number
	umaTickets: number
	supportTickets: number
	/** SSR shards with every crystal counted as its shards (3 crystals and 17 shards are 77). 0 unless `uncap` was given. */
	ssrShards: number
	/**
	 * Set on the vertex where a banner's dot sits (its row's own numbers,
	 * before its spend): the position in `markers`.
	 */
	marker?: number
}

/** One planned banner on the chart, at the date its row is counted to. */
export interface ForecastMarker {
	/** Position in `userPlannedBannerData`: the key every result is read by. */
	index: number
	t: number
	/** Free carats available for this banner: the row's own number. */
	before: number
	/** What is left once its pulls are paid for. */
	after: number
	/** Left out of the projection from its row options: shown, never charged. */
	excluded: boolean
	/** Paid carats available for this banner, and left after it (its row's own). */
	paidBefore: number
	paidAfter: number
	/**
	 * A step-up: it spends paid carats only, so its dot sits on the paid
	 * layer's top edge, not on the free line it never moves.
	 */
	stepUp: boolean
	/** Set when it is another paid banner, drawn as a step-up is and only worded differently: "Scouts", "Pulls". */
	paidLabel?: PaidUnit["label"]
	/**
	 * Set when this banner's pulls came off the line before its own end date
	 * (see the module note): `t` is when, and `by` is the position in
	 * `userPlannedBannerData` of the banner whose end it was. Its dot floats
	 * at its own end date with its row's numbers, off the line.
	 *
	 * `point` is the position in `points` of the vertex where that drop
	 * starts: the plot joins it to the floating dot with a dashed line, so
	 * the dot visibly owns its drop (owner, 2026-11-16). Absent when the drop
	 * is not on the chart (it spent nothing). `crystalPoint` is the same for
	 * the drop on the Shards line, there only when it took crystals.
	 */
	chargedEarly?: { t: number; by: number; point?: number; crystalPoint?: number }
	/**
	 * Set when SSR crystals pay for some of this banner's reserved copies: the
	 * row's own shards before them (counted as in ForecastPoint.ssrShards), and
	 * how many crystals they take. On a row left out of the projection, how many
	 * they would.
	 */
	crystals?: { before: number; taken: number }
}

/** Part of the forecast: whole UTC days, both included. */
export interface ForecastView {
	from: Date
	to: Date
}

export interface CaratForecast {
	/** Where the axis starts and ends: the whole plan's, or the view's. */
	start: number
	end: number
	points: ForecastPoint[]
	markers: ForecastMarker[]
}

/** How far past the last banner the line keeps going, in days. */
const FORECAST_TAIL_DAYS = 30
/** The shortest span the chart ever draws, in days, so one near banner isn't a stub. */
const FORECAST_MIN_DAYS = 60
/**
 * The most daily samples the line takes. Past this the step widens (two
 * days, three days...), so a plan reaching years out still costs a few hundred
 * engine calls rather than thousands. Markers are always exact.
 */
export const FORECAST_MAX_SAMPLES = 400

interface BuildParams {
	projection: Pick<IncomeProjection, "today" | "now" | "incomeTo">
	walkOrder: WalkEntry[]
	/** The engine's results, positional against userPlannedBannerData. */
	resources: BannerResources[]
	/** The free carats the user holds today (UserStats.current_carat). */
	currentFreeCarats: number
	/** What else they hold today. Absent means none. */
	currentPaidCarats?: number
	currentUmaTickets?: number
	currentSupportTickets?: number
	/**
	 * What the Shards view needs: the SSR crystals and shards held today, and how
	 * many shards make a crystal (calculation_constants.shards_per_crystal, the
	 * rows' own). Absent leaves `ssrShards` at 0 throughout.
	 */
	uncap?: { crystals: number; shards: number; shardsPerCrystal: number }
	/**
	 * What the daily pulls on banners outside the plan took (the engine's
	 * `backgroundSpends`). Paid carats only, each taken off at its `at`. Absent
	 * means none, which is everyone with both switches off.
	 */
	backgroundSpends?: { at: Date; paidCarats: number }[]
	/**
	 * Return only these days (the Zoom layer). The plan is still walked from its
	 * start, since what was spent before them is off every balance in them, so a
	 * point is the same number zoomed or not. Only the sampling changes: a point
	 * a day where the whole plan had one every few days.
	 */
	view?: ForecastView | null
}

/**
 * The balances the chart tracks. Free carats draw the carats view; they, the
 * paid ones and the tickets make the pulls lines; SSR shards draw the shards
 * view. Each one is built the same way: income from the engine, re-anchored to
 * the row at every banner, minus that row's spend.
 */
interface Balances {
	free: number
	paid: number
	uma: number
	support: number
	ssr: number
}

/**
 * One thing a planned row puts on the time axis: its dot (and, unless it was
 * charged early, its drop), or the early drop of a banner charged before its
 * own end. `walkPosition` is its place in the engine's order, the tiebreak
 * for things sharing an instant.
 */
type RowStep =
	| {
			kind: "dot"
			t: number
			entry: WalkEntry
			walkPosition: number
			chargedEarly?: { t: number; by: number }
	  }
	| { kind: "early"; t: number; entry: WalkEntry; walkPosition: number }

const PULL_CHANNELS = ["free", "paid", "uma", "support"] as const
const CHANNELS = [...PULL_CHANNELS, "ssr"] as const
const add = (a: Balances, b: Balances): Balances => ({
	free: a.free + b.free,
	paid: a.paid + b.paid,
	uma: a.uma + b.uma,
	support: a.support + b.support,
	ssr: a.ssr + b.ssr,
})
const subtract = (a: Balances, b: Balances): Balances => ({
	free: a.free - b.free,
	paid: a.paid - b.paid,
	uma: a.uma - b.uma,
	support: a.support - b.support,
	ssr: a.ssr - b.ssr,
})

/** What a row takes from each balance: tickets from its own kind only, crystals for its reserved copies. */
function rowSpend(entry: WalkEntry, row: BannerResources | undefined, now: Date, shardsPerCrystal: number): Balances {
	if (!row || !isCharged(entry, now)) return { free: 0, paid: 0, uma: 0, support: 0, ssr: 0 }
	const isUma = plannedBannerTarget(entry.banner).type === "Uma"
	return {
		free: row.freeCaratsSpent,
		paid: row.paidCaratsSpent,
		uma: isUma ? row.ticketsSpent : 0,
		support: isUma ? 0 : row.ticketsSpent,
		ssr: row.reservedFunding.crystals * shardsPerCrystal,
	}
}

export function buildCaratForecast({
	projection,
	walkOrder: planned,
	resources,
	currentFreeCarats,
	currentPaidCarats = 0,
	currentUmaTickets = 0,
	currentSupportTickets = 0,
	uncap,
	backgroundSpends = [],
	view,
}: BuildParams): CaratForecast | null {
	const { today, now, incomeTo } = projection
	const walkOrder = planned.filter((entry) => !endedBefore(entry.endDate, now))
	// 0 when the caller has no use for shards: then a crystal is worth none, and neither is a shard.
	const perCrystal = uncap?.shardsPerCrystal ?? 0
	const inShards = (crystals: number, shards: number) => (uncap ? crystals * perCrystal + shards : 0)
	const income = (at: Date): Balances => {
		const i = incomeTo(at)
		return {
			free: i.freeCarats,
			paid: i.paidCarats,
			uma: i.umaTickets,
			support: i.supportTickets,
			ssr: inShards(i.ssrCrystals, i.ssrShards),
		}
	}
	const toPoint = (t: number, b: Balances): ForecastPoint => ({
		t,
		value: b.free,
		paid: b.paid,
		umaTickets: b.uma,
		supportTickets: b.support,
		ssrShards: b.ssr,
	})

	// WHEN EACH ROW'S PULLS COME OFF THE LINE: its own end date, or the end of
	// a row the engine charged after it, whichever is earlier (see the module
	// note). Read backwards so each row knows the earliest end among those
	// that follow it. A tie goes to its own end, so a plan of back-to-back
	// banners charges every row at its own dot.
	const charge: { t: number; by: number }[] = []
	let earliest = { t: Infinity, by: -1 }
	for (let walkPosition = walkOrder.length - 1; walkPosition >= 0; walkPosition--) {
		const t = countedAt(walkOrder[walkPosition]).getTime()
		if (t <= earliest.t) earliest = { t, by: walkOrder[walkPosition].index }
		charge[walkPosition] = earliest
	}

	let offset: Balances = {
		free: currentFreeCarats,
		paid: currentPaidCarats,
		uma: currentUmaTickets,
		support: currentSupportTickets,
		ssr: uncap ? inShards(uncap.crystals, uncap.shards) : 0,
	}
	const steps: RowStep[] = []
	walkOrder.forEach((entry, walkPosition) => {
		const chargeAt = charge[walkPosition]
		const ownT = countedAt(entry).getTime()
		const early = chargeAt.t < ownT
		if (early) steps.push({ kind: "early", t: chargeAt.t, entry, walkPosition })
		steps.push({
			kind: "dot",
			t: ownT,
			entry,
			walkPosition,
			chargedEarly: early ? chargeAt : undefined,
		})
	})
	if (steps.length === 0) return null

	// Background banners' daily pulls: a drop on the paid layer with no dot,
	// since there is no row to jump to. One already due comes off the start.
	// The engine has placed each `at` no later than
	// the first row that includes it, which is what stops the re-anchor below
	// counting it a second time.
	const drains: { at: Date; paidCarats: number }[] = []
	for (const spend of backgroundSpends) {
		if (spend.paidCarats <= 0) continue
		if (spend.at < now) offset = { ...offset, paid: offset.paid - spend.paidCarats }
		else drains.push(spend)
	}
	drains.sort((a, b) => a.at.getTime() - b.at.getTime())

	// Time order for the axis. What shares an instant keeps the engine's
	// order, so drops stack the way the rows were charged, and an outer
	// banner's early drop lands before the inner dot whose row includes it.
	steps.sort((a, b) => a.t - b.t || a.walkPosition - b.walkPosition)

	const lastEnd = new Date(Math.max(...steps.map((step) => step.t)))
	const horizon = addUtcDays(
		today,
		Math.max(FORECAST_MIN_DAYS, utcDaysBetween(today, lastEnd) + FORECAST_TAIL_DAYS)
	)
	const totalDays = utcDaysBetween(today, horizon)
	// The days drawn, counted from today (0): all of them, or the view's.
	const finalDay = totalDays - 1
	const lastDay = view ? Math.min(finalDay, Math.max(0, utcDaysBetween(today, view.to))) : finalDay
	const firstDay = view ? Math.min(lastDay, Math.max(0, utcDaysBetween(today, view.from))) : 0
	const step = Math.max(1, Math.ceil((lastDay - firstDay + 1) / FORECAST_MAX_SAMPLES))

	// A day's point is its last instant, so its number holds everything paid
	// that day and the rise from the day before is what the day paid. The first
	// is the end of today, the last the end of the day before the horizon.
	const endOfDay = (days: number) => endOfUtcDay(addUtcDays(today, days))
	const samples: Date[] = []
	// A view that starts later opens on the end of the day before it, so its first day's rise is on it.
	if (firstDay > 0) samples.push(endOfDay(firstDay - 1))
	for (let days = firstDay - 1 + step; days < lastDay; days += step) samples.push(endOfDay(days))
	samples.push(endOfDay(lastDay))

	const points: ForecastPoint[] = [toPoint(today.getTime(), add(offset, income(today)))]
	const markers: ForecastMarker[] = []

	let nextDrain = 0
	const placeDrain = () => {
		const { at, paidCarats } = drains[nextDrain++]
		const t = at.getTime()
		points.push(toPoint(t, add(offset, income(at))))
		offset = { ...offset, paid: offset.paid - paidCarats }
		points.push(toPoint(t, add(offset, income(at))))
	}

	// Where each early drop starts, keyed by the row it belongs to. Its dot
	// comes later in time (it ends later), so placeDot finds it here and hands
	// it to the plot as `chargedEarly.point`, the far end of the dashed line.
	const earlyDropTop = new Map<number, { point?: number; crystalPoint?: number }>()

	// A banner's pulls coming off at another banner's end: a drop with no dot.
	const placeEarlyDrop = (entry: WalkEntry, t: number) => {
		const spent = rowSpend(entry, resources[entry.index], now, perCrystal)
		if (!CHANNELS.some((k) => spent[k] !== 0)) return
		const at = new Date(t)
		points.push(toPoint(t, add(offset, income(at))))
		const top = points.length - 1
		earlyDropTop.set(entry.index, {
			...(PULL_CHANNELS.some((k) => spent[k] !== 0) && { point: top }),
			...(spent.ssr !== 0 && { crystalPoint: top }),
		})
		offset = subtract(offset, spent)
		points.push(toPoint(t, add(offset, income(at))))
	}

	const placeDot = (step: Extract<RowStep, { kind: "dot" }>) => {
		const { entry, t, chargedEarly } = step
		const row = resources[entry.index]
		const excluded = isExcludedFromProjection(entry.banner)
		const expected = add(offset, income(countedAt(entry)))
		const before: Balances = row
			? {
					free: row.freeCarats,
					paid: row.paidCarats,
					uma: row.umaTickets,
					support: row.supportTickets,
					ssr: inShards(row.ssrCrystals, row.ssrShards),
			  }
			: expected
		const spent = rowSpend(entry, row, now, perCrystal)
		const crystalsTaken = uncap && row ? row.reservedFunding.crystals : 0
		if (chargedEarly) {
			// Its pulls are already off the line, so the line carries straight
			// on. The vertex is there for the hover; the plot draws the dot at
			// the row's number (`before`), above the line.
			points.push(toPoint(t, expected))
		} else {
			points.push(toPoint(t, expected))
			// Re-anchor to the row (see the module note). Usually a no-op.
			if (CHANNELS.some((k) => Math.abs(expected[k] - before[k]) >= 1)) {
				offset = add(offset, subtract(before, expected))
				points.push(toPoint(t, before))
			}
		}
		points[points.length - 1].marker = markers.length
		if (!chargedEarly) {
			offset = subtract(offset, spent)
			if (CHANNELS.some((k) => spent[k] !== 0)) points.push(toPoint(t, subtract(before, spent)))
		}
		markers.push({
			index: entry.index,
			t,
			before: before.free,
			after: before.free - spent.free,
			excluded,
			paidBefore: before.paid,
			paidAfter: before.paid - spent.paid,
			stepUp: plannedBannerTarget(entry.banner).type === "StepUp",
			...(!hasLadder(entry.banner.banner_step_up) && { paidLabel: paidUnit(entry.banner.banner_step_up).label }),
			...(chargedEarly && { chargedEarly: { ...chargedEarly, ...earlyDropTop.get(entry.index) } }),
			...(crystalsTaken > 0 && { crystals: { before: before.ssr, taken: crystalsTaken } }),
		})
	}

	let next = 0
	const placeMarkersUpTo = (limit: number) => {
		for (;;) {
			const stepT = next < steps.length ? steps[next].t : Infinity
			const drainT = nextDrain < drains.length ? drains[nextDrain].at.getTime() : Infinity
			if (Math.min(stepT, drainT) > limit) return
			// A drop sharing an instant with a dot goes first: that row's own
			// numbers already have it taken off.
			if (drainT <= stepT) {
				placeDrain()
				continue
			}
			const rowStep = steps[next++]
			if (rowStep.kind === "early") placeEarlyDrop(rowStep.entry, rowStep.t)
			else placeDot(rowStep)
		}
	}

	for (const sample of samples) {
		placeMarkersUpTo(sample.getTime())
		// A banner ending exactly on a sample instant has already put the
		// values there (after its drop); a second point would be a duplicate.
		if (points[points.length - 1].t === sample.getTime()) continue
		points.push(toPoint(sample.getTime(), add(offset, income(sample))))
	}

	const start = firstDay > 0 ? samples[0].getTime() : today.getTime()
	const end = lastDay < finalDay ? endOfDay(lastDay).getTime() : horizon.getTime()
	return firstDay > 0 ? pointsFrom(start, end, points, markers) : { start, end, points, markers }
}

/**
 * A walked plan without what came before `start`. `points` and `markers` name
 * each other by position, so both are counted again. A banner whose early drop
 * was before `start` keeps its dot and loses its dashed line: there is no drop
 * to join it to.
 */
function pointsFrom(start: number, end: number, points: ForecastPoint[], markers: ForecastMarker[]): CaratForecast {
	const cut = points.findIndex((point) => point.t >= start)
	const keptMarkers = markers.map((marker, position) => ({ marker, position })).filter(({ marker }) => marker.t >= start)
	const newPosition = new Map(keptMarkers.map(({ position }, index) => [position, index]))
	return {
		start,
		end,
		points: points.slice(cut).map((point) => {
			if (point.marker === undefined) return point
			return { ...point, marker: newPosition.get(point.marker) }
		}),
		markers: keptMarkers.map(({ marker }) => {
			if (!marker.chargedEarly) return marker
			const { point, crystalPoint, ...charge } = marker.chargedEarly
			const kept = {
				...charge,
				...(point !== undefined && point >= cut && { point: point - cut }),
				...(crystalPoint !== undefined && crystalPoint >= cut && { crystalPoint: crystalPoint - cut }),
			}
			return { ...marker, chargedEarly: kept }
		}),
	}
}

/** A carat count for display: whole, with thousands separators ("12,345"). */
export const formatCarats = (value: number) => Math.round(value).toLocaleString("en-US")

// ── The pulls view ────────────────────────────────────────────────────────────

/**
 * One planned banner's pulls: what its row affords, without free pulls. Named
 * for the bars the pulls view first drew; it is now the dot on that banner's
 * line (buildPullSeries).
 */
export interface PullBar {
	marker: ForecastMarker
	/**
	 * The row's Max Pulls WITHOUT the banner's own free pulls (owner,
	 * 2026-10-19): what the player's tickets and carats can buy. Free pulls
	 * come with the banner whatever you hold, so counting them would flatter
	 * every banner that has them.
	 */
	pulls: number
	breakdown: MaxPullBreakdown
}

/**
 * One per upcoming banner, in the forecast's own (end date) order.
 *
 * Read straight off the rows (`maxPullBreakdown`), never recomputed, so a dot
 * and its row cannot disagree. A step-up is left out: its row counts steps,
 * not pulls, and it spends paid carats only.
 */
export function buildPullBars(
	markers: ForecastMarker[],
	resources: BannerResources[],
	banners: UserPlannedBanner[]
): PullBar[] {
	return markers.flatMap((marker) => {
		const banner = banners[marker.index]
		const row = resources[marker.index]
		if (!banner || !row || plannedBannerTarget(banner).type === "StepUp") return []
		const { tickets, paidPulls, freeCaratPulls } = row.maxPullBreakdown
		return [{
			marker,
			pulls: tickets + paidPulls + freeCaratPulls,
			breakdown: row.maxPullBreakdown,
		}]
	})
}

// ── Skipped PvP events ────────────────────────────────────────────────────────

/** A skipped Champions Meeting or League of Heroes, placed on the line. */
export interface SkipMarker {
	t: number
	/** The line's value at that instant, so the dot sits on the line. */
	value: number
	name: string
	kind: IncomeLedgerRow["kind"]
}

/**
 * The line's value at an instant: straight-line between the two vertices
 * around it, the way the line is drawn. At an instant with several vertices
 * (a banner's arrival and drop) the last one wins: what is left after it.
 */
export function forecastValueAt<P extends { t: number }>(
	points: P[],
	t: number,
	read: (point: P) => number = (point) => (point as unknown as ForecastPoint).value
): number {
	let before = points[0]
	for (const point of points) {
		if (point.t > t) {
			if (point.t === before.t) return read(before)
			const share = (t - before.t) / (point.t - before.t)
			return read(before) + share * (read(point) - read(before))
		}
		before = point
	}
	return read(before)
}

/**
 * A dot for each skipped event whose payout falls inside the chart, on the
 * line at the instant it would have paid. `rows` come from
 * upcomingSkippedRaces (utils/raceParticipation), read off the FULL ledger.
 */
export function buildSkipMarkers(
	forecast: CaratForecast,
	rows: IncomeLedgerRow[]
): SkipMarker[] {
	return rows.flatMap((row) => {
		const t = new Date(row.date).getTime()
		if (t < forecast.start || t > forecast.end) return []
		return [{ t, value: forecastValueAt(forecast.points, t), name: row.name, kind: row.kind }]
	})
}

// ── The pulls lines ───────────────────────────────────────────────────────────

/** The player's settings that decide what a day's balances can pull. */
export interface PullSettings {
	/** Carats per pull (calculation_constants.pull_cost_carats). */
	pullCost: number
	/** "Full-price paid pulls": paid carats buy pulls at the normal price. */
	fullPricePaidPulls: boolean
	/** "Spend tickets on banners": matching tickets count as pulls. */
	spendTickets: boolean
}

/** One vertex of the two pulls lines. */
export interface PullPoint {
	t: number
	uma: number
	support: number
	/** On a banner's dot: its bar (the row's number) and which line it sits on. */
	bar?: PullBar
	kind?: "uma" | "support"
	/**
	 * On the dot of a banner charged early (ForecastMarker.chargedEarly): the
	 * row's number, drawn off the line. Its own line keeps the daily figure.
	 */
	floatPulls?: number
}

/**
 * Pulls a balance can buy, as the player's settings allow. Never below zero:
 * a carat debt is no pulls, not negative pulls.
 *
 * The daily discounted pull is left out between banners: it exists only while
 * a banner runs (one per day of its window). At a banner the line meets the
 * row's own number instead, which counts it, so a dot can sit a little above
 * the line where it arrives.
 */
function pullsFrom(point: ForecastPoint, tickets: number, settings: PullSettings): number {
	const free = Math.floor(Math.max(0, point.value) / settings.pullCost)
	const paid = settings.fullPricePaidPulls ? Math.floor(Math.max(0, point.paid) / settings.pullCost) : 0
	return free + paid + (settings.spendTickets ? Math.max(0, tickets) : 0)
}

/**
 * The pulls view: two lines, day by day like the carats view (owner,
 * 2026-10-19). "Uma pulls" counts carats and uma tickets, "Support pulls"
 * carats and support tickets, because a banner can only spend its own kind.
 * Free pulls are never counted: they come with a banner, whatever you hold.
 *
 * At each banner's dot vertex, that banner's own line takes the row's number
 * (its Max Pulls without free pulls, from `bars`) so dot and row agree; the
 * other line keeps the daily figure. A banner charged early is the exception:
 * its pulls are already off the line, so its number floats (`floatPulls`) and
 * both lines carry straight on. A step-up has no bar, so no dot here.
 *
 * One point per forecast point, in the same order, so a position in
 * `forecast.points` (`chargedEarly.point`) is the same position here.
 */
export function buildPullSeries(
	forecast: CaratForecast,
	bars: PullBar[],
	banners: UserPlannedBanner[],
	settings: PullSettings
): PullPoint[] {
	const barByMarker = new Map(bars.map((bar) => [forecast.markers.indexOf(bar.marker), bar]))
	return forecast.points.map((point) => {
		const result: PullPoint = {
			t: point.t,
			uma: pullsFrom(point, point.umaTickets, settings),
			support: pullsFrom(point, point.supportTickets, settings),
		}
		const bar = point.marker === undefined ? undefined : barByMarker.get(point.marker)
		if (bar) {
			const banner = banners[bar.marker.index]
			const kind = banner && plannedBannerTarget(banner).type === "Uma" ? "uma" : "support"
			if (bar.marker.chargedEarly) result.floatPulls = bar.pulls
			else result[kind] = bar.pulls
			result.bar = bar
			result.kind = kind
		}
		return result
	})
}

// ── The shards view ───────────────────────────────────────────────────────────

/** One vertex of the shards view: the SSR line, and the SR chart under it. */
export interface ShardPoint {
	t: number
	/** In shards, a crystal counted as its shards. SR in the panel's own crystals and shards. */
	ssrShards: number
	sr: UncapCrystals
	/** The same two as crystals, which is what the axes count in: 77 shards are 3.85. */
	ssrHeight: number
	srHeight: number
	/** The banner whose dot sits here. Only one that takes crystals has a dot. */
	dot?: ForecastMarker
	/** On the dot of a banner charged early: its row's crystals, drawn off the line. */
	float?: number
}

/**
 * The shards view, one point per forecast point, in the same order (like
 * buildPullSeries). SSR is the walk's own, so it meets the rows. SR is
 * `uncapTo`'s answer, the Uncap Crystals panel's: no row spends it.
 */
export function buildShardSeries(
	forecast: CaratForecast,
	uncapTo: (end: Date) => UncapCrystals,
	shardsPerCrystal: number
): ShardPoint[] {
	return forecast.points.map((point) => {
		const marker = point.marker === undefined ? undefined : forecast.markers[point.marker]
		const sr = uncapTo(new Date(point.t))
		return {
			t: point.t,
			ssrShards: point.ssrShards,
			sr,
			ssrHeight: point.ssrShards / shardsPerCrystal,
			srHeight: inCrystals(sr.srCrystals, sr.srShards),
			...(marker?.crystals && { dot: marker }),
			...(marker?.crystals && marker.chargedEarly && { float: marker.crystals.before / shardsPerCrystal }),
		}
	})
}

/** "3 crystals, 17 shards", without a part there is none of. */
export function formatCrystals(crystals: number, shards: number): string {
	const count = (amount: number, unit: string) => `${amount.toLocaleString("en-US")} ${unit}${amount === 1 ? "" : "s"}`
	if (crystals === 0) return count(shards, "shard")
	return shards === 0 ? count(crystals, "crystal") : `${count(crystals, "crystal")}, ${count(shards, "shard")}`
}

/**
 * SSR shards as that text. Below zero only where a banner inside another's
 * window is measured after the outer one took crystals it has yet to earn.
 */
export function formatSsr(ssrShards: number, shardsPerCrystal: number): string {
	const size = Math.abs(ssrShards)
	const text = formatCrystals(Math.floor(size / shardsPerCrystal), size % shardsPerCrystal)
	return ssrShards < 0 ? `Short by ${text}` : text
}
