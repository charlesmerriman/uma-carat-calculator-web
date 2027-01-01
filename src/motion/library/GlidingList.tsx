import type { ReactNode, RefObject } from "react"
import { BeforeChange } from "../BeforeChange"
import { useMotionCode } from "../play"
import type { ListOf } from "./filterGlide"

const loadGlide = () => import("./filterGlide")

/**
 * Round a list whose tiles slide to their new places when a filter or a sort
 * changes it. `on` says what the list was asked for, the search left
 * out: a list that moved at every letter could not be read while typing. It changes
 * when the list does: one that waits for the server says what it is showing meanwhile.
 * `of` says what it is made of, if not tiles. `unless` says
 * whether this change is another animation's.
 *
 * It adds no element, and no tile knows of it. `pieces` finds them where they
 * aren't the list's own children (the Pulls tab has a grid for each month).
 */
export function GlidingList({ on, list, of, pieces, unless, children }: {
	on: unknown
	list: RefObject<HTMLElement | null>
	of?: ListOf
	pieces?: string
	unless?: () => boolean
	children: ReactNode
}) {
	const glide = useMotionCode(loadGlide)
	const look = glide && (() => (list.current && !unless?.() ? glide.beforeFilter(list.current, { of, pieces }) : () => {}))
	return <BeforeChange on={on} look={look}>{children}</BeforeChange>
}
