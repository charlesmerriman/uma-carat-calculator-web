/**
 * An uma's parents on My team (notes/pvp-parents-plan.md, PR 4): one row along
 * the foot of her own panel, never a panel of its own. Closed, it is their
 * faces, each parent followed by her two, the blue and pink stars all six pass
 * on, and the affinity. Opened, the two parents' cards, where they are picked.
 * With nobody picked it is one button.
 *
 * WHO CAN BE CHANGED. While a veteran is linked on the uma herself her real
 * parents are shown, read only (hooks/useMemberFamily.ts). A parent who is one
 * of the player's veterans with a game file brings her own two, so those lines
 * are read only as well. Everyone else is a choice.
 *
 * ON A GALLERY POST (`edit` null, gallery/PostParents.tsx) nothing can be
 * changed and nothing says who a parent is to the poster: an empty place isn't drawn.
 *
 * The windows are the ones Team Trials opens (components/parents/), in the
 * site's look. Every pick and every tap on a spark is an edit of the team,
 * saved the way the rest of it is.
 */

import { useId, useState, type ReactNode } from "react"
import { ArrowLeftRight, ChevronDown, Pencil, Plus } from "lucide-react"
import type { MemberFamily } from "../../hooks/useMemberFamily"
import { useOshiIds } from "../../hooks/useOshiIds"
import { useTeamTrialsSparks } from "../../services/teamTrialsQueries"
import type { GrandparentPosition, LegacyPosition, ParentPosition, PlannedParent } from "../../types/parents"
import type { CatalogueUma } from "../../types/pvpTeam"
import { GRANDPARENTS, bringsHerParents, ownSparks, parentAbove, parentAt, placeParent, typeParentSparks, type ParentBook } from "../../utils/parents"
import type { GameIdIndex, Relative, Spark } from "../../utils/veteranGameData"
import { gradeLabel } from "../../utils/veteranGrade"
import { AllSparksSwitch, GrandparentRow, GroupRacesSwitch, LineageCard } from "../collection/LineageCard"
import { FramedUma } from "../FramedUma"
import { AffinityFigure } from "../parents/AffinityFigure"
import { pairOf } from "../../utils/affinity"
import { MemberParentPicker, MemberSparkWindow } from "./MemberParentWindows"

const PLACES: ParentPosition[] = [1, 2]
const AFFINITY_CLASSES = { affinity: "pvp-kin-aff", mark: "pvp-kin-aff__mark", up: "pvp-kin-aff__up", down: "pvp-kin-aff__down" }

/** One of the two parents as she is drawn, whoever says who she is. */
interface Side {
	place: ParentPosition
	uma: CatalogueUma | undefined
	/** Under her name: "Parent 1 · UG5". */
	line: string
	sparks: readonly Spark[] | null
	grandparents: { uma: CatalogueUma | undefined; relative: Relative }[]
}

type OpenWindow = { kind: "parent" | "sparks"; position: LegacyPosition } | null

/** What My team can do here; a post has none of it. */
interface ParentsEdit {
	/** No Collection to pick a veteran from. */
	guest: boolean
	/** Why an uma can't be a parent here (not out by the event), or null. */
	blockReason: (uma: CatalogueUma) => string | null
	onChange: (parents: PlannedParent[]) => void
}

export function MemberParents({ uma, family, book, byGameId, edit }: {
	/** The uma whose parents these are. */
	uma: CatalogueUma
	family: MemberFamily
	book: ParentBook
	/** Names a game file's parents, which it holds by the game's ids. */
	byGameId: Pick<GameIdIndex, "umas">
	edit: ParentsEdit | null
}) {
	const [open, setOpen] = useState(false)
	const [picking, setPicking] = useState<OpenWindow>(null)
	const panelId = useId()
	const oshiIds = useOshiIds()
	const { real, planned, linked, stars, affinity } = family
	// Trained already, with nothing on record about her parents (or not in yet).
	if (linked && !real) return null

	const sides = PLACES.flatMap((place) => sideOf(place, family, book, byGameId) ?? [])
	if (sides.length === 0 && !edit) return null
	if (sides.length === 0 && !open) {
		return (
			<div className="pvp-member__parents">
				<button
					type="button"
					className="pvp-kin-add"
					aria-label={`Add parents for ${uma.name}`}
					onClick={() => {
						setOpen(true)
						setPicking({ kind: "parent", position: 1 })
					}}
				>
					<Plus aria-hidden="true" />
					Add parents
				</button>
			</div>
		)
	}

	const face = (who: CatalogueUma | undefined, className: string, key?: number) => (
		<FramedUma key={key} src={who?.portrait ?? who?.image ?? null} layers={who?.portrait_layers} small={who?.portrait_layers_small} oshi={who ? oshiIds.has(who.id) : false} title={who?.name} className={className} />
	)

	return (
		<div className="pvp-member__parents">
			<button type="button" className="pvp-kin-row" aria-expanded={open} aria-controls={panelId} aria-label={`Parents of ${uma.name}`} onClick={() => setOpen(!open)}>
				<span className="pvp-kin-row__label">Parents</span>
				{!open &&
					sides.map((side) => (
						<span key={side.place} className="pvp-kin-row__side">
							{face(side.uma, "w-9")}
							{side.grandparents.map((each) => face(each.uma, "w-6", each.relative.position))}
						</span>
					))}
				{stars.length > 0 && (
					<span className="pvp-kin-row__stars">
						{stars.map((total) => (
							<span key={`${total.kind}:${total.name}`} className="spark-chip" data-spark={total.kind}>
								{total.name} <b>{total.stars}★</b>
							</span>
						))}
					</span>
				)}
				{affinity && (
					<span className="pvp-kin-aff" data-band={affinity.firm ? affinity.band : undefined} title="Affinity">
						<AffinityFigure key={uma.id} affinity={affinity} classes={AFFINITY_CLASSES} named pair={pairOf(planned)} />
					</span>
				)}
				<ChevronDown className="pvp-kin-row__chevron" aria-hidden="true" />
			</button>

			{open && (
				<div id={panelId} className="pvp-kin-open">
					{sides.some((side) => side.sparks || side.grandparents.some((each) => each.relative.sparks.length > 0)) && (
						<div className="flex flex-wrap justify-end gap-1.5">
							<GroupRacesSwitch />
							<AllSparksSwitch />
						</div>
					)}
					<div className="pvp-kin-cards">
						{PLACES.map((place) => {
							const side = sides.find((each) => each.place === place)
							if (!side) return linked || !edit ? null : <EmptyPlace key={place} label={`Parent ${place}`} of={uma} onClick={() => setPicking({ kind: "parent", position: place })} />
							const parent = parentAt(planned, place)
							const theirs = linked || bringsHerParents(parent, book)
							return (
								<LineageCard
									key={place}
									uma={side.uma}
									line={side.line}
									sparks={side.sparks}
									grandparents={theirs ? side.grandparents.map((each) => each.relative) : []}
									byGameId={byGameId}
									oshiIds={oshiIds}
									action={parent && edit && <PlaceButtons parent={parent} name={side.uma?.name ?? "Unknown uma"} onOpen={setPicking} />}
								>
									{!theirs && (edit || side.grandparents.length > 0) && (
										<div className="border-t border-edge pt-2">
											{edit && <h4 className="mb-1.5 text-[11px] font-semibold text-gray-400">Her Parents</h4>}
											<ul className="flex flex-col gap-1.5">
												{GRANDPARENTS[place].map((position, index) => (
													<PlannedGrandparent
														key={position}
														position={position}
														label={`Parent ${index + 1}`}
														of={side.uma}
														grandparent={parentAt(planned, position)}
														family={family}
														book={book}
														oshiIds={oshiIds}
														onOpen={edit && setPicking}
													/>
												))}
											</ul>
										</div>
									)}
								</LineageCard>
							)
						})}
					</div>
				</div>
			)}

			{picking && edit && !linked && (
				<PlaceWindow
					key={`${picking.kind}-${picking.position}`}
					open={picking}
					uma={uma}
					parents={planned}
					book={book}
					{...edit}
					onClose={() => setPicking(null)}
				/>
			)}
		</div>
	)
}

/** The parent at `place` and her own two, from whichever of the three says who they are; null when nobody is there. */
function sideOf(place: ParentPosition, { real, planned, games, sparkBook }: MemberFamily, book: ParentBook, byGameId: Pick<GameIdIndex, "umas">): Side | null {
	const byGame = (relative: Relative) => ({ uma: relative.cardId === null ? undefined : byGameId.umas.get(relative.cardId), relative })
	const line = (...parts: (string | null | undefined)[]) => [`Parent ${place}`, ...parts].filter(Boolean).join(" · ")
	if (real) {
		// The game's own positions: 10 and 20.
		const row = real.parents.find((parent) => parent.position === place * 10)
		return row ? { place, uma: byGame(row).uma, line: line(gradeLabel(row.grade)), sparks: row.sparks, grandparents: row.grandparents.map(byGame) } : null
	}
	const parent = parentAt(planned, place)
	if (!parent) return null
	const veteran = parent.trained_uma != null ? book.veteransById.get(parent.trained_uma) : undefined
	return {
		place,
		uma: book.umasById.get(parent.uma),
		line: line(veteran && gradeLabel(veteran.rank_grade), veteran && (veteran.label || veteran.memo)),
		sparks: ownSparks(parent, games, sparkBook),
		grandparents: bringsHerParents(parent, book)
			? (games.get(parent.trained_uma!)?.parents ?? []).map(byGame)
			: GRANDPARENTS[place].flatMap((position) => {
					const each = parentAt(planned, position)
					if (!each) return []
					return [{ uma: book.umasById.get(each.uma), relative: { position, cardId: null, grade: null, sparks: ownSparks(each, games, sparkBook) ?? [], saddles: null } }]
				}),
	}
}

/** "Sparks" (unless her game file has them) and the change button, at the end of a picked parent's line. */
function PlaceButtons({ parent, name, onOpen }: { parent: PlannedParent; name: string; onOpen: (open: OpenWindow) => void }) {
	const typed = (parent.sparks?.length ?? 0) > 0
	return (
		<span className="ml-auto flex shrink-0 items-center gap-1">
			{parent.trained_uma == null && (
				<button type="button" className="pvp-kin-btn" aria-label={`Sparks of ${name}`} onClick={() => onOpen({ kind: "sparks", position: parent.position })}>
					{typed ? <Pencil aria-hidden="true" /> : <Plus aria-hidden="true" />}
					Sparks
				</button>
			)}
			<button type="button" className="pvp-kin-btn" aria-label={`Change ${name}`} title="Change" onClick={() => onOpen({ kind: "parent", position: parent.position })}>
				<ArrowLeftRight aria-hidden="true" />
			</button>
		</span>
	)
}

function EmptyPlace({ label, of, onClick }: { label: ReactNode; of: CatalogueUma | undefined; onClick: () => void }) {
	return (
		<button type="button" className="pvp-kin-empty" aria-label={`Add ${String(label).toLowerCase()} of ${of?.name ?? "this uma"}`} onClick={onClick}>
			<Plus aria-hidden="true" />
			{label}
		</button>
	)
}

/** One of the two under a parent with no game file: picked, or the button that picks her. */
function PlannedGrandparent({ position, label, of, grandparent, family, book, oshiIds, onOpen }: {
	position: GrandparentPosition
	label: string
	of: CatalogueUma | undefined
	grandparent: PlannedParent | undefined
	family: MemberFamily
	book: ParentBook
	oshiIds: ReadonlySet<number>
	/** Null on a post: nobody is picked there, so an empty place isn't drawn. */
	onOpen: ((open: OpenWindow) => void) | null
}) {
	if (!grandparent) {
		return onOpen && (
			<li>
				<EmptyPlace label={label} of={of} onClick={() => onOpen({ kind: "parent", position })} />
			</li>
		)
	}
	const uma = book.umasById.get(grandparent.uma)
	return (
		<GrandparentRow
			uma={uma}
			sparks={ownSparks(grandparent, family.games, family.sparkBook) ?? []}
			oshi={uma ? oshiIds.has(uma.id) : false}
			action={onOpen && <PlaceButtons parent={grandparent} name={uma?.name ?? "Unknown uma"} onOpen={onOpen} />}
		/>
	)
}

/** The window that is open: who stands in a place, or the sparks typed for her. */
function PlaceWindow({ open, uma, parents, book, guest, blockReason, onChange, onClose }: ParentsEdit & {
	open: NonNullable<OpenWindow>
	uma: CatalogueUma
	parents: readonly PlannedParent[]
	book: ParentBook
	onClose: () => void
}) {
	const { position } = open
	const sparkList = useTeamTrialsSparks(open.kind === "sparks")
	const here = parentAt(parents, position)
	const above = parentAbove(position)
	const over = above && parentAt(parents, above)
	const child = over ? book.umasById.get(over.uma) : uma
	if (!child) return null

	if (open.kind === "sparks") {
		const who = here && book.umasById.get(here.uma)
		if (!who) return null
		return (
			<MemberSparkWindow
				book={sparkList.data ?? null}
				failed={sparkList.isError}
				uma={who}
				sparks={here.sparks}
				onChange={(sparks) => onChange(typeParentSparks(parents, position, sparks))}
				onClose={onClose}
			/>
		)
	}
	const place = (pick: Pick<PlannedParent, "uma" | "trained_uma"> | null) => {
		onChange(placeParent(parents, position, pick))
		onClose()
	}
	return (
		<MemberParentPicker
			guest={guest}
			book={book}
			title={`${child.name} · Parent ${position % 10}`}
			trainee={uma}
			child={child}
			parents={parents}
			position={position}
			blockReason={blockReason}
			onPick={place}
			onRemove={() => place(null)}
			onClose={onClose}
		/>
	)
}
