/**
 * CM Runs on the umadump watch (notes/cm-runs-plan-2.md, PR 6;
 * notes/umadump-watch-plan.md): umadump writes one file per Champions Meeting
 * race, and each that lands while watching is saved on its ticket, on whatever
 * /app page the player has open, a hidden tab included. Reading a file is
 * utils/gameImport/umadumpReplays.ts (only the player's own three and the
 * winner ever leave it); tickets and merging are utils/replayTickets.ts, the
 * same rules "Fill from replays" previews.
 *
 * WHAT IS SAVED, AND WHAT IS ONLY COUNTED (watchStep)
 *   - A race that landed while watching and adds cleanly: saved at once.
 *   - One that was there when the watch began (it may be another day's, already
 *     typed in by hand) is only counted, "3 replays need a look", with a link
 *     to CM Runs, which opens the preview on the folder's files. It is saved
 *     here only along with a race that landed on the same ticket after it: the
 *     ticket's races are numbered together.
 *   - One that disagrees with a ticket the player logged leaves that ticket
 *     alone and goes to the day's next free one, as in the preview. With none
 *     free it is counted.
 * A tapped result is never overwritten: the save merges onto the ticket as the
 * SERVER has it at that moment (saveOnServerRuns), since a tap may have been
 * made on another device hours after this page read the runs.
 *
 * WHICH MEETING. The one that was on when the race was run, from the file's
 * time, whatever event any page shows. "Needs a look" is only ever about the
 * meeting that started last: umadump never empties the folder, and a line about
 * a meeting from the summer would never go away.
 *
 * WHAT IT REMEMBERS (`kept`) is every race read, by file name, since a ticket is
 * five races and each look brings only the new one. A name is one race
 * (`<winner>-<time>s-<day>.json`, written once), so a look that finds no new
 * name asks nothing more of the folder than its listing.
 *
 * WHAT IT LOADS, it loads when a race needs it: the catalogue and the event's
 * runs, and the veterans and teams for a save. Outside a CM that is nothing.
 */

import { useEffect, useState } from "react"
import { useQueryClient, type QueryClient } from "@tanstack/react-query"
import { toast } from "sonner"
import type { CalculationConstants, ChampionsMeeting } from "../../types"
import type { PvpRunSlot } from "../../types/pvpRun"
import type { PvpTeamPayload } from "../../types/pvpTeam"
import { readReplayFile, type ReplayRace } from "../../utils/gameImport/umadumpReplays"
import { formatPvpEvent, pvpEventHref, refForRaceEvent, sameEvent } from "../../utils/pvpEvent"
import { cmAt, latestCm, mergeReplays, planReplays, replayContext, watchStep, type PlannedGroup } from "../../utils/replayTickets"
import { useCalculatorData } from "../CalculatorContext"
import { refusalText } from "../galleryFetchCalls"
import { pvpRunsQuery, saveOnServerRuns } from "../pvpRunQueries"
import { loadPvpCatalogue, pvpTeamsFetch } from "../pvpTeamFetchCalls"
import { HttpError } from "../queryClient"
import { championsFolderOf } from "../replayFolder"
import { trainedUmasQuery } from "../trainedUmaQueries"
import { isRefusal } from "./pollFolder"
import type { Kept, Look, ReaderProps, UmadumpReader } from "./reader"
import type { ReaderReport } from "./watchStatus"

const UNSAVED = "Your CM race wasn't saved."

/** How long after a failed read "needs a look" is worked out again: no page is there to offer the button. */
const LOAD_RETRY_MS = 60_000

/** One race of the folder. `fresh`: it landed while watching, and is not saved yet. */
interface HeldRace {
	race: ReplayRace
	fresh: boolean
}
interface ReadRace {
	name: string
	race: ReplayRace
}

/** What the page knows, as of its last render. */
interface Live {
	meetings: ChampionsMeeting[]
	constants: CalculationConstants
	report: ReaderReport
	onUnauthorized: () => void
}

const heldIn = (kept: Kept) => (kept.current ??= new Map<string, HeldRace>()) as Map<string, HeldRace>

async function readTeams(): Promise<PvpTeamPayload[]> {
	const response = await pvpTeamsFetch()
	if (!response.ok) throw new HttpError(response.status, await refusalText(response, UNSAVED))
	return (await response.json()) as PvpTeamPayload[]
}

/** "Day 4, Ticket 1, race 3": the races of the group that just landed. */
function describe(group: PlannedGroup, fresh: ReadonlySet<ReplayRace>): string {
	const { slot } = group
	if (slot?.stage !== "day") return "Finals"
	const numbers = group.races.flatMap((race, index) => (fresh.has(race) ? [index + 1] : []))
	return `Day ${slot.day}, Ticket ${slot.ticket}, ${numbers.length === 1 ? "race" : "races"} ${numbers.join(", ")}`
}

/** How many of the group's races the ticket lacks something of: a saved race beside a new one isn't counted. */
function unsaved({ outcome, races }: PlannedGroup): number {
	return outcome.status === "fill" ? outcome.added + Math.max(outcome.placed, outcome.named + outcome.settled) : races.length
}

/** The reader and its count, outside React: a save and a count both wait on the network in the middle. */
function watchCmRuns(client: QueryClient, held: Map<string, HeldRace>, now: Live) {
	let live = now
	let running = false
	let turn = 0
	let timer = 0

	const meetingAt = (at: number) => cmAt(live.meetings, live.constants, at)
	const heldOf = (event: ChampionsMeeting) => [...held.values()].filter(({ race }) => meetingAt(race.at)?.id === event.id)
	const freshIn = (races: HeldRace[]) => new Set(races.flatMap(({ race, fresh }) => (fresh ? [race] : [])))
	/** The meetings with a race not saved yet. */
	const freshMeetings = () => {
		const events = [...held.values()].flatMap(({ race, fresh }) => (fresh ? (meetingAt(race.at) ?? []) : []))
		return events.filter((event, index) => events.findIndex((other) => other.id === event.id) === index)
	}

	/** Every fresh race that adds cleanly, onto its ticket; one request per meeting. */
	const save = async (still: Look["still"]) => {
		for (const event of freshMeetings()) {
			const ref = refForRaceEvent(event)
			// Read, never through PvpTeamsProvider: asking it for teams also moves a guest's teams over.
			const [catalogue, veterans, teams] = await Promise.all([
				loadPvpCatalogue(),
				client.fetchQuery({ ...trainedUmasQuery, retry: false }),
				readTeams(),
			])
			const ctx = replayContext({
				event,
				constants: live.constants,
				umas: catalogue.umas,
				veterans,
				teams: teams.filter((team) => sameEvent({ kind: team.kind, id: team.event }, ref) && team.members.length > 0),
			})
			const races = heldOf(event)
			const fresh = freshIn(races)
			let groups: PlannedGroup[] = []
			const settle = (settled: PlannedGroup[]) => {
				const done = new Set(settled.flatMap((group) => group.races))
				for (const each of races) if (done.has(each.race)) each.fresh = false
			}
			try {
				const asked = await saveOnServerRuns(
					client,
					ref,
					(runs) => {
						const plan = planReplays(races.map(({ race }) => race), runs, ctx)
						groups = watchStep(plan, fresh).save
						// Logged by hand already, to the last detail.
						settle(plan.groups.filter((group) => group.outcome.status === "same"))
						return groups.map((group) => {
							const slot = group.slot as PvpRunSlot
							return { slot, change: (current) => mergeReplays(current, group.races, ctx, slot.stage === "final").content ?? current }
						})
					},
					still
				)
				if (!asked) return
			} catch (error) {
				// Never sent again on its own, so it holds up no later race: the player gets it as "needs a look".
				if (isRefusal(error)) settle(groups)
				throw error
			}
			settle(groups)
			const last = groups.at(-1)
			if (!last) continue
			const count = groups.reduce((sum, group) => sum + group.races.filter((race) => fresh.has(race)).length, 0)
			const text = describe(last, fresh)
			live.report({ last: { text, at: Date.now() } })
			// One notice, kept to the newest: a CM day is twenty races.
			toast.success(groups.length === 1 ? `CM race saved: ${text}.` : `${count} CM races saved.`, { id: "umadump-cm-runs" })
		}
	}

	/** Work out the waiting line, against the runs as they are now. */
	const count = async () => {
		const mine = ++turn
		const current = () => running && mine === turn
		window.clearTimeout(timer)
		try {
			const latest = latestCm(live.meetings, Date.now())
			const events = [...(latest ? [latest] : []), ...freshMeetings().filter((event) => event.id !== latest?.id)]
			for (const event of events) {
				const races = heldOf(event)
				if (races.length === 0) continue
				const ref = refForRaceEvent(event)
				const [catalogue, runs] = await Promise.all([
					loadPvpCatalogue(),
					// Read again only once a save, here or in another tab, made it stale.
					client.fetchQuery({ ...pvpRunsQuery(ref), staleTime: Infinity, retry: false }),
				])
				if (!current()) return
				// Which ticket a race fits doesn't hang on veterans or teams.
				const ctx = replayContext({ event, constants: live.constants, umas: catalogue.umas, veterans: [], teams: [] })
				const { look } = watchStep(planReplays(races.map(({ race }) => race), runs, ctx), freshIn(races))
				const need = look.reduce((sum, group) => sum + unsaved(group), 0)
				if (need === 0) continue
				live.report({
					waiting: {
						key: `${formatPvpEvent(ref)}:${need}`,
						text: need === 1 ? "1 replay needs a look" : `${need} replays need a look`,
						action: "Review",
						to: `${pvpEventHref(ref)}&view=runs`,
					},
				})
				return
			}
			live.report({ waiting: null })
		} catch (error) {
			if (!current()) return
			if (error instanceof HttpError && error.status === 401) live.onUnauthorized()
			else timer = window.setTimeout(() => void count(), LOAD_RETRY_MS)
		}
	}

	const reader: UmadumpReader<ReadRace> = {
		unsaved: UNSAVED,
		folderOf: championsFolderOf,
		wants: (names, settled) => names.filter((name) => !settled.has(name)),
		// A folder of a year's races costs their times, not their text.
		opens: (file, before) => {
			const meeting = meetingAt(file.lastModified)
			return meeting !== null && (!before || meeting.id === latestCm(live.meetings, Date.now())?.id)
		},
		read: async (json, file, account) => {
			const result = readReplayFile(json, file.lastModified, account)
			return result.kind === "race" ? { name: file.name, race: result.race } : null
		},
		take: async (items, { before, still }) => {
			// One held already is a save tried again.
			for (const { name, race } of items) if (!held.has(name)) held.set(name, { race, fresh: !before.has(name) })
			try {
				await save(still)
			} finally {
				void count()
			}
		},
	}

	return {
		reader: reader as UmadumpReader,
		/** Hand it what the page knows now. */
		know: (next: Live) => {
			live = next
		},
		/** Count again whenever a CM's runs change; returns what stops. */
		start: () => {
			running = true
			const unsubscribe = client.getQueryCache().subscribe((event) => {
				const [area, kind] = event.query.queryKey
				if (event.type !== "updated" || area !== "pvpRuns" || kind !== "cm") return
				if (event.action.type !== "success" && event.action.type !== "invalidate") return
				// After the write that caused it: a query's own events arrive in the middle of one.
				window.clearTimeout(timer)
				timer = window.setTimeout(() => void count(), 0)
			})
			void count()
			return () => {
				running = false
				unsubscribe()
				window.clearTimeout(timer)
			}
		},
	}
}

export function CmRunsReader({ kept, onReader, report, onUnauthorized }: ReaderProps) {
	const client = useQueryClient()
	const { championsMeetingData: meetings, calculationConstants: constants } = useCalculatorData()
	const [watch] = useState(() => watchCmRuns(client, heldIn(kept), { meetings, constants, report, onUnauthorized }))
	useEffect(() => watch.know({ meetings, constants, report, onUnauthorized }))
	useEffect(() => watch.start(), [watch])
	useEffect(() => onReader(watch.reader))
	return null
}
