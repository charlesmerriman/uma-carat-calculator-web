/**
 * A list's grid with its group headings and the thumb index down its left
 * edge, as a printed encyclopedia has them (the redesign,
 * notes/encyclopedia-redesign-plan.md). Letters when sorted by name; a
 * quarter, an id block, a rarity, a grade or a value for the other sorts
 * (utils/encyclopediaGroups.ts says which).
 *
 * Filtered or not, once the list has MIN_GROUPED_TILES tiles. `groupsFor`
 * decides; with no groups (a shorter list) this draws the plain grid.
 *
 * A TILE KEEPS ITS ELEMENT whatever a search, a filter or a sort does round
 * it: headings and tiles are one run of siblings with keys of their own, never
 * a run per group. A run per group made every tile again each time a list
 * gained or lost its headings, or a tile changed group.
 */

import type { ReactNode, Ref } from "react"
import { firstRows, groupId, indexEntries, rowsBefore, type ListGroup } from "../../utils/encyclopediaGroups"
import { useTilesDrawn } from "../../hooks/useEncyclopediaMotion"
import { scrollBehavior } from "../../services/motionStore"

/**
 * `limit` draws only the first rows (the Skills list, a page at a time); the
 * index still lists every group, and a jump to one not drawn yet asks
 * `onReveal` for enough rows to reach it, then scrolls once it is drawn.
 */
export function GroupedGrid<T>({ scope, items, groups, tile, noun, className, listRef, limit, onReveal }: {
	scope: string
	items: T[]
	groups: ListGroup<T>[] | null
	/** One tile, keyed by its row's id. */
	tile: (item: T) => ReactNode
	noun: [string, string]
	className: string
	listRef?: Ref<HTMLUListElement>
	limit?: number
	onReveal?: (rows: number) => void
}) {
	const drawn = groups && limit !== undefined ? firstRows(groups, limit) : groups
	useTilesDrawn()
	const reveal = groups && onReveal ? (key: string) => onReveal(rowsBefore(groups, key)) : undefined
	return (
		<div className="enc-listwrap">
			{groups && <GroupIndex scope={scope} groups={groups} reveal={reveal} />}
			<ul ref={listRef} className={className}>
				{drawn
					? drawn.flatMap((group) => [
						// A tile's key is its row's id, so a heading's says it is one.
						<GroupHeading key={`heading:${group.key}`} scope={scope} group={group} noun={noun} />,
						...group.items.map(tile),
					])
					: (limit !== undefined ? items.slice(0, limit) : items).map(tile)}
			</ul>
		</div>
	)
}

/**
 * A group's heading inside the grid: it spans the row. `role="presentation"`
 * keeps it out of the list's items for a screen reader; the heading inside
 * still names the run. A long label ("Q3 2025") is set a size down from a
 * letter, and a tail group's ("No date") smaller again.
 */
function GroupHeading<T>({ scope, group, noun }: { scope: string; group: ListGroup<T>; noun: [string, string] }) {
	const count = group.total ?? group.items.length
	const extra = [group.note, group.mark].filter(Boolean).join(", ")
	return (
		<li
			role="presentation"
			id={groupId(scope, group.key)}
			className="enc-letter"
			data-tone={group.tone}
			data-size={group.tail ? "tail" : group.label.length > 3 ? "long" : undefined}
		>
			<h2>{group.label}</h2>
			<span>
				{count} {count === 1 ? noun[0] : noun[1]}
				{extra && ` · ${extra}`}
			</span>
		</li>
	)
}

/** The thumb index: one button per index label the list has, jumping to its first heading. Wide screens only. */
function GroupIndex<T>({ scope, groups, reveal }: { scope: string; groups: ListGroup<T>[]; reveal?: (key: string) => void }) {
	const entries = indexEntries(groups)
	// Years and ids ("2025", "100") need a wider column than letters.
	const wide = entries.some((entry) => entry.label.length > 2)
	if (entries.length === 0) return null
	const jump = (key: string) => {
		const scroll = () => document.getElementById(groupId(scope, key))?.scrollIntoView({ behavior: scrollBehavior(), block: "start" })
		if (document.getElementById(groupId(scope, key)) || !reveal) return scroll()
		// Not drawn yet: draw up to it, then scroll once React has painted it.
		reveal(key)
		requestAnimationFrame(() => requestAnimationFrame(scroll))
	}
	return (
		<nav aria-label="Jump to a section" className={wide ? "enc-index enc-index--wide" : "enc-index"}>
			{entries.map((entry) => (
				<button
					key={entry.key}
					type="button"
					onClick={() => jump(entry.key)}
				>
					{entry.label}
				</button>
			))}
		</nav>
	)
}
