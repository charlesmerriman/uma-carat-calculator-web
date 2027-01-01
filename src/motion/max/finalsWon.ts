import type { PvpRun, PvpRunContent } from "../../types/pvpRun"
import type { RaceEvent } from "../../types"
import { refForRaceEvent } from "../../utils/pvpEvent"
import { runShape } from "../../utils/pvpRuns"
import { isNew, remember } from "./onceEver"

/** The events whose card has been shown on this device. */
const KEY = "uma-planner-finals-cards"

const nameOf = (event: RaceEvent): string => {
	const { kind, id } = refForRaceEvent(event)
	return `${kind}-${id}`
}

export interface FinalsWon {
	/** Who won the race, or all three when the player didn't say: the catalogue ids. */
	umas: number[]
	group: "A" | "B" | null
	/** A race is logged, so the page has a picture to share. */
	hasRace: boolean
}

/**
 * The Finals this very change won, or null: the player's own tap that makes their
 * placement 1st, the first time for this event on this device.
 */
export function wonNow(event: RaceEvent, before: PvpRun | undefined, after: PvpRunContent): FinalsWon | null {
	if (!runShape(event).rounds || after.placement !== 1 || before?.placement === 1 || !isNew(KEY, nameOf(event))) return null
	const race = after.races.find((entry) => entry.race === 1)
	const winner = after.runners.find(({ position }) => position === race?.winner)
	const umas = (winner ? [winner] : after.runners).map(({ uma }) => uma)
	return umas.length === 0 ? null : { umas, group: after.finals_group || null, hasRace: race !== undefined }
}

export const cardShown = (event: RaceEvent): void => remember(KEY, [nameOf(event)])
