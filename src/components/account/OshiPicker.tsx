import { useEffect, useRef, useState } from "react"
import { createPortal } from "react-dom"
import { Lock, Search, X } from "lucide-react"
import { OguriSpinner } from "../OguriSpinner"
import { umasFetch } from "../../services/umasFetchCalls"
import type { OshiOption } from "../../types/account"
import { FramedUma } from "../FramedUma"
import { useOshiPickIds } from "../../hooks/useOshiIds"
import { nameMatches } from "../../utils/searchText"
import { nicknamesOf, outfitCharacter, type CharacterNicknameMap } from "../../utils/characterNicknames"
import { loadPvpCatalogue } from "../../services/pvpTeamFetchCalls"

/**
 * The modal for choosing a favorite uma ("oshi" in the code and on the wire;
 * "your favorite uma musume" on screen): a search box over a grid of art tiles, the
 * same browse-and-search shape as the Selectors page's card pickers
 * (SelectorTargetPicker, StepUpSelectionPicker). Those two are bound to the
 * calculator's banner catalogue and to a ticket; this one is bound to GET /umas
 * and to nothing else, which is why it is its own component rather than a
 * third caller of theirs.
 *
 * Opened for ONE slot at a time. `currentId` is the uma already in that slot
 * (marked, still clickable — a no-op pick is harmless); `takenIds` are the umas
 * in the person's other slots, which are disabled rather than hidden, so the
 * grid does not appear to be missing anyone. The server refuses a duplicate
 * anyway; the disabled tile just saves the round trip. Costume variants are
 * disabled the same way while `variantsLocked` (a free account), labelled
 * "Supporters only", so the perk is visible rather than the list quietly
 * shorter; the server enforces it (`account.oshi_variants` is its answer).
 *
 * The catalogue is fetched when the dialog first opens, not when the page
 * mounts: most visits to /account never open it, and a few hundred rows are
 * not worth loading on the chance. It is kept for the life of the page, so a
 * second open is instant.
 *
 * The parent owns the write. `onChoose` resolves to whether the PATCH
 * succeeded, and the dialog closes only on true, so a refused pick (the parent
 * has already shown why) leaves the grid open rather than closing on a picture
 * that did not change. A boolean rather than a rejection, because "the server
 * said no" is an outcome here, not an exception.
 *
 * Portaled to document.body and only ever rendered from a click handler, so
 * nothing here runs during a prerender (the page is not prerendered anyway).
 */

interface OshiPickerProps {
	open: boolean
	/** The uma already in the slot being edited, to mark its tile. */
	currentId: number | null
	/** Umas in the person's other slots: shown, but not pickable twice. */
	takenIds: number[]
	/** True for a free account: costume variants are shown locked. */
	variantsLocked: boolean
	/** One line under the title saying what this pick becomes. */
	description: string
	onClose: () => void
	onChoose: (uma: OshiOption) => Promise<boolean>
}

type Catalogue =
	| { state: "idle" }
	| { state: "loading" }
	| { state: "error" }
	| { state: "ready"; options: OshiOption[] }

export const OshiPicker: React.FC<OshiPickerProps> = ({
	open,
	currentId,
	takenIds,
	variantsLocked,
	description,
	onClose,
	onChoose,
}) => {
	const [catalogue, setCatalogue] = useState<Catalogue>({ state: "idle" })
	const oshiIds = useOshiPickIds()
	const [search, setSearch] = useState("")
	const [saving, setSaving] = useState<number | null>(null)
	// Whether the catalogue has ever arrived, as a ref rather than read from
	// `catalogue` inside the effect. The effect below must NOT depend on the
	// catalogue state: it used to, and setting "loading" then re-ran the effect,
	// whose cleanup aborted the request it had just started. The abort was
	// swallowed as expected, nothing ever left "loading", and the spinner was
	// permanent. Reproduced by AccountPage.test's abort-aware umas mock.
	const loaded = useRef(false)
	// Bumped by the Retry button to run the effect again after an error.
	const [attempt, setAttempt] = useState(0)

	// Load once, on first open. A failed load is retried from the button in the
	// error state rather than on every open, so a dead API is not hammered.
	// Closing mid-load aborts; the next open starts a fresh request.
	useEffect(() => {
		if (!open || loaded.current) return undefined
		const controller = new AbortController()
		setCatalogue({ state: "loading" })
		const load = async (): Promise<void> => {
			try {
				const response = await umasFetch(controller.signal)
				if (!response.ok) throw new Error(`GET /umas failed: ${response.status}`)
				const options = (await response.json()) as OshiOption[]
				loaded.current = true
				setCatalogue({ state: "ready", options })
			} catch {
				if (!controller.signal.aborted) setCatalogue({ state: "error" })
			}
		}
		void load()
		return () => controller.abort()
	}, [open, attempt])

	// Search-only nicknames (utils/characterNicknames.ts). The account page is
	// outside /app, so it has no /calculator-data: the PvP catalogue's copy of
	// the map, asked for on the first open only. An extra: a failure leaves
	// the search matching names alone.
	const [nicknames, setNicknames] = useState<CharacterNicknameMap | undefined>(undefined)
	useEffect(() => {
		if (!open || nicknames) return undefined
		let live = true
		loadPvpCatalogue()
			.then((loadedCatalogue) => {
				if (live) setNicknames(loadedCatalogue.character_nicknames ?? {})
			})
			.catch(() => undefined)
		return () => {
			live = false
		}
	}, [open, nicknames])

	useEffect(() => {
		if (!open) return undefined
		const closeOnEscape = (event: KeyboardEvent) => {
			if (event.key === "Escape") onClose()
		}
		window.addEventListener("keydown", closeOnEscape)
		return () => window.removeEventListener("keydown", closeOnEscape)
	}, [open, onClose])

	if (!open) return null

	const choose = async (option: OshiOption): Promise<void> => {
		setSaving(option.id)
		try {
			if (await onChoose(option)) onClose()
		} finally {
			setSaving(null)
		}
	}

	const options = catalogue.state === "ready" ? catalogue.options : []
	const needle = search.trim().toLocaleLowerCase()
	const matching = needle
		? options.filter((option) => nameMatches(needle, option.name, ...nicknamesOf(outfitCharacter(option.game_id), nicknames)))
		: options

	let body: React.ReactNode
	if (catalogue.state === "loading" || catalogue.state === "idle") {
		body = (
			<div className="flex min-h-[16rem] items-center justify-center" role="status" aria-live="polite">
				<OguriSpinner />
				<span className="sr-only">Loading umas…</span>
			</div>
		)
	} else if (catalogue.state === "error") {
		body = (
			<div className="flex min-h-[16rem] flex-col items-center justify-center gap-3 text-sm text-gray-400">
				<p>Couldn't load the umas. The server may be down.</p>
				<button
					type="button"
					onClick={() => setAttempt((n) => n + 1)}
					className="rounded-lg border border-gray-600 px-3 py-1.5 text-sm font-medium text-gray-300 transition hover:border-gray-500 hover:bg-gray-700 hover:text-gray-100"
				>
					Retry
				</button>
			</div>
		)
	} else if (matching.length === 0) {
		body = <p className="py-12 text-center text-sm text-gray-400">No umas match that search.</p>
	} else {
		body = (
			<div className="grid grid-cols-[repeat(auto-fill,minmax(7rem,1fr))] gap-3">
				{matching.map((option) => {
					const isCurrent = option.id === currentId
					const isTaken = !isCurrent && takenIds.includes(option.id)
					// A held variant stays pickable in its own slot after a lapse.
					const isLocked = !isCurrent && !isTaken && variantsLocked && option.is_variant
					const isSaving = option.id === saving
					const lockedReason = isTaken
						? "Already one of your favorites"
						: isLocked
							? "Costume variants are for Patreon supporters"
							: undefined
					return (
						<button
							key={option.id}
							type="button"
							aria-pressed={isCurrent}
							disabled={saving !== null || isTaken || isLocked}
							title={lockedReason}
							onClick={() => void choose(option)}
							className={`group flex min-w-0 flex-col items-center rounded-lg border p-2 text-center transition ${
								isTaken || isLocked
									? "cursor-not-allowed border-gray-700 bg-gray-800 opacity-50"
									: isCurrent
										? "border-brand bg-brand/10 disabled:cursor-wait"
										: "border-gray-600 bg-gray-700/50 hover:border-gray-500 hover:bg-gray-700 disabled:cursor-wait"
							}`}
						>
							{/* In the frame the avatar wears, so the person sees what they will
							    get; the ones already picked wear the favorite's rainbow. */}
							<FramedUma
								src={option.image}
								layers={option.portrait_layers}
								oshi={oshiIds.has(option.id)}
								className={`w-20 ${isSaving ? "opacity-50" : ""}`}
							/>
							<span className="mt-2 line-clamp-2 min-h-8 text-xs font-medium leading-tight text-gray-100">
								{option.name}
							</span>
							{isTaken && <span className="text-[10px] text-gray-400">Already picked</span>}
							{isLocked && (
								<span className="flex items-center gap-0.5 text-[10px] text-gray-400">
									<Lock className="h-2.5 w-2.5" aria-hidden="true" />
									Supporters only
								</span>
							)}
						</button>
					)
				})}
			</div>
		)
	}

	return createPortal(
		<div
			className="fixed inset-0 z-[10000] flex items-center justify-center bg-gray-950/75 p-4"
			onMouseDown={(event) => {
				if (event.target === event.currentTarget) onClose()
			}}
		>
			<section
				role="dialog"
				aria-modal="true"
				aria-label="Choose a favorite uma musume"
				className="flex max-h-[min(44rem,calc(100vh-2rem))] w-full max-w-3xl flex-col overflow-hidden rounded-xl border border-edge bg-gray-800 shadow-2xl"
			>
				<header className="flex flex-wrap items-center gap-3 border-b border-gray-700 bg-gray-800/80 px-4 py-3">
					<div className="min-w-0 flex-1">
						<h2 className="text-base font-semibold text-gray-100">Choose a favorite</h2>
						<p className="text-xs text-gray-400">
							{description}
							{catalogue.state === "ready" ? ` ${options.length} umas.` : ""}
						</p>
					</div>
					<label className="relative w-full sm:w-64">
						<Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-gray-400" />
						<input
							autoFocus
							type="search"
							value={search}
							onChange={(event) => setSearch(event.target.value)}
							placeholder="Search umas…"
							aria-label="Search umas"
							className="w-full rounded border border-gray-600 bg-gray-900 py-2 pl-9 pr-3 text-sm text-gray-100 outline-none placeholder:text-gray-500 focus:border-brand"
						/>
					</label>
					<button
						type="button"
						aria-label="Close picker"
						onClick={onClose}
						className="flex h-9 w-9 items-center justify-center rounded-md border border-gray-600 text-gray-300 transition hover:bg-gray-700 hover:text-gray-100"
					>
						<X className="h-5 w-5" />
					</button>
				</header>
				<div className="min-h-0 overflow-y-auto p-4">{body}</div>
			</section>
		</div>,
		document.body
	)
}
