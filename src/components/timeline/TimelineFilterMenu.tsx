/**
 * The Timeline bar's Filter button and its menu of checkboxes
 * (timelineFilter.ts has what they mean). The menu stays open while boxes are
 * ticked and closes on a click outside it, on Escape or on its button.
 *
 * Two housings, one body. From `sm` it drops from the button, never taller than
 * the room under it. Held upright, a phone gets a sheet at the foot of the
 * screen, where a thumb is: the button sits high on the page there, and a menu
 * hung from it would run past the fold.
 *
 * Reset is the bar's own button, in the search box beside this one. The sheet
 * covers the bar, so it carries the same button itself.
 */
import { useId, useLayoutEffect, useRef, useState, type ReactNode } from "react"
import { autoUpdate, offset, shift, size, useDismiss, useFloating, useInteractions } from "@floating-ui/react"
import { ChevronDown, ListFilter, RotateCcw, X } from "lucide-react"
import { useNarrowScreen } from "../../hooks/useNarrowScreen"
import {
	SHOW_ONLY_LABELS,
	bannerBoxes,
	combinedState,
	isFilterChanged,
	isPaidOnly,
	onlyWidens,
	setOnly,
	tickBoxes,
	tickState,
	type FilterOption,
	type ShowOnly,
	type TickState,
	type TimelineFilter,
} from "./timelineFilter"
import { controlButtonClass } from "./timelineShared"
import { useGrowMenu } from "../../utils/growFrom"

type FilterMenuProps = {
	/** The boxes the data can fill (filterOptions). */
	options: readonly FilterOption[]
	/** The "Show only" boxes the data can fill. */
	only: readonly ShowOnly[]
	filter: TimelineFilter
	/** `widens`: the list can only have grown. */
	onChange: (filter: TimelineFilter, widens: boolean) => void
	/** The bar's Reset, or null while nothing is set. Drawn by the phone's sheet. */
	onReset: (() => void) | null
}

/** The dropdown keeps at least this much height, even with little room under it. */
const MIN_MENU_HEIGHT = 240

export function TimelineFilterMenu(props: FilterMenuProps) {
	const [open, setOpen] = useState(false)
	const narrow = useNarrowScreen()
	const menuId = useId()
	const changed = isFilterChanged(props.filter)
	const { refs, floatingStyles, context } = useFloating({
		open: open && !narrow,
		onOpenChange: setOpen,
		placement: "bottom-end",
		whileElementsMounted: autoUpdate,
		middleware: [
			offset(6),
			shift({ padding: 8 }),
			size({
				padding: 12,
				apply({ availableHeight, elements }) {
					elements.floating.style.maxHeight = `${Math.max(MIN_MENU_HEIGHT, availableHeight)}px`
				},
			}),
		],
	})
	const { setReference, setFloating } = refs
	const menuRef = useGrowMenu(setFloating)
	const { getReferenceProps, getFloatingProps } = useInteractions([useDismiss(context)])

	return (
		<>
			<button
				ref={setReference}
				type="button"
				aria-label={changed ? "Filter events, changed" : "Filter events"}
				aria-expanded={open}
				aria-controls={open ? menuId : undefined}
				className={`tl-control ${controlButtonClass} relative shrink-0`}
				{...getReferenceProps({ onClick: () => setOpen((was) => !was) })}
			>
				<ListFilter className="h-4 w-4 text-brand" aria-hidden="true" />
				Filter
				<ChevronDown className={`h-4 w-4 text-gray-400 transition-transform ${open ? "rotate-180" : ""}`} aria-hidden="true" />
				{/* On the corner, taking no room: the bar never moves when it shows. */}
				{changed && (
					<span data-filter-changed="" aria-hidden="true" className="absolute -top-1 -right-1 h-2.5 w-2.5 rounded-full border border-gray-950 bg-brand" />
				)}
			</button>
			{open && !narrow && (
				<div
					ref={menuRef}
					id={menuId}
					role="group"
					aria-label="Filter events"
					style={floatingStyles}
					className="popup z-30 w-[34rem] max-w-[calc(100vw-1rem)] overflow-y-auto overscroll-contain p-3 text-left"
					{...getFloatingProps()}
				>
					<FilterBoxes {...props} />
				</div>
			)}
			{open && narrow && (
				<FilterSheet id={menuId} onReset={props.onReset} onClose={() => setOpen(false)}>
					<FilterBoxes {...props} />
				</FilterSheet>
			)}
		</>
	)
}

function FilterSheet({ id, onReset, onClose, children }: {
	id: string
	onReset: (() => void) | null
	onClose: () => void
	children: ReactNode
}) {
	const dialogRef = useRef<HTMLDialogElement>(null)
	const headingRef = useRef<HTMLHeadingElement>(null)

	// Layout effect so the cleanup runs while the element is still in the document.
	useLayoutEffect(() => {
		const dialog = dialogRef.current
		if (!dialog) return
		if (!dialog.open) dialog.showModal?.()
		headingRef.current?.focus()
		return () => {
			if (dialog.open) dialog.close()
		}
	}, [])

	return (
		<dialog
			ref={dialogRef}
			id={id}
			aria-label="Filter events"
			onCancel={(cancel) => {
				cancel.preventDefault()
				onClose()
			}}
			onMouseDown={(mouse) => {
				if (mouse.target === mouse.currentTarget) onClose()
			}}
			className="popup mt-auto mb-0 max-h-[85dvh] w-full max-w-none overflow-y-auto overscroll-contain rounded-b-none border-x-0 border-b-0 p-0"
		>
			{/* One height with or without Reset, so nothing below it moves. */}
			<div className="popup__head sticky top-0 z-10 h-14 bg-gray-800 py-0 pr-2">
				<h2 ref={headingRef} tabIndex={-1} className="popup__title mr-auto outline-none">
					Filter
				</h2>
				{onReset && (
					<button type="button" onClick={onReset} aria-label="Reset filters" className="inline-flex h-11 items-center gap-1.5 px-3 text-sm font-semibold text-brand">
						<RotateCcw className="h-4 w-4" aria-hidden="true" />
						Reset
					</button>
				)}
				<button type="button" onClick={onClose} aria-label="Close" className="inline-flex h-11 w-11 items-center justify-center text-gray-300">
					<X className="h-5 w-5" aria-hidden="true" />
				</button>
			</div>
			<div className="px-4 pt-3 pb-[calc(1rem+env(safe-area-inset-bottom))]">{children}</div>
		</dialog>
	)
}

function FilterBoxes({ options, only, filter, onChange }: FilterMenuProps) {
	const banners = bannerBoxes(options)
	const main = options.filter((option) => option.group === "main")
	const events = options.filter((option) => option.group === "event")
	const tick = (boxes: readonly FilterOption[], on: boolean) => onChange(tickBoxes(filter, options, boxes, on), on)
	const box = (option: FilterOption) => {
		const state = tickState(option, filter)
		return <Box key={option.key} label={option.label} state={state} onChange={() => tick([option], state !== "on")} />
	}
	const bannerState = combinedState(banners, filter)

	const paid = only.filter(isPaidOnly)
	const paidOn = paid.filter((kind) => filter.only.includes(kind)).length
	const paidState: TickState = paidOn === 0 ? "off" : paidOn === paid.length ? "on" : "some"
	const tickOnly = (boxes: readonly ShowOnly[], on: boolean) => {
		const next = setOnly(filter, options, boxes, on)
		onChange(next, onlyWidens(filter.only, next.only))
	}
	const onlyBox = (which: ShowOnly) => {
		const on = filter.only.includes(which)
		return <Box key={which} label={SHOW_ONLY_LABELS[which]} state={on ? "on" : "off"} onChange={() => tickOnly([which], !on)} />
	}

	return (
		<div className="grid gap-x-6 gap-y-4 sm:grid-cols-2">
			<div className="flex flex-col gap-4">
				{banners.length + main.length > 0 && (
					<BoxGroup title="Show" onAll={(on) => tick([...banners, ...main], on)}>
						{banners.length > 0 && (
							<Box label="Banners" state={bannerState} onChange={() => tick(banners, bannerState !== "on")} />
						)}
						{/* One type is no choice: Banners says it. */}
						{banners.length > 1 && (
							<div role="group" aria-label="Banner types" className="grid grid-cols-2 pl-6 max-sm:col-span-2 sm:grid-cols-1">
								{banners.map(box)}
							</div>
						)}
						{main.map(box)}
					</BoxGroup>
				)}
				{only.length > 0 && (
					<BoxGroup title="Show Only">
						{only.filter((which) => !isPaidOnly(which)).map(onlyBox)}
						{/* One kind is its own box, by its own name. */}
						{paid.length === 1 && onlyBox(paid[0])}
						{paid.length > 1 && (
							<>
								<Box label="Paid Banners" state={paidState} onChange={() => tickOnly(paid, paidState !== "on")} />
								<div role="group" aria-label="Paid banner types" className="grid grid-cols-2 pl-6 max-sm:col-span-2 sm:grid-cols-1">
									{paid.map(onlyBox)}
								</div>
							</>
						)}
					</BoxGroup>
				)}
			</div>
			{events.length > 0 && (
				<BoxGroup title="Event Types" onAll={(on) => tick(events, on)}>
					{events.map(box)}
				</BoxGroup>
			)}
		</div>
	)
}

function BoxGroup({ title, onAll, children }: {
	title: string
	/** Ticks or clears the whole group. Without it a group has no All and None. */
	onAll?: (on: boolean) => void
	children: ReactNode
}) {
	return (
		<div role="group" aria-label={title}>
			<div className="mb-1 flex h-8 items-center gap-1 border-b border-gray-700 sm:h-7">
				<span className="field-label mr-auto">{title}</span>
				{onAll &&
					([["All", true], ["None", false]] as const).map(([label, on]) => (
						<button
							key={label}
							type="button"
							onClick={() => onAll(on)}
							aria-label={`${title}: ${label}`}
							className="h-full rounded px-2 text-xs font-semibold text-brand transition hover:text-brand/75 max-sm:px-3 max-sm:text-sm"
						>
							{label}
						</button>
					))}
			</div>
			<div className="grid grid-cols-2 gap-x-2 sm:grid-cols-1">{children}</div>
		</div>
	)
}

function Box({ label, state, onChange }: { label: string; state: TickState; onChange: () => void }) {
	return (
		<label className="flex min-h-11 cursor-pointer items-center gap-2.5 rounded-md px-1.5 py-1 text-sm leading-tight text-gray-100 transition hover:bg-gray-700 sm:min-h-0">
			<input
				type="checkbox"
				checked={state === "on"}
				// The dash is a property, not an attribute, so it is set by hand.
				ref={(input) => {
					if (input) input.indeterminate = state === "some"
				}}
				onChange={onChange}
				// The browser's dark drawing on a dark theme: its light one leaves a
				// clear box solid white, louder there than a ticked one.
				className="h-4 w-4 shrink-0 accent-brand max-sm:h-5 max-sm:w-5 in-data-[theme-mode=dark]:scheme-dark"
			/>
			<span className="min-w-0">{label}</span>
		</label>
	)
}
