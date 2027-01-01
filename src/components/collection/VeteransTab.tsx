/**
 * The Collection's Veterans tab: the list (VeteranList.tsx) and the open
 * veteran's card (VeteranCard.tsx), or the add/edit form in their place.
 *
 * WHICH VETERAN IS OPEN is `?veteran=<id>`, the link CM Runs' win rates
 * already use. From `lg` up the card sits beside the list, and with no
 * `?veteran=` the first veteran shown is open without writing the param. Below
 * `lg` there is room for one: the list until a tile is tapped, then her card
 * with a way back. Pure CSS decides which shows, so nothing reads the screen
 * size; the one effect that does only scrolls.
 *
 * `?uma=<id>` starts the list on one uma (the Umas tab links a tile's
 * veterans that way).
 *
 * Adding a veteran starts with the Partner ID box (PartnerLookup.tsx) for an
 * account it is open to, above the form to enter her by hand, which it hides
 * while a found veteran is shown.
 *
 * Adding and editing happen here only; My team and CM Runs pick from the
 * list (notes/pvp-planner-plan.md, "Manage in the Collection").
 */

import { useCallback, useEffect, useMemo, useRef, useState, type ComponentProps, type ReactNode } from "react"
import { useSearchParams } from "react-router-dom"
import { OguriLoading } from "../OguriLoading"
import { useOguriLeaves } from "../../hooks/useOguriLeaves"
import { EmptyBox } from "../EmptyBox"
import { VeteranForm } from "./VeteranForm"
import { VeteranList } from "./VeteranList"
import { VeteranCard } from "./VeteranCard"
import { PartnerLookup } from "./PartnerLookup"
import { useCreateVeteran, useDeleteVeteran, useTrainedUmas, useUpdateVeteran } from "../../services/trainedUmaQueries"
import { scrollBehavior } from "../../services/motionStore"
import { usePartnerLookupOpen } from "../../services/partnerLookup"
import { usePvpCatalogue, type PvpCatalogueIndex } from "../../hooks/usePvpCatalogue"
import { useVeteranStamp } from "../../motion/library/useVeteranStamp"
import { useVeteransLand } from "../../motion/library/useVeteransLand"
import { useOshiIds } from "../../hooks/useOshiIds"
import { useVeteranFilters } from "../../hooks/useVeteranFilters"
import { failureText } from "../../services/galleryQueries"
import { foundVeterans, umaChoices, type VeteranFind } from "../../utils/veteranList"
import { draftFromVeteran, draftToInput, emptyDraft, hasGameNumbers, type VeteranDraft } from "../../utils/trainedUmas"
import type { TrainedUma } from "../../types/trainedUma"
import { nicknamesOf } from "../../utils/characterNicknames"
import { gameIdIndex, type GameIdIndex } from "../../utils/veteranGameData"

/** What the panel is doing: nothing, adding, or editing one veteran. */
export type Editing = null | "new" | TrainedUma

/** Wide enough for the list and her card side by side: Tailwind's `lg`. */
const SIDE_BY_SIDE = "(min-width: 1024px)"

/** Before the list is in. One array, so what is worked out from it stays put. */
const NONE: TrainedUma[] = []

export function VeteransTab({ editing, onEditing, onImport, isImporting }: {
	editing: Editing
	onEditing: (editing: Editing) => void
	/** Open the import panel (a hand entry's card offers it). */
	onImport: () => void
	/** The import panel is open over the tab. */
	isImporting: boolean
}) {
	const list = useTrainedUmas(true)
	const catalogue = usePvpCatalogue()
	const oshiIds = useOshiIds()
	const create = useCreateVeteran()
	const update = useUpdateVeteran()
	const remove = useDeleteVeteran()
	// Asked as the tab opens, not the form: the box is then there from the
	// form's first frame instead of pushing its fields down a moment later.
	const lookupOpen = usePartnerLookupOpen()
	const [params, setParams] = useSearchParams()
	const [find, setFind] = useState<VeteranFind>(() => ({ query: "", uma: Number(params.get("uma")) || null }))
	const cardRef = useRef<HTMLDivElement>(null)
	const nameRef = useRef<HTMLHeadingElement>(null)
	/** The veteran the Partner ID box just opened, until focus has reached her card. */
	const arriving = useRef<number | null>(null)

	const index = catalogue.status === "ready" ? catalogue : null
	const byGameId = useMemo<GameIdIndex | null>(() => (index ? gameIdIndex(index.catalogue) : null), [index])

	const veterans = list.data ?? NONE
	const umasById = index?.umasById
	const nicknames = index?.catalogue.character_nicknames
	const umaName = useCallback((uma: number) => umasById?.get(uma)?.name ?? "Unknown uma", [umasById])
	const filters = useVeteranFilters({ window: "collection", veterans })
	const { order, passes } = filters
	// Sorted first and narrowed after, each kept until what it reads changes:
	// typing never sorts a long Collection again, and the tiles only follow a
	// list that changed (VeteranList.tsx).
	const ordered = useMemo(
		() => order(veterans.map((veteran) => ({ veteran, uma: { name: umaName(veteran.uma) } }))).map(({ veteran }) => veteran),
		[order, veterans, umaName]
	)
	const shown = useMemo(
		() => foundVeterans(ordered.filter(passes), find, umaName, (uma) => nicknamesOf(umasById?.get(uma)?.character_id, nicknames)),
		[ordered, passes, find, umaName, umasById, nicknames]
	)
	const choices = useMemo(() => umaChoices(veterans, umaName), [veterans, umaName])
	const asked = Number(params.get("veteran")) || null
	// The one a link or a tap opened, else (side by side only) the first shown.
	const chosen = veterans.find((veteran) => veteran.id === asked)
	const open = chosen ?? shown[0]

	// On a phone her card replaces the list, wherever the page was scrolled
	// to: bring its top into view. Side by side, keep the list where it is.
	// It glides there after a tap. By a link it is there at once.
	const chosenId = chosen?.id ?? null
	const isListHere = useRef(false)
	useEffect(() => {
		if (chosenId !== null && !window.matchMedia(SIDE_BY_SIDE).matches) {
			cardRef.current?.scrollIntoView({ block: "start", behavior: isListHere.current ? scrollBehavior() : "auto" })
		}
		isListHere.current = list.isSuccess
	}, [chosenId, list.isSuccess])
	useVeteranStamp(cardRef, chosenId, list.data && byGameId && editing === null ? (open?.id ?? null) : undefined)
	// The box she was opened from is gone with the form, and focus with it: put
	// it on her name, which also says who opened to a screen reader.
	useEffect(() => {
		if (editing !== null || chosenId === null || arriving.current !== chosenId) return
		arriving.current = null
		nameRef.current?.focus({ preventScroll: true })
	}, [chosenId, editing])
	// A link to her (CM Runs) lands with her tile in view in the list.
	useEffect(() => {
		if (asked !== null) document.getElementById(`veteran-${asked}`)?.scrollIntoView({ block: "nearest" })
		// Only on arrival: a tap has its tile in view already.
		// eslint-disable-next-line react-hooks/exhaustive-deps
	}, [list.isSuccess])

	const choose = useCallback((id: number | null) => setParams(id === null ? {} : { veteran: String(id) }), [setParams])

	useVeteransLand()
	/** Until the first veterans are drawn, who then come in (LandingVeterans). */
	const wasEmptyRef = useRef(false)
	useEffect(() => {
		if (list.data?.length === 0) wasEmptyRef.current = true
	}, [list.data])

	const oguri = useOguriLeaves("collection/veterans", list.data !== undefined && byGameId !== null)

	if (list.isError || catalogue.status === "error") {
		return <Notice>Your veterans didn&apos;t load. Reload the page to try again.</Notice>
	}
	if (list.isPending || !index || !byGameId) {
		return (
			<OguriLoading in="page" ref={oguri}>Loading your veterans…</OguriLoading>
		)
	}

	const back = () => {
		const id = chosen?.id
		choose(null)
		// Back on the list, at her tile.
		requestAnimationFrame(() => document.getElementById(`veteran-${id}`)?.scrollIntoView({ block: "center" }))
	}

	/** From the Partner ID box: close the form on her card. */
	const openFound = (id: number) => {
		arriving.current = id
		onEditing(null)
		choose(id)
		// The list as the server has it, unless she was in it all along.
		if (!veterans.some((veteran) => veteran.id === id)) void list.refetch()
	}

	if (editing !== null) {
		// A new veteran gets a Note box once the API is known to keep notes: its
		// veterans carry the field (an older API's never do). With none yet to
		// tell by, the box shows; an older API ignores a field it doesn't know.
		const notes = veterans.length === 0 || veterans.some((veteran) => veteran.note !== undefined)
		return (
			<Form
				editing={editing}
				notes={notes}
				lead={
					editing === "new" && lookupOpen
						? (setAlone) => <PartnerLookup index={index} oshiIds={oshiIds} setAlone={setAlone} onOpen={openFound} />
						: undefined
				}
				index={index}
				oshiIds={oshiIds}
				create={create}
				update={update}
				onClose={() => onEditing(null)}
			/>
		)
	}
	if (veterans.length === 0) {
		return (
			<EmptyBox>
				No veterans yet. Import them from the game, or add the umas you&apos;ve finished training by hand, to link them to
				your teams and CM runs.
			</EmptyBox>
		)
	}

	return (
		<div className="flex flex-col gap-5 lg:flex-row lg:items-start">
			<div className={`min-w-0 flex-1 ${chosen ? "hidden lg:block" : ""}`}>
				<VeteranList
					veterans={veterans}
					choices={choices}
					shown={shown}
					filters={filters}
					find={find}
					onFind={setFind}
					index={index}
					oshiIds={oshiIds}
					openId={open?.id ?? null}
					onOpen={choose}
					isImporting={isImporting}
					wasEmptyRef={wasEmptyRef}
				/>
			</div>
			{open && (
				// Her card scrolls on its own beside the list. Its height leaves out
				// the navbar: on a computer the page scrolls in the shell's scroller,
				// below the navbar, so a full 100vh pushed the card's foot (Delete) out
				// of view until the page reached its end (a tester, 2026-11-24). A short
				// window scrolls the document instead, with the navbar over its top, so
				// there the card also pins below it.
				<div
					ref={cardRef}
					className={`min-w-0 scroll-mt-4 lg:sticky lg:top-[calc(var(--navbar-h,4.125rem)_+_1rem)] lg:max-h-[calc(100dvh_-_var(--navbar-h,4.125rem)_-_2rem)] lg:w-lg lg:shrink-0 lg:overflow-y-auto app-shell:top-4 ${
						chosen ? "" : "hidden lg:block"
					}`}
				>
					<VeteranCard
						veteran={open}
						index={index}
						byGameId={byGameId}
						oshiIds={oshiIds}
						onBack={back}
						onEdit={() => onEditing(open)}
						onDelete={() => remove.mutate(open.id, { onSuccess: () => choose(null) })}
						onImport={onImport}
						nameRef={nameRef}
					/>
				</div>
			)}
		</div>
	)
}

/** The add or edit form, in the list's place. */
function Form({ editing, notes, lead, index, oshiIds, create, update, onClose }: {
	editing: "new" | TrainedUma
	/** A new veteran's draft has a note (an edited one's has one when she came with one). */
	notes: boolean
	/** What the form draws above its fields (VeteranForm's `lead`). */
	lead?: ComponentProps<typeof VeteranForm>["lead"]
	index: PvpCatalogueIndex
	oshiIds: ReadonlySet<number>
	create: ReturnType<typeof useCreateVeteran>
	update: ReturnType<typeof useUpdateVeteran>
	onClose: () => void
}) {
	const close = () => {
		create.reset()
		update.reset()
		onClose()
	}
	const save = (draft: VeteranDraft) => {
		const input = draftToInput(draft)
		if (editing === "new") {
			create.mutate(input, { onSuccess: close })
		} else {
			// A veteran from the game takes its label and note only (the API refuses the rest).
			const changes =
				hasGameNumbers(editing)
					? { label: input.label, ...(input.note !== undefined ? { note: input.note } : {}) }
					: { ...input, uma: undefined }
			update.mutate({ id: editing.id, changes }, { onSuccess: close })
		}
	}
	const saveError = create.error ?? update.error
	const name = editing === "new" ? "" : editing.label || index.umasById.get(editing.uma)?.name || "Unknown uma"
	return (
		<VeteranForm
			// A fresh form per veteran, so switching from one edit to another resets it.
			key={editing === "new" ? "new" : editing.id}
			title={editing === "new" ? "Add a Veteran" : `Edit ${name}`}
			lead={lead}
			initial={editing === "new" ? { ...emptyDraft(), note: notes ? "" : undefined } : draftFromVeteran(editing)}
			fromGame={editing !== "new" && hasGameNumbers(editing)}
			index={index}
			oshiIds={oshiIds}
			saving={create.isPending || update.isPending}
			error={saveError ? failureText(saveError, "That veteran wasn't saved.") : null}
			onSave={save}
			onCancel={close}
		/>
	)
}

function Notice({ children }: { children: ReactNode }) {
	return <p className="rounded-xl border border-edge bg-gray-800/60 p-4 text-sm text-gray-300">{children}</p>
}
