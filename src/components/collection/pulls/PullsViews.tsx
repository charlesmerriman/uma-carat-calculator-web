import { type ReactNode, type RefObject } from "react"
import { flushSync } from "react-dom"
import { useReducedMotion } from "framer-motion"
import { LayoutGrid, Rows3 } from "lucide-react"
import { usePullsView, type PullsView } from "../../../hooks/usePullsView"
import { beforeStretch } from "./stretch"

const VIEWS: Array<{ id: PullsView; label: string; icon: typeof LayoutGrid }> = [
	{ id: "tiles", label: "Tiles", icon: LayoutGrid },
	{ id: "rows", label: "Rows", icon: Rows3 },
]

/** Tiles or full-width rows. Nothing on a screen with room for one column only. */
export function PullsViewSwitch({ list }: { list: RefObject<HTMLElement | null> }) {
	const { view, canSwitch, choose } = usePullsView()
	const reduceMotion = useReducedMotion()
	if (!canSwitch) return null
	const pick = (next: PullsView) => {
		if (next === view) return
		const navbar = document.querySelector("[data-sticky-navbar]")?.getBoundingClientRect().bottom ?? 0
		const play = list.current && beforeStretch(list.current, Math.max(0, navbar))
		// The new shape has to be on the page before it can be measured.
		flushSync(() => choose(next))
		play?.(!reduceMotion)
	}
	return (
		<div role="group" aria-label="View" className="inline-flex h-9 items-stretch rounded-lg border border-gray-600 bg-gray-800 p-0.5">
			{VIEWS.map(({ id, label, icon: Icon }) => (
				<button
					key={id}
					type="button"
					aria-pressed={view === id}
					aria-label={label}
					title={label}
					onClick={() => pick(id)}
					className={`flex w-8 items-center justify-center rounded-md transition ${view === id ? "bg-gray-700 text-brand" : "text-gray-300 hover:text-gray-100"}`}
				>
					<Icon className="h-4 w-4" aria-hidden="true" />
				</button>
			))}
		</div>
	)
}

/** The months, in the chosen view. It takes them as children, so a switch redraws this one element and none of theirs. */
export function PullsViewList({ list, children }: { list: RefObject<HTMLDivElement | null>; children: ReactNode }) {
	const { view } = usePullsView()
	return (
		<div ref={list} data-view={view} className="flex flex-col gap-4">
			{children}
		</div>
	)
}
