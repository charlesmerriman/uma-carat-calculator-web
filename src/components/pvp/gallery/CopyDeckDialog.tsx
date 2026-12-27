/**
 * "Copy Maruzensky's deck": one uma's six cards from an open post onto a spot
 * of one of your teams, without taking the whole team. Lists your teams for
 * the event, three spots each, and a new team while there is room for one.
 *
 *   a spot with cards     asks first: "Replace Oguri Cap's 6 cards?"
 *   a spot with no cards  takes the deck at once; its uma, style, veteran and
 *                         debuffer mark stay as they are
 *   an empty spot         takes the post's uma with her deck, since a deck
 *                         belongs to an uma (utils/pvpTeams.ts clearMember)
 *
 * The cards go in through deckToMemberCards, the path a guide's deck takes, so
 * the event's release dates and the deck rules hold: a card that can't go
 * there (the spot's own uma, say) is left out and named in the toast. Card
 * slots are all a post holds, so there are no limit breaks to bring, as with
 * the whole team. Everything is saved by usePvpTeams, a guest's teams on the
 * device, and it counts as a copy of the post like the whole team's does (the
 * API leaves the author's own out).
 */

import { useEffect, useState } from "react"
import { Loader2, Plus } from "lucide-react"
import { toast } from "sonner"
import { GalleryModal } from "./GalleryModal"
import { UmaPortrait } from "./GalleryBits"
import { ACTION_BUTTON, PRIMARY_BUTTON, SECONDARY_BUTTON } from "./galleryStyles"
import { usePvpTeams } from "../../../services/PvpTeamsContext"
import { useCardReleases } from "../../../hooks/useCardReleases"
import type { PvpCatalogueIndex } from "../../../hooks/usePvpCatalogue"
import { galleryCopy, refusalText } from "../../../services/galleryFetchCalls"
import { releaseBlockReason } from "../../../utils/cardRelease"
import {
	PVP_BORROW_SLOT,
	PVP_TEAM_CAP_PER_EVENT,
	PVP_TEAM_SIZE,
	deckToMemberCards,
	memberAt,
	umaBlockReason,
} from "../../../utils/pvpTeams"
import { refForRaceEvent, sameEvent } from "../../../utils/pvpEvent"
import { countLabel } from "../../../utils/plural"
import { teamMemberOf } from "../../../utils/galleryWin"
import type { RaceEvent } from "../../../types"
import type { PvpDeck } from "../../../types/pvpGuide"
import type { GalleryTeamMember } from "../../../types/gallery"
import type { PvpTeam, PvpTeamMember } from "../../../types/pvpTeam"

const POSITIONS = Array.from({ length: PVP_TEAM_SIZE }, (_, position) => position)
const FAILED = "That deck couldn't be copied. Try again in a moment."

/** Where the deck is going: a spot of a team, or of a team not made yet. */
interface Target {
	team: PvpTeam | null
	position: number
	/** Who is in the spot; undefined when it is empty. */
	current: PvpTeamMember | undefined
}

/** A posted member's deck in a guide deck's shape, for deckToMemberCards. */
function asDeck(member: GalleryTeamMember, index: Pick<PvpCatalogueIndex, "cardsById">): PvpDeck {
	return {
		id: 0,
		style: "everyone",
		label: "",
		note: "",
		is_highlighted: false,
		slots: member.cards.map((entry) => ({
			slot: entry.slot,
			order: 0,
			is_borrow: entry.slot === PVP_BORROW_SLOT,
			note: "",
			support_card: index.cardsById.get(entry.support_card) ?? null,
		})),
	}
}

export function CopyDeckDialog({ publicId, member, event, index, onClose, onOpenMyTeam }: {
	publicId: string
	/** The posted uma whose deck is being copied. */
	member: GalleryTeamMember
	event: RaceEvent
	index: PvpCatalogueIndex
	onClose: () => void
	onOpenMyTeam: () => void
}) {
	const { status, teams, createTeam, editTeam, ensureLoaded } = usePvpTeams()
	useEffect(ensureLoaded, [ensureLoaded])
	const releaseFor = useCardReleases(event, index)
	const [replacing, setReplacing] = useState<Target | null>(null)
	const [copying, setCopying] = useState(false)
	const [error, setError] = useState<string | null>(null)

	const ref = refForRaceEvent(event)
	const mine = teams.filter((team) => sameEvent({ kind: team.kind, id: team.event }, ref))
	const nameOf = (uma: number) => index.umasById.get(uma)?.name ?? "Unknown uma"
	const posted = nameOf(member.uma)
	const teamName = (team: PvpTeam) => team.name.trim() || `Team ${mine.indexOf(team) + 1}`

	/** Why she can't take an empty spot with her deck, or null. */
	const blockedFrom = (members: PvpTeamMember[], position: number): string | null => {
		const uma = index.umasById.get(member.uma)
		if (!uma) return "Not in the uma list"
		return releaseBlockReason(releaseFor("uma", uma.id)) ?? umaBlockReason(members, position, uma, index)
	}

	const put = async (target: Target) => {
		const { team, position, current } = target
		// Whose deck it becomes: the uma already there, or the post's own, without
		// the parents a post may show: this copies cards.
		const holder: PvpTeamMember = current ?? { ...teamMemberOf(member), position, parents: [] }
		const fill = deckToMemberCards(asDeck(member, index), holder, index, releaseFor)
		if (fill.cards.length === 0) {
			setReplacing(null)
			setError(`None of these cards can go in ${nameOf(holder.uma)}'s deck.`)
			return
		}
		setCopying(true)
		setError(null)
		try {
			// Counts the copy. What goes in is the deck on screen.
			const response = await galleryCopy(publicId)
			if (!response.ok) {
				setError(await refusalText(response, FAILED))
				return
			}
			const filled: PvpTeamMember = { ...holder, cards: fill.cards }
			if (!team) {
				if (!createTeam(ref, { members: [filled] })) {
					setError(`You can keep up to ${PVP_TEAM_CAP_PER_EVENT} teams for one event.`)
					return
				}
			} else {
				const others = team.members.filter((each) => each.position !== position)
				editTeam(team.key, { members: [...others, filled].sort((a, b) => a.position - b.position) })
			}
			onClose()
			const where = team ? `${teamName(team)}, spot ${position + 1}` : "a new team"
			const skipped = fill.skipped.map((skip) => `Left out ${skip.name}: ${skip.reason}.`)
			toast.success(`Deck copied to ${where}.`, {
				description: skipped.length > 0 ? skipped.join(" ") : undefined,
				action: { label: "Open", onClick: onOpenMyTeam },
			})
		} catch {
			setError(FAILED)
		} finally {
			setCopying(false)
		}
	}

	return (
		<GalleryModal title={`Copy ${posted}'s deck`} onClose={onClose}>
			<div className="flex flex-col gap-4 text-sm text-gray-300">
				{status === "error" ? (
					<p role="alert">Your teams didn't load.</p>
				) : status !== "ready" ? (
					<p className="flex items-center gap-2 text-gray-400" role="status">
						<Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
						Loading your teams…
					</p>
				) : replacing?.current ? (
					<div role="group" aria-label="Confirm" className="flex flex-col gap-4">
						<div className="flex items-center gap-3">
							<UmaPortrait uma={index.umasById.get(replacing.current.uma)} className="w-14 shrink-0" />
							<p className="min-w-0 text-gray-100">
								Replace {nameOf(replacing.current.uma)}'s {countLabel(replacing.current.cards.length, "card")}?
							</p>
						</div>
						<div className="flex justify-end gap-2">
							<button type="button" disabled={copying} onClick={() => setReplacing(null)} className={SECONDARY_BUTTON}>
								Keep them
							</button>
							<button type="button" disabled={copying} onClick={() => void put(replacing)} className={PRIMARY_BUTTON}>
								{copying && <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />}
								Replace
							</button>
						</div>
					</div>
				) : (
					<>
						{mine.map((team) => (
							<section key={team.key} aria-label={teamName(team)} className="flex flex-col gap-2">
								<h3 className="font-semibold text-gray-100">{teamName(team)}</h3>
								<ul className="grid grid-cols-3 gap-2">
									{POSITIONS.map((position) => {
										const current = memberAt(team.members, position)
										const blocked = current ? null : blockedFrom(team.members, position)
										const target: Target = { team, position, current }
										return (
											<Spot
												key={position}
												position={position}
												uma={current ? index.umasById.get(current.uma) : undefined}
												name={current ? nameOf(current.uma) : null}
												note={current ? (current.cards.length ? countLabel(current.cards.length, "card") : "No cards") : (blocked ?? `Add ${posted}`)}
												onPick={
													blocked || copying
														? undefined
														: () => {
																setError(null)
																if (current?.cards.length) setReplacing(target)
																else void put(target)
															}
												}
											/>
										)
									})}
								</ul>
							</section>
						))}
						{mine.length < PVP_TEAM_CAP_PER_EVENT && blockedFrom([], 0) === null && (
							<button
								type="button"
								disabled={copying}
								onClick={() => void put({ team: null, position: 0, current: undefined })}
								className={`self-start ${ACTION_BUTTON}`}
							>
								<Plus className="h-4 w-4" aria-hidden="true" />
								New team
							</button>
						)}
					</>
				)}
				{error && (
					<p role="alert" className="text-highlight">
						{error}
					</p>
				)}
			</div>
		</GalleryModal>
	)
}

/** One spot of a team: who is there and how many cards she has. No `onPick`: the spot can't take the deck, and `note` says why. */
function Spot({ position, uma, name, note, onPick }: {
	position: number
	uma: Parameters<typeof UmaPortrait>[0]["uma"]
	/** Null for an empty spot. */
	name: string | null
	note: string
	onPick?: () => void
}) {
	const body = (
		<>
			<span className="text-xs font-semibold text-gray-300">Spot {position + 1}</span>{" "}
			{name === null ? (
				<span className="flex aspect-square w-14 items-center justify-center rounded-lg border border-dashed border-gray-600 text-gray-400">
					{onPick && <Plus className="h-5 w-5" aria-hidden="true" />}
				</span>
			) : (
				<UmaPortrait uma={uma} className="w-14" />
			)}{" "}
			{name !== null && <span className="line-clamp-2 text-xs font-medium leading-tight text-gray-100">{name}</span>}{" "}
			<span className="text-[11px] leading-tight text-gray-400">{note}</span>
		</>
	)
	const box = "flex h-full w-full min-w-0 flex-col items-center gap-1 rounded-lg border p-2 text-center"
	return (
		<li className="min-w-0">
			{onPick ? (
				<button type="button" onClick={onPick} className={`${box} border-gray-600 bg-gray-700/50 transition hover:border-brand hover:bg-gray-700`}>
					{body}
				</button>
			) : (
				<div className={`${box} border-gray-700`}>{body}</div>
			)}
		</li>
	)
}
