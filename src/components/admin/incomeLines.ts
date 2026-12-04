/**
 * The words for the engine's income parts (utils/incomeProjection.ts
 * `IncomePart`), shared by everything in Admin mode that draws them: the
 * trace card (TraceCard.tsx) and the Lab's Ledger (panel/lab/LabLedger.tsx).
 * One list, so a part is never called two things.
 */

import type { IncomePart } from "../../utils/incomeProjection"

/** A part's name, by its key. */
export const INCOME_LABELS: Record<string, string> = {
	daily: "Daily carats",
	team_trials: "Team Trials",
	club_rank: "Club rank",
	login_and_gifts: "Login and gifts",
	misc_earnings: "Misc earnings",
	daily_carat_pack: "Daily carat pack",
	training_pass: "Training pass",
	shop_tickets: "Shop tickets",
	events: "Event rewards",
	champions_meeting: "Champions Meetings, at your rank",
	league_of_heroes: "League of Heroes, at your rank",
	purchases: "Campaign purchases",
}

/**
 * Where a ledger entry's record is opened, by the ledger row's kind. An
 * "event" row is a StoryEvent's id (backend ledger.py `_event_rows`): game
 * events were folded into that table, and their own table is gone.
 */
export const ENTRY_RESOURCE: Record<string, string> = {
	event: "storyevent",
	champions_meeting: "championsmeeting",
	league_of_heroes: "leagueofheroes",
}

const round = (value: number) => Math.round(value).toLocaleString("en-US")

/** What a part or an entry pays, in words: "2,320 carats, 2 uma tickets". */
export function incomeAmounts(part: Pick<IncomePart, "freeCarats" | "paidCarats" | "umaTickets" | "supportTickets" | "ssrShards">): string {
	const out: string[] = []
	if (part.freeCarats) out.push(`${round(part.freeCarats)} carats`)
	if (part.paidCarats) out.push(`${round(part.paidCarats)} paid carats`)
	if (part.umaTickets) out.push(`${round(part.umaTickets)} uma tickets`)
	if (part.supportTickets) out.push(`${round(part.supportTickets)} support tickets`)
	if (part.ssrShards) out.push(`${round(part.ssrShards)} SSR shards`)
	return out.join(", ")
}
