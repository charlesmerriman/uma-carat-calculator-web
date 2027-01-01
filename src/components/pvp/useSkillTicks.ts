import { useEffectEvent, useLayoutEffect, useRef, type RefObject } from "react"
import { GLIDE_MS, afterAnswer, useMotionCode } from "../../motion/play"
import type { NewCount, NewTick } from "../../motion/pvp/skillTicks"

const loadSkillTicks = () => import("../../motion/pvp/skillTicks")

/**
 * The skills that had their tick when Recommended Skills was last looked at, this visit:
 * what is new since then gets drawn. `team` is undefined before the first look, null for
 * an event with no team yet, whose first card makes one.
 */
export interface SeenTicks {
	team?: string | null
	skills: Set<number>
}

const isOther = (seen: SeenTicks, team: string | null) => seen.team !== team && seen.team !== null

/** Starts from what the team has when its page opens, or when it is switched to. */
export function useSeenTicks(team: string | null, isReady: boolean, ticked: () => Iterable<number>): RefObject<SeenTicks> {
	const seen = useRef<SeenTicks>({ skills: new Set() })
	useLayoutEffect(() => {
		if (!isReady) return
		if (isOther(seen.current, team)) seen.current.skills = new Set(ticked())
		seen.current.team = team
	})
	return seen
}

/** From here up the panel stands beside the team (SidePanel.tsx), and below it in a drawer. */
const DOCKS_FROM = "(min-width: 96rem)"

/** The drawer is as good as in. */
const DRAWER_MS = 160

/**
 * Unless Animations are on None, the new ticks are drawn and the counts roll
 * (motion/pvp/skillTicks.ts): beside the team once the card has flown to its slot, and in the drawer once that has come in.
 * Returns the ref for the panel's rows (`data-skill`, `data-team-tick`, `data-figure`).
 */
export function useSkillTicks(seen: RefObject<SeenTicks>, team: string | null, isDocked: boolean): RefObject<HTMLDivElement | null> {
	const panel = useRef<HTMLDivElement>(null)
	const code = useMotionCode(loadSkillTicks)
	const end = useRef<(() => void) | null>(null)
	// Kept, and not asked in the frame that answers a press: the question alone has the browser work the page's styles out.
	const isBeside = useRef(false)
	useLayoutEffect(() => {
		const docks = window.matchMedia(DOCKS_FROM)
		const look = () => { isBeside.current = docks.matches }
		look()
		docks.addEventListener("change", look)
		return () => docks.removeEventListener("change", look)
	}, [])
	const look = useEffectEvent((delay: number) => {
		const sections = panel.current?.querySelectorAll("section")
		// The docked copy is there on a phone too, out of sight.
		if (!sections?.length || isOther(seen.current, team) || (isDocked && !isBeside.current)) return
		const { skills } = seen.current
		const ticks: NewTick[] = []
		const counts: NewCount[] = []
		let isNew = false
		sections.forEach((group, section) => {
			let was = 0
			let now = 0
			for (const row of group.querySelectorAll<HTMLElement>("[data-skill]")) {
				const skill = Number(row.dataset.skill)
				const tick = row.querySelector<HTMLElement>("[data-team-tick]")
				if (skills.has(skill)) was += 1
				if (tick) now += 1
				if (Boolean(tick) === skills.has(skill)) continue
				isNew = true
				if (tick) {
					ticks.push({ tick, section })
					skills.add(skill)
				} else skills.delete(skill)
			}
			const figure = group.querySelector<HTMLElement>("h3 [data-figure]")
			if (figure && was !== now) counts.push({ figure, was, section })
		})
		if (!isNew) return
		end.current?.()
		end.current = code?.playTicks(ticks, counts, delay) ?? null
	})
	const isIn = useRef(isDocked)
	useLayoutEffect(() => { if (isIn.current) look(isDocked ? GLIDE_MS : 0) })
	// The drawer's own first frame has none of it in the window yet, and is the one that answers the press.
	useLayoutEffect(() => {
		if (isDocked) return
		return afterAnswer(() => {
			isIn.current = true
			look(DRAWER_MS)
		})
	}, [isDocked])
	useLayoutEffect(() => () => end.current?.(), [])
	return panel
}
