/**
 * The tabs inside a page: words, with a line under the open one (.page-tabs,
 * pieces.css). For a screen's own places (Calculator, Selectors, …) use
 * ScreenHeader instead: those are links to other addresses.
 *
 * KEYBOARD, as the ARIA tabs pattern has it: Tab lands on the open tab alone,
 * Left and Right move along the row (round the ends), Home and End jump, and
 * moving opens. The next Tab press goes on into the page.
 *
 *   <PageTabs idBase="posts" label="Your Posts" tabs={TABS} open={tab} onOpen={setTab} />
 *   <PageTabPanel idBase="posts" open={tab}>…</PageTabPanel>
 *
 * The two share `idBase`, which is how a screen reader ties the panel to its
 * tab: `posts-tab-<id>` and `posts-panel`.
 */

import type { KeyboardEvent, ReactNode } from "react"
import type { LucideIcon } from "lucide-react"

export interface PageTab<Id extends string> {
	id: Id
	label: string
	icon?: LucideIcon
	/** How many are behind it, after the label. */
	count?: number
}

export function PageTabs<Id extends string>({ idBase, label, tabs, open, onOpen, className = "" }: {
	idBase: string
	/** What the row is, for screen readers. */
	label: string
	tabs: ReadonlyArray<PageTab<Id>>
	open: Id
	onOpen: (id: Id) => void
	className?: string
}) {
	const move = (event: KeyboardEvent<HTMLButtonElement>, from: number) => {
		const to = {
			ArrowRight: (from + 1) % tabs.length,
			ArrowLeft: (from - 1 + tabs.length) % tabs.length,
			Home: 0,
			End: tabs.length - 1,
		}[event.key]
		if (to === undefined) return
		event.preventDefault() // Home and End would scroll the page
		onOpen(tabs[to].id)
		event.currentTarget.parentElement?.querySelectorAll<HTMLElement>('[role="tab"]')[to]?.focus()
	}

	return (
		<div role="tablist" aria-label={label} className={`page-tabs ${className}`}>
			{tabs.map(({ id, label: words, icon: Icon, count }, at) => (
				<button
					key={id}
					type="button"
					role="tab"
					id={`${idBase}-tab-${id}`}
					aria-selected={id === open}
					aria-controls={`${idBase}-panel`}
					tabIndex={id === open ? 0 : -1}
					onClick={() => onOpen(id)}
					onKeyDown={(event) => move(event, at)}
					className="page-tab"
				>
					{Icon && <Icon aria-hidden="true" />}
					{words}
					{count !== undefined && <span className="page-tab__count">{count}</span>}
				</button>
			))}
		</div>
	)
}

/** What the open tab shows. */
export function PageTabPanel({ idBase, open, className, children }: {
	idBase: string
	open: string
	className?: string
	children: ReactNode
}) {
	return (
		<div role="tabpanel" id={`${idBase}-panel`} aria-labelledby={`${idBase}-tab-${open}`} className={className}>
			{children}
		</div>
	)
}
