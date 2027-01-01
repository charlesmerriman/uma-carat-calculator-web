import { useCallback, useLayoutEffect, useRef, type RefObject } from "react"
import { useMotionCode } from "../../motion/play"
import type { TeamMove } from "../../motion/pvp/teamMoves"
import type { PvpTeamMember } from "../../types/pvpTeam"

const loadTeamMoves = () => import("../../motion/pvp/teamMoves")

export interface TeamMotion {
	/** TeamGrid's box. */
	team: RefObject<HTMLDivElement | null>
	/** Say what is about to change, just before the edit. */
	before: (move: TeamMove) => void
	/** The drawer over the team closes. */
	uncovered: () => void
	/** A dragged card the team can't take, while it is still in hand, and where it was taken from. */
	refuse: (held: HTMLElement | null, home: HTMLElement | null | undefined) => void
}

/**
 * Unless Animations are on None, umas and cards go to their new places on My
 * Team (motion/pvp/teamMoves.ts), for the presses that say so and no other
 * edit: a removal and another team are there at once, and end what plays.
 */
export function useTeamMotion(members: PvpTeamMember[]): TeamMotion {
	const team = useRef<HTMLDivElement>(null)
	const motion = useMotionCode(loadTeamMoves)
	const play = useRef<(() => () => void) | null>(null)
	const end = useRef<(() => void) | null>(null)
	const drawn = useRef(members)
	// The first render after the press is the edit's.
	useLayoutEffect(() => {
		const plays = play.current
		play.current = null
		if (!plays && drawn.current === members) return
		drawn.current = members
		end.current?.()
		end.current = plays?.() ?? null
	})
	const before = useCallback((move: TeamMove) => {
		play.current = (team.current && motion?.beforeTeam(team.current, move)) ?? null
	}, [motion])
	const uncovered = useCallback(() => {
		if (team.current) motion?.uncovered(team.current)
	}, [motion])
	const refuse: TeamMotion["refuse"] = (held, home) => {
		if (held && home) motion?.refuse(held, home)
	}
	return { team, before, uncovered, refuse }
}
