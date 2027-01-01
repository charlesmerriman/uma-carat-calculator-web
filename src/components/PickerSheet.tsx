/**
 * The open list of a PickerSelect on a touch screen: a sheet from the bottom of
 * the screen, in place of react-select's floating menu.
 *
 * WHY NOT A FLOATING MENU. react-select pins its menu to the control with
 * `position: fixed` and re-measures it on every scroll event. iOS sends those
 * late, so the menu trailed its control by large jumps, and once the page was
 * pinch-zoomed the measurement was in the wrong coordinates and the menu landed
 * off screen. A sheet has nothing to follow: it belongs to the screen.
 *
 * The box is the browser's own modal <dialog>, as in GalleryModal.tsx (which has
 * the why): the top layer, the page inert behind it, Escape to the top dialog
 * alone. Its caller mounts it on a tap and unmounts it to close, so `document`
 * is never touched while prerendering.
 *
 * Pulled down by its head it closes (hooks/useSheetPull.ts). That moves the part
 * inside the frame: the frame itself follows the phone's keyboard.
 */

import { memo, useEffect, useId, useLayoutEffect, useMemo, useRef, useState } from "react"
import type { CSSProperties, KeyboardEvent, MouseEvent, ReactNode, RefObject } from "react"
import { createPortal } from "react-dom"
import { Check, X } from "lucide-react"
import { useSheetPull } from "../hooks/useSheetPull"

/** A list this short fits one phone screen, so it gets no search box. */
const SEARCH_FROM = 12

/** Rows round the current choice whose pictures are there on opening: a phone's screenful. */
const FIRST_ROWS = 14
/** How far outside the list's box a row counts as near once it scrolls. */
const NEAR_MARGIN = "400px 0px"

/** A heading and its options. A plain list is one group with no heading. */
export interface PickerGroup<Option> {
	heading?: ReactNode
	options: Option[]
}

interface PickerSheetProps<Option> {
	/** Names the list: the visible title, or the search box's words. */
	title: string
	groups: PickerGroup<Option>[]
	isCurrent: (option: Option) => boolean
	matches: (option: Option, query: string) => boolean
	/** `near` is false while the row is far off screen, when its pictures can wait. */
	renderOption: (option: Option, near: boolean) => ReactNode
	optionStyle: (option: Option) => CSSProperties
	/** An option was tapped. The caller closes the sheet. */
	onPick: (option: Option) => void
	onClose: () => void
	/** The control that opened it, which gets the focus back. */
	opener: HTMLElement
}

/**
 * Keeps `frame` over the part of the page that is on screen.
 *
 * A fixed element is laid out against the page's own viewport, which the iPhone
 * keyboard does not shrink (`dvh` doesn't either) and which a pinch-zoom leaves
 * partly off screen. `visualViewport` is what can be seen, so the frame takes
 * its place and size from there.
 *
 * Zoomed in, the frame is also drawn at 1 / zoom, so the sheet opens at its
 * normal size and fills the screen. Zooming further once it is open is left
 * alone, or pinching to read the list would do nothing.
 *
 * Written straight to the element: this runs through the whole keyboard
 * animation, and a render per frame would redraw the list each time.
 */
function useVisibleFrame(frameRef: RefObject<HTMLDivElement | null>) {
	useLayoutEffect(() => {
		const frame = frameRef.current
		const visible = window.visualViewport
		if (!frame || !visible) return // The classes' 100dvh stands in.
		let zoom = visible.scale
		const fit = () => {
			if (visible.scale > zoom + 0.01) return
			zoom = visible.scale
			frame.style.width = `${visible.width * zoom}px`
			frame.style.height = `${visible.height * zoom}px`
			const moved = visible.offsetLeft !== 0 || visible.offsetTop !== 0 || zoom !== 1
			// No transform in the ordinary case: it would put the list on a layer
			// of its own for nothing.
			frame.style.transform = moved
				? `translate(${visible.offsetLeft}px, ${visible.offsetTop}px) scale(${1 / zoom})`
				: ""
		}
		fit()
		visible.addEventListener("resize", fit)
		visible.addEventListener("scroll", fit)
		return () => {
			visible.removeEventListener("resize", fit)
			visible.removeEventListener("scroll", fit)
		}
	}, [frameRef])
}

/**
 * Holds the page still behind the sheet, without moving it.
 *
 * `overflow: hidden` on <html> keeps the scroll position. (The other common
 * lock, a `position: fixed` body, resets it to 0 and puts it back, which would
 * make the navbar's scroll listener show and hide its row.) iOS can still pan
 * the page under a modal while the keyboard is up, so a one-finger drag only
 * reaches the list, and only when the list has somewhere to scroll. Two fingers
 * are a pinch and always go through.
 */
function usePageLock(dialogRef: RefObject<HTMLDialogElement | null>, listRef: RefObject<HTMLDivElement | null>) {
	useLayoutEffect(() => {
		const dialog = dialogRef.current
		if (!dialog) return
		const root = document.documentElement
		const before = root.style.overflow
		root.style.overflow = "hidden"
		const onTouchMove = (touch: TouchEvent) => {
			const list = listRef.current
			const scrolls = !!list && list.contains(touch.target as Node) && list.scrollHeight > list.clientHeight
			if (touch.touches.length === 1 && !scrolls && touch.cancelable) touch.preventDefault()
		}
		// Not React's onTouchMove: that listener is passive and can't prevent.
		dialog.addEventListener("touchmove", onTouchMove, { passive: false })
		return () => {
			root.style.overflow = before
			dialog.removeEventListener("touchmove", onTouchMove)
		}
	}, [dialogRef, listRef])
}

interface RowProps<Option> {
	id: string
	option: Option
	current: boolean
	/** Where the arrow keys are (a keyboard on an iPad). */
	active: boolean
	near: boolean
	render: (option: Option, near: boolean) => ReactNode
	style: (option: Option) => CSSProperties
	onPick: (option: Option) => void
}

function RowBody<Option>({ id, option, current, active, near, render, style, onPick }: RowProps<Option>) {
	return (
		<div
			id={id}
			role="option"
			aria-selected={current}
			onClick={() => onPick(option)}
			style={style(option)}
			className={`flex min-h-12 cursor-pointer items-center gap-3 px-4 py-2 text-sm active:bg-gray-600 ${
				current ? "bg-gray-700 font-semibold" : ""
			} ${active ? "outline-2 -outline-offset-2 outline-brand" : ""}`}
		>
			<div className="min-w-0 flex-1">{render(option, near)}</div>
			{current && <Check aria-hidden="true" className="h-5 w-5 shrink-0 text-brand" />}
		</div>
	)
}

// Memoized so an arrow key redraws the two rows it touches and a letter in the
// search box only the rows it brings back. The cast keeps the generic, which memo()
// drops.
const Row = memo(RowBody) as typeof RowBody

export function PickerSheet<Option>({
	title,
	groups,
	isCurrent,
	matches,
	renderOption,
	optionStyle,
	onPick,
	onClose,
	opener,
}: PickerSheetProps<Option>) {
	const id = useId()
	const dialogRef = useRef<HTMLDialogElement>(null)
	const frameRef = useRef<HTMLDivElement>(null)
	const dimRef = useRef<HTMLDivElement>(null)
	const sheetRef = useRef<HTMLDivElement>(null)
	const headRef = useRef<HTMLDivElement>(null)
	const listRef = useRef<HTMLDivElement>(null)
	const [query, setQuery] = useState("")

	const searchable = groups.reduce((count, group) => count + group.options.length, 0) > SEARCH_FROM

	// What the search leaves. An option keeps its number from the whole list, so
	// its row is the same row (and is not redrawn) while the list narrows.
	const shown = useMemo(() => {
		let next = 0
		return groups
			.map((group) => ({
				heading: group.heading,
				rows: group.options.map((option) => ({ option, number: next++ })).filter(({ option }) => matches(option, query)),
			}))
			.filter((group) => group.rows.length > 0)
	}, [groups, matches, query])
	const rows = shown.flatMap((group) => group.rows)

	// The arrow keys' place in `rows`. -1 is "nowhere yet": no choice made, or the
	// search has changed the list.
	const [active, setActive] = useState(() => rows.findIndex(({ option }) => isCurrent(option)))
	// Drawn once an arrow key is used. Until then it sits on the current choice,
	// which has a tick already.
	const [keyed, setKeyed] = useState(false)
	const rowId = (number: number) => `${id}-${number}`

	// Every row is in the list from the start, so its height, a screen reader and
	// the scroll position are right at once. Only the pictures wait: creating a
	// few hundred of them was nine tenths of the time a long list took to open.
	// A row that has been near keeps them.
	const [near, setNear] = useState<ReadonlySet<number>>(() => {
		// The choice opens mid-list, except near either end.
		const first = Math.max(0, Math.min(active - FIRST_ROWS / 2, rows.length - FIRST_ROWS))
		return new Set(rows.slice(first, first + FIRST_ROWS).map((row) => row.number))
	})
	useEffect(() => {
		const list = listRef.current
		if (!list) return
		const observer = new IntersectionObserver(
			(entries) => {
				const arrived = entries.filter((entry) => entry.isIntersecting).map((entry) => Number(entry.target.id.slice(id.length + 1)))
				setNear((before) => (arrived.every((number) => before.has(number)) ? before : new Set([...before, ...arrived])))
			},
			{ root: list, rootMargin: NEAR_MARGIN }
		)
		list.querySelectorAll('[role="option"]').forEach((row) => observer.observe(row))
		return () => observer.disconnect()
	}, [shown, id])
	const activeId = rows[active] ? rowId(rows[active].number) : undefined

	useLayoutEffect(() => {
		const dialog = dialogRef.current
		const list = listRef.current
		if (!dialog || !list) return
		// The list takes the focus, never the search box: that would raise the
		// keyboard over half the options on every open. `autofocus` tells
		// showModal() so itself, or it would pick the box as the first field.
		list.setAttribute("autofocus", "")
		if (!dialog.open) dialog.showModal()
		list.focus({ preventScroll: true })
		return () => {
			if (dialog.open) dialog.close()
			// By hand: iOS never focuses a tapped button, so the browser has
			// nothing to go back to.
			if (opener.isConnected) opener.focus({ preventScroll: true })
		}
	}, [opener])
	// After showModal: before it nothing in the dialog has a size.
	useVisibleFrame(frameRef)
	usePageLock(dialogRef, listRef)
	useSheetPull({ dimRef, sheetRef, headRef, onClose })

	// The current choice opens in the middle of the list. scrollTop, not
	// scrollIntoView, which also scrolls whatever is around the list.
	useLayoutEffect(() => {
		const list = listRef.current
		const row = list?.querySelector<HTMLElement>('[aria-selected="true"]')
		if (list && row) list.scrollTop = row.offsetTop - (list.clientHeight - row.offsetHeight) / 2
	}, [])

	// Set by the arrow keys only, so a tap or the opening never scrolls the list.
	const followKeysRef = useRef(false)
	useEffect(() => {
		if (!followKeysRef.current || !activeId) return
		followKeysRef.current = false
		document.getElementById(activeId)?.scrollIntoView({ block: "nearest" })
	}, [activeId])

	const search = (next: string) => {
		setQuery(next)
		setActive(-1)
		if (listRef.current) listRef.current.scrollTop = 0
	}

	const moveTo = (index: number) => {
		followKeysRef.current = true
		setKeyed(true)
		setActive(Math.max(0, Math.min(rows.length - 1, index)))
	}

	const onKeyDown = (key: KeyboardEvent) => {
		// Escape is the dialog's cancel event; kept from any panel underneath.
		if (key.key === "Escape") return key.stopPropagation()
		const inSearch = key.target instanceof HTMLInputElement
		if (!inSearch && key.target !== listRef.current) return
		if (key.key === "ArrowDown") moveTo(active + 1)
		else if (key.key === "ArrowUp") moveTo(active - 1)
		else if (key.key === "Home" && !inSearch) moveTo(0)
		else if (key.key === "End" && !inSearch) moveTo(rows.length - 1)
		else if (key.key === "Enter" || (key.key === " " && !inSearch)) {
			if (rows[active]) onPick(rows[active].option)
			// The phone keyboard's own key puts the keyboard away, to see the list.
			else if (key.target instanceof HTMLInputElement) key.target.blur()
		} else return
		key.preventDefault()
	}

	const closeOnScrim = (click: MouseEvent) => {
		if (click.target === click.currentTarget) onClose()
	}

	// In <body>, so a drag that runs off the list has no page scroller above it.
	return createPortal(
		<dialog
			ref={dialogRef}
			aria-label={title}
			onCancel={(cancel) => {
				cancel.preventDefault()
				onClose()
			}}
			onKeyDown={onKeyDown}
			onClick={closeOnScrim}
			className="fixed inset-0 m-0 h-full max-h-none w-full max-w-none overflow-hidden bg-transparent p-0 text-gray-100 backdrop:bg-transparent"
		>
			{/* The dimming is a box and not the dialog's backdrop: that can only be told how far
			    the sheet is pulled through a variable on the dialog, which styles the whole list again. */}
			<div ref={dimRef} aria-hidden="true" className="pointer-events-none absolute inset-0 bg-gray-950/60" />
			<div
				ref={frameRef}
				onClick={closeOnScrim}
				className="absolute left-0 top-0 flex h-dvh w-full origin-top-left flex-col items-center justify-end"
			>
				{/* A list with a search box is always full height, so the box stays
				    where it is as the results shrink and as the keyboard comes up. */}
				<div
					ref={sheetRef}
					className={`flex w-full max-w-xl flex-col overflow-hidden rounded-t-2xl border-t border-gray-600 bg-gray-800 shadow-2xl ${
						searchable ? "h-[calc(100%-min(3rem,8%))]" : "max-h-[calc(100%-min(3rem,8%))]"
					}`}
				>
					<div ref={headRef} className="relative flex shrink-0 touch-none items-center gap-2 border-b border-gray-700 pb-2 pl-4 pr-2 pt-4">
						{/* Says that it can be pulled. */}
						<span aria-hidden="true" className="absolute left-1/2 top-1.5 h-1 w-9 -translate-x-1/2 rounded-full bg-gray-500" />
						{searchable ? (
							<input
								type="text"
								role="combobox"
								aria-expanded="true"
								aria-controls={`${id}-list`}
								aria-activedescendant={activeId}
								aria-autocomplete="list"
								aria-label={`Search ${title.toLowerCase()}`}
								placeholder={`Search ${title.toLowerCase()}`}
								value={query}
								onChange={(change) => search(change.target.value)}
								autoComplete="off"
								autoCorrect="off"
								spellCheck={false}
								enterKeyHint="search"
								// text-base: iOS zooms the page into any field under 16px.
								className="h-11 min-w-0 flex-1 rounded-lg border border-gray-600 bg-gray-700 px-3 text-base text-gray-100 outline-none placeholder:text-gray-400 focus:border-brand"
							/>
						) : (
							<h2 className="min-w-0 flex-1 text-base font-semibold">{title}</h2>
						)}
						<button
							type="button"
							aria-label="Close"
							onClick={onClose}
							className="flex h-11 w-11 shrink-0 items-center justify-center rounded-lg text-gray-300 active:bg-gray-700"
						>
							<X aria-hidden="true" className="h-5 w-5" />
						</button>
					</div>
					<div
						ref={listRef}
						id={`${id}-list`}
						role="listbox"
						aria-label={title}
						aria-activedescendant={activeId}
						tabIndex={0}
						// relative: the rows' offsetTop is measured from here.
						className="relative min-h-0 flex-1 divide-y divide-gray-700 overflow-y-auto overscroll-contain pb-[max(0.5rem,env(safe-area-inset-bottom))] outline-none"
					>
						{shown.map((group, position) => {
							const list = group.rows.map(({ option, number }) => (
								<Row
									key={number}
									id={rowId(number)}
									option={option}
									current={isCurrent(option)}
									active={keyed && rowId(number) === activeId}
									near={near.has(number)}
									render={renderOption}
									style={optionStyle}
									onPick={onPick}
								/>
							))
							if (!group.heading) return list
							return (
								<div key={`group-${position}`} role="group" aria-labelledby={`${id}-group-${position}`} className="divide-y divide-gray-700">
									<div id={`${id}-group-${position}`} className="px-4 pb-1 pt-3 text-xs font-semibold text-gray-400">
										{group.heading}
									</div>
									{list}
								</div>
							)
						})}
						{rows.length === 0 && <p className="px-4 py-6 text-center text-sm text-gray-400">No options</p>}
					</div>
				</div>
			</div>
		</dialog>,
		document.body
	)
}
