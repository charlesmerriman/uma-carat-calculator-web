import type { ReactNode, RefObject } from "react"
import { BeforeChange } from "../BeforeChange"
import { useMotionCode } from "../play"

const loadFavorites = () => import("./favorites")

/** Round the favorites' list: a new one's frame turns rainbow, and a new order is moved to (favorites.ts). `ids` are theirs, in order. */
export function MovingFavorites({ ids, list, children }: { ids: readonly number[]; list: RefObject<HTMLElement | null>; children: ReactNode }) {
	const motion = useMotionCode(loadFavorites)
	const look = motion && (() => (list.current ? motion.beforeFavorites(list.current) : () => {}))
	return <BeforeChange on={ids.join()} look={look}>{children}</BeforeChange>
}
