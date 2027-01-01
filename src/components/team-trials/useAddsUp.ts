import { useLayoutEffect, useRef } from "react"
import { useMaxCode } from "../../motion/play"
import { isJustRead, matchSeen } from "../../services/trialsMatchStore"
import type { TrialsMatch } from "../../utils/gameImport/umadumpTeamTrials"
import { TRIALS_RACES } from "../../utils/teamTrialsRating"

const load = () => import("../../motion/max/matchAddsUp")

/** Have it here by the time the match is read: its review is drawn with the press that saves it. */
export const useAddsUpCode = () => useMaxCode(load)

/** On Max a match that was just read adds up in its banner, once (motion/max/matchAddsUp.ts). */
export function useAddsUp(match: TrialsMatch) {
	const banner = useRef<HTMLElement>(null)
	const code = useAddsUpCode()
	useLayoutEffect(() => {
		if (!isJustRead(match)) return
		// Without its code the total is there to read from the first frame, and going back to 0 later would only be odd.
		if (!banner.current || !code) return matchSeen(match)
		const races = new Map(match.races.map((race) => [race.key, race.total]))
		const points = { races: TRIALS_RACES.flatMap((race) => races.get(race.key) ?? []), victory: match.victory, total: match.total }
		return code.addUp(banner.current, points, () => matchSeen(match))
	}, [match, code])
	return banner
}
