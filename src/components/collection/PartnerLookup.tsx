/**
 * The Partner ID box at the top of "Add a veteran": type the 9 digits the game
 * gives for one veteran, look her up, add her. Drawn only while
 * usePartnerLookupOpen() says so (VeteransTab.tsx). The form to enter her by
 * hand is below it, and steps aside (setAlone) while a found veteran is shown:
 * two veterans with two save buttons is one too many. Changing the ID brings it
 * back as it was.
 *
 * ONE LOOKUP AT A TIME, AND NEVER A LATE ANSWER. Each lookup owns an
 * AbortController. Changing the ID, starting another lookup or closing the
 * form aborts it, and an aborted lookup returns null, so an answer for an
 * earlier ID has nothing left to draw into (services/partnerLookup.ts).
 *
 * She is read by the import's own parser (readVeteranFile, a file of one), so
 * a looked-up veteran and an imported one can't be read two ways. Skills the
 * site doesn't know are left off, as the import does.
 */

import { useEffect, useId, useMemo, useRef, useState, type FormEvent } from "react"
import { Link } from "react-router-dom"
import { Loader2, Plus, Search } from "lucide-react"
import { FramedUma } from "../FramedUma"
import { ACTION_BUTTON, PRIMARY_BUTTON } from "../pvp/gallery/galleryStyles"
import { GradeBadge } from "./veteranBadges"
import { Aptitudes, Skills, Stats } from "./VeteranCard"
import { LOOKUP_MESSAGES, isPartnerId, lookUpPartner, partnerIdDigits } from "../../services/partnerLookup"
import { useAddLookedUpVeteran } from "../../services/trainedUmaQueries"
import { failureText } from "../../services/galleryQueries"
import { readVeteranFile, toImportItem, type ImportedVeteran } from "../../utils/gameImport/umadumpVeterans"
import { readVeteranGame } from "../../utils/veteranGameData"
import { formatScore, gradeLabel } from "../../utils/veteranGrade"
import { formatDate } from "../../utils/dateFormat"
import { STYLE_LABELS } from "../../utils/pvpGuide"
import type { PvpCatalogueIndex } from "../../hooks/usePvpCatalogue"

const UNKNOWN_UMA = "The site doesn't have this uma yet, so she can't be added."

type Lookup =
	| { step: "idle" }
	| { step: "waiting" }
	/** `badId`: the digits themselves are wrong, so the box is marked too. */
	| { step: "failed"; message: string; badId?: boolean }
	| { step: "found"; veteran: ImportedVeteran; owned: number | null }

export function PartnerLookup({ index, oshiIds, setAlone, onOpen }: {
	index: PvpCatalogueIndex
	oshiIds: ReadonlySet<number>
	/** Hide the form below while she is shown (VeteranForm's `lead`). */
	setAlone: (alone: boolean) => void
	/** Close the form and open this veteran's card. */
	onOpen: (id: number) => void
}) {
	const ids = useId()
	const [digits, setDigits] = useState("")
	const [lookup, setLookup] = useState<Lookup>({ step: "idle" })
	const running = useRef<AbortController | null>(null)
	const inputRef = useRef<HTMLInputElement>(null)
	const buttonRef = useRef<HTMLButtonElement>(null)
	const add = useAddLookedUpVeteran()

	// The form closing ends whatever is still being asked.
	useEffect(() => () => running.current?.abort(), [])

	// The game's ids to the site's, the way the import maps them.
	const known = useMemo(() => {
		const byGameId = (rows: Array<{ id: number; game_id?: number | null }>) =>
			new Map(rows.flatMap((row) => (row.game_id != null ? [[row.game_id, row.id] as const] : [])))
		return { umas: byGameId(index.catalogue.umas), skills: byGameId(index.catalogue.skills) }
	}, [index])

	const change = (text: string) => {
		const next = partnerIdDigits(text)
		if (next === digits) return
		running.current?.abort()
		// Also lets go of a save still on its way: it finishes, but opens nothing.
		add.reset()
		setDigits(next)
		setLookup({ step: "idle" })
		setAlone(false)
	}

	// The form comes back with the message, which may say to add her by hand.
	const fail = (message: string, badId?: boolean) => {
		setLookup({ step: "failed", message, badId })
		setAlone(false)
	}

	const start = async (event: FormEvent) => {
		event.preventDefault()
		if (lookup.step === "waiting" || add.isPending) return
		add.reset()
		if (!isPartnerId(digits)) {
			fail(LOOKUP_MESSAGES.length, true)
			inputRef.current?.focus()
			return
		}
		// Off the box, so a phone puts its keypad away and she isn't behind it.
		buttonRef.current?.focus()
		const mine = new AbortController()
		running.current = mine
		setLookup({ step: "waiting" })
		const result = await lookUpPartner(digits, mine.signal)
		if (!result || mine.signal.aborted) return
		if (!result.ok) {
			fail(result.message)
			return
		}
		const read = readVeteranFile([result.veteran], known.umas, known.skills)
		if (!read.ok) fail(LOOKUP_MESSAGES.unavailable)
		else if (read.veterans.length === 0) fail(UNKNOWN_UMA)
		else {
			setLookup({ step: "found", veteran: read.veterans[0], owned: result.owned })
			setAlone(true)
		}
	}

	const found = lookup.step === "found" ? lookup : null
	const foundName = found ? (index.umasById.get(found.veteran.uma)?.name ?? "Unknown uma") : ""
	const save = () => {
		if (!found || add.isPending) return
		add.mutate(toImportItem(found.veteran), { onSuccess: (veteran) => onOpen(veteran.id) })
	}

	return (
		<div className="flex flex-col gap-3 border-b border-edge pb-4">
			<form onSubmit={(event) => void start(event)} className="flex flex-col gap-2 sm:flex-row sm:items-end" noValidate>
				<div className="flex flex-col gap-1 sm:w-56">
					<label htmlFor={`${ids}-id`} className="text-xs font-medium text-gray-400">
						Partner ID
					</label>
					<input
						ref={inputRef}
						id={`${ids}-id`}
						// Text, never number: the ID can start with 0. No maxLength: the
						// browser would cut a pasted "123 456 789" before the spaces go.
						type="text"
						inputMode="numeric"
						autoComplete="off"
						enterKeyHint="search"
						value={digits}
						onChange={(event) => change(event.target.value)}
						aria-invalid={lookup.step === "failed" && lookup.badId ? true : undefined}
						aria-describedby={`${ids}-status`}
						// 16px on a phone: iOS zooms the page into anything smaller.
						className="min-h-11 w-full rounded-md border border-gray-600 bg-gray-800 px-3 text-base tabular-nums tracking-wider text-gray-100 focus:border-brand focus:outline-none sm:min-h-9 sm:text-sm"
					/>
				</div>
				{/* aria-disabled, not disabled: a disabled button drops the focus it was just given. */}
				<button
					ref={buttonRef}
					type="submit"
					aria-disabled={lookup.step === "waiting"}
					className={`${ACTION_BUTTON} min-h-11 w-full justify-center aria-disabled:cursor-default aria-disabled:opacity-60 sm:min-h-9 sm:w-auto`}
				>
					<Search className="h-4 w-4" aria-hidden="true" />
					Look up
				</button>
			</form>

			{/* Always in the page, even with nothing to say: a screen reader can miss
			    the first words of a status that was hidden. The margin takes back the gap. */}
			<div id={`${ids}-status`} role="status" className="text-sm empty:-mt-3">
				{lookup.step === "waiting" && (
					<span className="flex items-center gap-2 text-gray-300">
						<Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
						Looking her up…
					</span>
				)}
				{lookup.step === "failed" && <span className="text-highlight">{lookup.message}</span>}
				{found && <span className="sr-only">Found {foundName}.</span>}
			</div>

			{found && (
				// Out to the panel's edges on a phone, so her stats and aptitudes get
				// the width they have on her own card.
				<article
					className="-mx-4 overflow-hidden border-t border-edge bg-gray-900/40 sm:mx-0 sm:rounded-xl sm:border"
					aria-label={foundName}
				>
					<FoundHeader veteran={found.veteran} name={foundName} index={index} oshi={oshiIds.has(found.veteran.uma)} />
					<div className="flex flex-col gap-2 px-4 pb-4 sm:px-5">
						{found.owned !== null ? (
							<p className="flex flex-wrap items-center gap-x-2 text-sm text-gray-200">
								She&apos;s already in your Collection.
								<Link
									to={`/app/collection?veteran=${found.owned}`}
									className="inline-flex min-h-11 items-center font-semibold text-brand hover:text-brand/75 sm:min-h-0"
									onClick={(event) => {
										// A new tab or window is the browser's to open.
										if (event.metaKey || event.ctrlKey || event.shiftKey || found.owned === null) return
										event.preventDefault()
										onOpen(found.owned)
									}}
								>
									Open her
								</Link>
							</p>
						) : (
							<button
								type="button"
								onClick={save}
								aria-disabled={add.isPending}
								className={`${PRIMARY_BUTTON} min-h-11 w-full aria-disabled:cursor-default aria-disabled:opacity-60 sm:min-h-9 sm:w-auto sm:self-start`}
							>
								{add.isPending ? (
									<Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
								) : (
									<Plus className="h-4 w-4" aria-hidden="true" />
								)}
								Add to Collection
							</button>
						)}
						{add.error && (
							<p className="text-sm text-highlight" role="alert">
								{failureText(add.error, "That veteran wasn't saved.")}
							</p>
						)}
					</div>
					<Stats veteran={found.veteran} />
					<Aptitudes veteran={found.veteran} uma={index.umasById.get(found.veteran.uma)} />
					<div className="px-4 pb-4 sm:px-5">
						<Skills veteran={found.veteran} index={index} />
					</div>
				</article>
			)}
		</div>
	)
}

/** Who she is, the way her card in the Collection says it. */
function FoundHeader({ veteran, name, index, oshi }: { veteran: ImportedVeteran; name: string; index: PvpCatalogueIndex; oshi: boolean }) {
	const uma = index.umasById.get(veteran.uma)
	const game = readVeteranGame(veteran.game_data)
	const grade = gradeLabel(typeof veteran.game_data.rank === "number" ? veteran.game_data.rank : null)
	return (
		<div className="flex items-start gap-4 px-4 py-4 sm:px-5">
			<FramedUma src={uma?.portrait ?? null} layers={uma?.portrait_layers} oshi={oshi} alt="" className="w-20 shrink-0" />
			<div className="flex min-w-0 flex-1 flex-col gap-1">
				<h4 className="font-display text-lg font-bold leading-tight text-gray-100">{name}</h4>
				<p className="flex flex-wrap gap-x-3 gap-y-0.5 text-xs text-gray-300">
					{game?.runningStyle && (
						<span className="inline-flex items-center gap-1.5">
							<span className="h-2 w-2 rounded-full" style={{ background: `var(--color-style-${game.runningStyle})` }} aria-hidden="true" />
							{STYLE_LABELS[game.runningStyle]}
						</span>
					)}
					{game?.scenario && <span>{game.scenario}</span>}
					{veteran.createdAt > 0 && <span>Trained {formatDate(new Date(veteran.createdAt).toISOString())}</span>}
				</p>
			</div>
			{veteran.rank_score !== null && (
				<div className="flex min-w-14 shrink-0 flex-col items-center gap-0.5">
					{grade && <GradeBadge grade={grade} className={`h-12 w-14 ${grade.length > 2 ? "text-base" : "text-2xl"}`} />}
					<span className="font-display mt-1 text-base font-bold text-gray-100">{formatScore(veteran.rank_score)}</span>
				</div>
			)}
		</div>
	)
}
