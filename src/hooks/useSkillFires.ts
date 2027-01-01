import { useEffect, type RefObject } from "react"
import { useMotionCode } from "../motion/play"

const loadSkillFires = () => import("../motion/library/skillFires")

/** Unless Animations are on None, a skill's page plays its How It Works row in the order a race runs it (motion/library/skillFires.ts). */
export function useSkillFires(how: RefObject<HTMLElement | null>, skillId: number): void {
	const fires = useMotionCode(loadSkillFires)
	useEffect(() => (how.current && fires ? fires.watchSkill(how.current) : undefined), [how, fires, skillId])
}
