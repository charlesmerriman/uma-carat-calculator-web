import { useLayoutEffect, useRef, type RefObject } from "react"
import { useMotionCode } from "../../motion/play"
import type { Board } from "../../motion/pvp/rankUp"
import type { TrialsLineupKind, TrialsRaces } from "../../types/teamTrials"
import { type TrialsBook } from "../../utils/teamTrialsLineup"
import { TRIALS_RACES } from "../../utils/teamTrialsRating"

const loadRankUp = () => import("../../motion/pvp/rankUp")

/**
 * Unless Animations are on None, an edit plays on the board's Team Rank and slots
 * (motion/pvp/rankUp.ts): at once, or when the board is back from the race's
 * page the edit was made on. Only an edit: not the other lineup, and not the
 * umas, the veterans or a plan's letters arriving. The ref goes on the page's box.
 */
export function useRankUpMotion({ which, races, book, perRace, drawn }: {
	which: TrialsLineupKind
	races: TrialsRaces
	book: TrialsBook
	perRace: number
	/** The board is on screen. */
	drawn: boolean
}): RefObject<HTMLDivElement | null> {
	const page = useRef<HTMLDivElement>(null)
	const motion = useMotionCode(loadRankUp)
	const seen = useRef<{ board: Board; which: TrialsLineupKind; races: TrialsRaces; book: TrialsBook } | null>(null)
	useLayoutEffect(() => {
		const board = drawn && page.current ? motion?.readBoard(page.current) : null
		if (!motion || !board || !page.current) return
		const was = seen.current
		seen.current = { board, which, races, book }
		// A save coming back is a new lineup that says the same: whatever plays goes on.
		if (!was || JSON.stringify(was.board) === JSON.stringify(board)) return
		const edited = (was.races !== races || was.book.plansByKey !== book.plansByKey) && was.book.umasById === book.umasById && was.book.veteransById === book.veteransById
		if (was.which !== which || !edited) {
			motion.landRankUp()
			return
		}
		const runners = (lineup: TrialsRaces) =>
			TRIALS_RACES.flatMap((race) => Array.from({ length: perRace }, (_, index) => {
				const slot = lineup[race.key][index]
				return slot ? `${slot.uma} ${slot.trained_uma} ${slot.planned_runner}` : null
			}))
		const [before, after] = [runners(was.races), runners(races)]
		motion.playRankUp(page.current, was.board, board, after.flatMap((runner, index) => (runner && runner !== before[index] ? [index] : [])))
	}, [motion, which, races, book, perRace, drawn])
	return page
}
