import type { ReactNode, RefObject } from "react"
import { BeforeChange } from "../BeforeChange"
import { useFullOnly } from "../play"

const loadGlide = () => import("./filterGlide")

/**
 * Round a list whose tiles slide to their new places when a filter or a sort
 * changes it, on Full. `on` says what the list was asked for, the search left
 * out: a list that moved at every letter could not be read while typing.
 *
 * It adds no element, and no tile knows of it.
 */
export function GlidingList({ on, list, children }: { on: string; list: RefObject<HTMLElement | null>; children: ReactNode }) {
	const glide = useFullOnly(loadGlide)
	const look = glide && (() => (list.current ? glide.beforeFilter(list.current) : () => {}))
	return <BeforeChange on={on} look={look}>{children}</BeforeChange>
}
