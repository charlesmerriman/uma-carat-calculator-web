/**
 * The shape every filter of the feed shares: a field that shows what is
 * applied and opens a dialog of choices, the dialog, and a choice's tile. The
 * uma and card filters fill the dialog with a search and a grid of pictures
 * (the site's picker shape: OshiPicker, PvpCardPicker); the styles and
 * supporters filters put a few buttons in a small one.
 *
 * Only rendered once the catalogue is ready (the toolbar checks), and the
 * dialog only after a click, so nothing here touches `document` during a
 * prerender.
 */

import { useEffect, useRef, type ReactNode } from "react"
import { createPortal } from "react-dom"
import { ChevronDown, Search, X, type LucideIcon } from "lucide-react"
import { choiceClass } from "./galleryStyles"

export function GalleryFilterField({ label, applied, face, icon: Icon, empty, clearLabel, onClear, open, onOpen, children }: {
	/** "Filter by uma". */
	label: string
	/** What is applied, in words, or null for nothing. */
	applied: string | null
	/** The picture beside `applied`: her portrait, the card, the styles' dots. */
	face: ReactNode
	icon: LucideIcon
	/** "Any uma". */
	empty: string
	clearLabel: string
	onClear: () => void
	open: boolean
	onOpen: () => void
	/** The dialog, drawn while `open`. */
	children: ReactNode
}) {
	const triggerRef = useRef<HTMLButtonElement>(null)
	// Focus goes back to the field on close, so a keyboard user carries on
	// from where they opened it rather than from the top of the page.
	useEffect(() => {
		if (!open) return
		const trigger = triggerRef.current
		return () => trigger?.focus({ preventScroll: true })
	}, [open])

	return (
		<>
			{/* The border is on the wrapper so the X can sit inside the field as
			    a sibling of the trigger: a button inside a button is invalid. */}
			<div className="flex min-w-0 items-center rounded-md border border-gray-600 bg-gray-900 transition focus-within:border-brand hover:border-gray-500">
				<button
					ref={triggerRef}
					type="button"
					aria-haspopup="dialog"
					aria-label={`${label}: ${applied ?? empty.toLocaleLowerCase()}`}
					title={applied ?? undefined}
					onClick={onOpen}
					className="flex h-9 min-w-0 flex-1 items-center gap-2 pl-1.5 pr-2 text-left text-sm text-gray-100 outline-none"
				>
					{applied !== null ? (
						face
					) : (
						<span className="flex h-7 w-7 shrink-0 items-center justify-center rounded bg-gray-800 text-gray-400">
							<Icon className="h-4 w-4" aria-hidden="true" />
						</span>
					)}
					<span className="min-w-0 truncate">{applied ?? empty}</span>
					{/* Only when there is no X: the X already marks the right edge. */}
					{applied === null && <ChevronDown className="ml-auto h-4 w-4 shrink-0 text-gray-400" aria-hidden="true" />}
				</button>
				{applied !== null && (
					<button
						type="button"
						aria-label={clearLabel}
						title={clearLabel}
						onClick={onClear}
						className="mr-1 flex h-7 w-7 shrink-0 items-center justify-center rounded text-gray-400 transition hover:bg-gray-800 hover:text-gray-100"
					>
						<X className="h-4 w-4" />
					</button>
				)}
			</div>
			{open && children}
		</>
	)
}

export function GalleryFilterDialog({ label, title, search, small = false, onClose, children }: {
	/** The dialog's accessible name, the field's own: "Filter by uma". */
	label: string
	title: string
	search?: { value: string; placeholder: string; label: string; onChange: (value: string) => void }
	/** A few buttons rather than a grid: as narrow as they need. */
	small?: boolean
	onClose: () => void
	children: ReactNode
}) {
	const boxRef = useRef<HTMLElement>(null)
	const searches = search !== undefined
	// The search box takes the focus itself (autoFocus).
	useEffect(() => {
		if (!searches) boxRef.current?.focus()
	}, [searches])
	useEffect(() => {
		const closeOnEscape = (keydown: KeyboardEvent) => {
			if (keydown.key === "Escape") onClose()
		}
		window.addEventListener("keydown", closeOnEscape)
		return () => window.removeEventListener("keydown", closeOnEscape)
	}, [onClose])

	return createPortal(
		<div
			className="fixed inset-0 z-[10000] flex items-center justify-center bg-gray-950/75 p-4"
			onMouseDown={(mouse) => {
				if (mouse.target === mouse.currentTarget) onClose()
			}}
		>
			<section
				ref={boxRef}
				tabIndex={-1}
				role="dialog"
				aria-modal="true"
				aria-label={label}
				className={`flex max-h-[min(44rem,calc(100vh-2rem))] w-full flex-col overflow-hidden rounded-xl border border-edge bg-gray-800 shadow-2xl outline-none ${small ? "max-w-md" : "max-w-3xl"}`}
			>
				<header className="flex flex-wrap items-center gap-3 border-b border-gray-700 px-4 py-3">
					<h2 className="min-w-0 flex-1 text-base font-semibold text-gray-100">{title}</h2>
					{search && (
						<label className="relative order-1 w-full sm:order-none sm:w-64">
							<Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-gray-400" />
							<input
								autoFocus
								type="search"
								value={search.value}
								onChange={(change) => search.onChange(change.target.value)}
								placeholder={search.placeholder}
								aria-label={search.label}
								className="pvp-field w-full rounded border border-gray-600 bg-gray-900 py-2 pl-9 pr-3 text-sm text-gray-100 outline-none placeholder:text-gray-500 focus:border-brand"
							/>
						</label>
					)}
					<button
						type="button"
						aria-label="Close picker"
						onClick={onClose}
						className="flex h-9 w-9 items-center justify-center rounded-md border border-gray-600 text-gray-300 transition hover:bg-gray-700 hover:text-gray-100"
					>
						<X className="h-5 w-5" />
					</button>
				</header>
				<div className="min-h-0 flex-1 overflow-y-auto p-4">{children}</div>
			</section>
		</div>,
		document.body
	)
}

/** A picture choice in the grid: the art, its name and how many teams have it. */
export function PictureChoice({ face, name, note, current, onPick }: {
	face: ReactNode
	name: string
	note: string
	current: boolean
	onPick: () => void
}) {
	return (
		<button type="button" aria-pressed={current} onClick={onPick} className={`flex flex-col items-center p-2 text-center ${choiceClass(current)}`}>
			{face}
			<span className="mt-2 line-clamp-2 min-h-8 text-xs font-medium leading-tight text-gray-100">{name}</span>
			<span className="text-[10px] text-gray-400">{note}</span>
		</button>
	)
}

/** The grid of pictures, led by the "Any" choice while nothing is searched: a search is a hunt for one, so the reset would only be in the way. */
export function PictureChoices({ noMatch, any, children }: {
	/** Said when the search leaves nothing, else null. */
	noMatch: string | null
	any: ReactNode
	children: ReactNode
}) {
	if (noMatch) return <p className="py-12 text-center text-sm text-gray-400">{noMatch}</p>
	return (
		<div className="grid grid-cols-[repeat(auto-fill,minmax(7rem,1fr))] gap-3">
			{any}
			{children}
		</div>
	)
}
