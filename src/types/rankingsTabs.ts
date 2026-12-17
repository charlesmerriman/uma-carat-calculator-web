/**
 * GET /rankings/pvp/<kind>/<id> and GET /rankings/players (backend
 * views/rankings.py), the Rankings page's PvP and Players tabs, half-daily.
 *
 * SHARES, NEVER A COUNT OF PEOPLE (owner, 2026-10-28; backend
 * rankings_shares.py): every figure is a share from 0 to 1, rounded to the
 * whole percent, with 0.001 for a sliver under half a percent (the page's
 * "<1%"). The server keeps the counts.
 */

import type { PvpStyle } from "./pvpGuide"
import type { TrialsRaceKey, TrialsStyle } from "./teamTrials"

/**
 * Every /rankings/* answer for a reader without early access is tagged
 * `limited: true` (backend rankings_public.py, notes/rankings-public-plan.md):
 * each list cut where the page's "Show all" sits, and `previous` holding only
 * the rows sent, at their old index, null elsewhere.
 */
export interface LimitedTag {
	limited?: boolean
}

/** Whether the server cut this answer for a free reader. Read the tag through this, never the account. */
export function isLimited(payload: LimitedTag): boolean {
	return payload.limited === true
}

/**
 * A set of teams, as shares (backend rankings_shares.team_shares): umas by
 * their share of the teams (and the share each strategy has), cards by their
 * share of member decks (with the share of those that borrowed it), and the
 * exact three-uma teams built most. Shared by the PvP tab's two payloads:
 * every saved team, and the event's gallery posts.
 */
export interface TeamSharesData {
	/** `styles`: each strategy's share of every team, so they add up to `share`. */
	umas: Array<{ uma: number; share: number; styles: Partial<Record<string, number>> }>
	/** `borrowed`: of the decks with the card, the share that borrowed it. */
	cards: Array<{ card: number; share: number; borrowed: number }>
	/** Sorted uma id triples, most built first, the top ten. */
	trios?: Array<{ umas: number[]; share: number }>
}

/**
 * One uma and strategy's CM Runs win rate. Only rows over the server's floor
 * (20 races) are sent, in order: the `ranked` ones (100 races and up) best
 * first, then the rest.
 */
export interface WinRateRow {
	uma: number
	style: PvpStyle
	/** Wins over races, 0 to 1. */
	rate: number
	/** How much to trust the rate: 1 (20+ races), 2 (100+), 3 (300+). */
	marks: 1 | 2 | 3
	ranked: boolean
	/**
	 * Her average place (one decimal) and top-3 rate over the races she has a
	 * place in (places are optional; notes/cm-runs-plan-2.md). Null under 20
	 * such races; absent from a payload cached before api #321.
	 */
	avg_place?: number | null
	top3?: number | null
}

/** "What beats players": an uma's share of the event's named losses (a loss that says who won it). */
export interface BeatenByRow {
	uma: number
	share: number
}

export interface PvpRankingsPayload extends LimitedTag {
	generated_at: string
	/** Every saved team for the event. */
	built: TeamSharesData
	runs: WinRateRow[]
	/**
	 * Most first; empty until the event has 20 named losses, a row from 5 (the
	 * server's floors). Absent from a payload cached before api #321: read as empty.
	 */
	beaten_by?: BeatenByRow[]
	/**
	 * The lists at the start of the week, ids in rank order, for rank movement
	 * (api #193): `runs` keys are "<uma>-<style>", ranked from 100 races.
	 */
	previous?: { generated_at: string; umas: (number | null)[]; cards: (number | null)[]; runs: (string | null)[] } | null
	/**
	 * A limited answer only: what a shown row opens beyond its own list. `runs`,
	 * a shown built uma's other CM Runs rows; `umas`, a What wins uma's build
	 * shares. Never drawn as list rows.
	 */
	lookup?: { runs: WinRateRow[]; umas: TeamSharesData["umas"] }
}

export interface PlayersRankingsPayload extends LimitedTag {
	generated_at: string
	/** Each of the players who use the calculator. */
	/** A COUNT of people per uma, the one list that sends one (owner, 2026-11-13; backend rankings_shares.py). */
	favourites: Array<{ uma: number; people: number }>
	/** Favourite umas in order at the start of the week, for rank movement (api #193). */
	previous?: { generated_at: string; favourites: (number | null)[] } | null
	/** `share`: of every player, those who set the rank; a row's, of those who set it. */
	ranks: Array<{ label: string; share: number; rows: Array<{ name: string; share: number }> }>
	/** `default_on`: whether a new account starts with it on. */
	income: Array<{ key: string; label: string; share: number; default_on?: boolean }>
	/**
	 * Per Team Trials class, highest first: the MEDIAN carats held and pulls
	 * planned (null when nobody in it plans). A class of one is never sent.
	 */
	budget?: Array<{ name: string; carats: number | null; pulls: number | null }>
	selectors: Array<{
		campaign: string
		label: string
		/** Of every player, those who plan to buy it. */
		buyers: number
		/** Of the buyers, those who have picked what to take. */
		picked: number
		/** `share`: of those who picked, the ones who picked this. */
		top: Array<{ uma?: number; card?: number; share: number }>
		/** From the campaign's derived dates. */
		status?: "on_sale" | "upcoming" | "past"
		end_date?: string | null
	}>
}

/** An uma's share of the lineups a Team Trials list counts. */
export interface TrialsShareRow {
	uma: number
	share: number
}

/**
 * An uma's average score in a race's stored matches, the game's figure with
 * bonuses, in whole points. From 10 runs she is `ranked` (sorted by average);
 * thinner rows follow, most runs first. `marks` is how much to trust it.
 */
export interface TrialsScoreRow {
	uma: number
	average: number
	marks: 1 | 2 | 3
	ranked: boolean
}

/** A skill (the site's id): `rate`, its fires out of the runners carrying it; `carried`, its share of runners. */
export interface TrialsSkillRow {
	skill: number
	rate: number
	carried: number
}

/** A support card's share of the fielded veterans' decks. */
export interface TrialsCardRow {
	card: number
	share: number
}

/**
 * Across every player (backend analytics/team_trials_sitewide.py): no floor,
 * so these are sent under the lineup lists' floor too. Optional: a payload
 * from before they existed has none.
 */
export interface TrialsSitewide {
	skills?: TrialsSkillRow[]
	cards?: TrialsCardRow[]
	/** An uma's share of the fielded veterans with a lineage, as a parent. */
	parents?: TrialsShareRow[]
}

/** One uma's own veterans: her top cards and parents, for an opened row of hers. */
export interface TrialsUmaTraining {
	uma: number
	cards: TrialsCardRow[]
	parents: TrialsShareRow[]
}

/**
 * One race of GET /rankings/team-trials. Every share is out of the lineups
 * with a runner in THIS race, so a player still building Dirt does not pull
 * Sprint's shares down.
 */
export interface TrialsRankingsRace extends TrialsSitewide {
	race: TrialsRaceKey
	/** How many more lineups the race waits for before it is listed; 0 once it is. */
	needs: number
	umas: TrialsShareRow[]
	/** The uma in the race's first place. */
	aces: TrialsShareRow[]
	/** Each strategy's share of the race's runners; empty under the floor. */
	styles: Partial<Record<TrialsStyle, number>>
	/** Of the lineups with three runners here, the share on three different strategies; null under its own floor. */
	spread: number | null
	scores?: TrialsScoreRow[]
}

/**
 * GET /rankings/team-trials (backend rankings_shares.team_trials_shares): who
 * players run in their saved Current lineups, linked veterans only. A list
 * drawn from fewer than `floor` lineups is not sent, and `needs` is the one
 * figure here that is not a share: how many more lineups it waits for.
 */
export interface TeamTrialsRankingsPayload extends LimitedTag, TrialsSitewide {
	generated_at: string
	floor: number
	needs: number
	/** In any race, most run first. */
	umas: TrialsShareRow[]
	/** The game's race order. */
	by_race: TrialsRankingsRace[]
	/** Each uma's own deck and parents. A free reader gets the umas of the race lists sent. */
	by_uma?: TrialsUmaTraining[]
	/** The lists at the start of the week, ids in rank order: `umas`, and one per race. */
	previous?: ({ generated_at: string; umas?: (number | null)[] } & Partial<Record<TrialsRaceKey, (number | null)[]>>) | null
}
