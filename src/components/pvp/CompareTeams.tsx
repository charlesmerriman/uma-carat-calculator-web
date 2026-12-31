/**
 * "Compare teams": two of the player's teams for one event, side by side
 * (notes/compare-teams-plan.md). Opened from My team's toolbar; the team
 * selected there is on the left.
 *
 * ONLY WHAT DIFFERS. The umas are paired up, and under each pair are a line
 * when their parents differ and the cards one deck has and the other doesn't;
 * then the guide's recommended skills only one of the teams gets. It never says
 * which team is better, so there are no totals. Read only: editing stays on the
 * grid behind it.
 *
 * Two equal columns at every width, about 157px each on a phone, so names
 * wrap and are never cut. The browser's own modal dialog (GalleryModal) is
 * above every popup of the page, so nothing in here opens a hover card.
 */

import { useMemo, useState, type ReactNode } from "react"
import { ChevronDown } from "lucide-react"
import { useMemberFamily, memberLetters } from "../../hooks/useMemberFamily"
import { useOshiIds } from "../../hooks/useOshiIds"
import { useParentGames } from "../../hooks/useParentGames"
import type { PvpCatalogueIndex } from "../../hooks/usePvpCatalogue"
import type { RaceEvent } from "../../types"
import type { PvpGuide } from "../../types/pvpGuide"
import type { PvpTeamMember } from "../../types/pvpTeam"
import type { TrainedUma } from "../../types/trainedUma"
import type { ParentBook } from "../../utils/parents"
import { tierLabel } from "../../utils/pvpGuide"
import { nameLang } from "../../utils/skillList"
import { cardDifferences, differentParents, pairMembers, sameTeam, skillDifferences, type MemberPair, type SkillDifference } from "../../utils/teamDifferences"
import { FramedCard } from "../FramedCard"
import { FramedUma } from "../FramedUma"
import { StyleChip } from "./gallery/GalleryBits"
import { GalleryModal } from "./gallery/GalleryModal"
import { AptitudeLetters } from "./TeamGrid"

export interface ComparedTeam {
	key: string
	label: string
	members: PvpTeamMember[]
}

/** Two equal columns: the heads, the umas, the cards and the skills all stand on them. */
const SIDES = "grid grid-cols-2 gap-x-3 sm:gap-x-6"
/** The picture's column and the words', so every picture shares one edge and so does every name. */
const ART_ROW = "grid min-w-0 grid-cols-[2.5rem_minmax(0,1fr)] gap-x-2 sm:grid-cols-[3.25rem_minmax(0,1fr)] sm:gap-x-3"
const NAME = "[overflow-wrap:anywhere] text-sm leading-snug text-gray-100"

export function CompareTeams({ team, others, startOn, event, guide, index, veterans, onClose }: {
	/** The selected team, on the left. */
	team: ComparedTeam
	/** The event's other teams that have an uma, in the toolbar's order. */
	others: ComparedTeam[]
	/** The key of the one to open on. */
	startOn: string
	event: RaceEvent
	/** The event's guide, or null: no guide, or none this reader may read. Then no skills are listed. */
	guide: PvpGuide | null
	index: PvpCatalogueIndex
	veterans?: TrainedUma[]
	onClose: () => void
}) {
	const [otherKey, setOtherKey] = useState(startOn)
	const other = others.find((candidate) => candidate.key === otherKey) ?? others[0]
	const book = useMemo<ParentBook>(
		() => ({ umasById: index.umasById, veteransById: new Map((veterans ?? []).map((veteran) => [veteran.id, veteran])) }),
		[index, veterans]
	)
	const pairs = pairMembers(team.members, other.members, index.umasById)
	const same = sameTeam(pairs)
	const skills = guide && !same ? skillDifferences(guide, team.members, other.members, index) : null

	return (
		<GalleryModal title="Compare Teams" wide onClose={onClose}>
			{/* Pinned, so a scrolled phone still says whose column is whose. The
			    negative margins take the heads out to the dialog's own edges. */}
			<div className={`${SIDES} sticky -top-4 z-10 -mx-4 -mt-4 items-center border-b border-gray-700 bg-gray-800 px-4 py-2.5`}>
				<h3 className="text-sm font-bold text-gray-50 [overflow-wrap:anywhere]">{team.label}</h3>
				{others.length > 1 ? (
					// A closed menu can only cut a long name (Safari wraps none), so the
					// name is drawn as text and the menu lies over it, unseen.
					<span className="relative flex min-w-0 items-center gap-1.5 rounded-md border border-gray-600 bg-(--field-fill) py-1.5 pr-2 pl-2.5 transition hover:border-gray-500 has-focus-visible:border-brand">
						<span aria-hidden="true" className="min-w-0 flex-1 text-sm font-bold text-gray-50 [overflow-wrap:anywhere]">{other.label}</span>
						<ChevronDown className="h-4 w-4 shrink-0 text-gray-400" aria-hidden="true" />
						<select
							aria-label="Compare with"
							value={other.key}
							onChange={(change) => setOtherKey(change.target.value)}
							className="absolute inset-0 h-full w-full cursor-pointer appearance-none bg-(--card-fill) text-sm text-gray-50 opacity-0"
						>
							{others.map((candidate) => (
								<option key={candidate.key} value={candidate.key}>
									{candidate.label}
								</option>
							))}
						</select>
					</span>
				) : (
					<h3 className="text-sm font-bold text-gray-50 [overflow-wrap:anywhere]">{other.label}</h3>
				)}
			</div>

			{same ? (
				<p className="pt-6 pb-2 text-center text-sm text-gray-200">No differences</p>
			) : (
				<>
					<ul className="divide-y divide-gray-700">
						{pairs.map((pair) => (
							<Pair key={`${pair.left?.position ?? "none"}-${pair.right?.position ?? "none"}`} pair={pair} event={event} index={index} book={book} />
						))}
					</ul>
					{skills && (skills.left.length > 0 || skills.right.length > 0) && (
						<section aria-label="Recommended Skills" className="border-t border-gray-700 pt-4">
							<h3 className="card-heading mb-3">Recommended Skills</h3>
							<div className={SIDES}>
								<SkillList skills={skills.left} label={team.label} />
								<SkillList skills={skills.right} label={other.label} />
							</div>
						</section>
					)}
				</>
			)}
		</GalleryModal>
	)
}

function Nothing(): ReactNode {
	return <span className="text-sm text-gray-400">–</span>
}

/** Two umas side by side, and what differs between them. */
function Pair({ pair, event, index, book }: { pair: MemberPair; event: RaceEvent; index: PvpCatalogueIndex; book: ParentBook }) {
	const { left, right } = pair
	const games = useParentGames([left?.trained_uma ?? null, right?.trained_uma ?? null], book)
	const cards = cardDifferences(left, right)
	const differ = cards.left.length > 0 || cards.right.length > 0
	const side = (member: PvpTeamMember | null) => (member ? <UmaSide member={member} event={event} index={index} book={book} /> : <Nothing />)
	return (
		// The top room is for her ears, which rise over the frame.
		<li className="flex flex-col gap-3 pt-5 pb-4">
			<div className={SIDES}>
				{side(left)}
				{side(right)}
			</div>
			{differentParents(pair, games, index.umasById) && <p className="text-center text-sm text-gray-200">Different parents</p>}
			{differ && (
				<div className={SIDES}>
					<CardList cards={cards.left} index={index} />
					<CardList cards={cards.right} index={index} />
				</div>
			)}
			{/* Two debuffers with no cards yet have no deck to call the same. */}
			{!differ && left && left.cards.length > 0 && <p className="text-center text-sm text-gray-200">Same deck</p>}
		</li>
	)
}

/** One uma: her picture, name, style and the letters My team shows for her (memberLetters). */
function UmaSide({ member, event, index, book }: { member: PvpTeamMember; event: RaceEvent; index: PvpCatalogueIndex; book: ParentBook }) {
	const uma = index.umasById.get(member.uma)
	const oshiIds = useOshiIds()
	const family = useMemberFamily(member, uma, book)
	return (
		<div className={ART_ROW}>
			<FramedUma src={uma?.portrait ?? uma?.image ?? null} layers={uma?.portrait_layers} small={uma?.portrait_layers_small} sizes={52} oshi={oshiIds.has(member.uma)} className="w-full" />
			<div className="min-w-0">
				<p className={`${NAME} font-bold`}>{uma?.name ?? "Unknown uma"}</p>
				<StyleChip style={member.style} debuffer={member.is_debuffer === true} />
				{uma && !uma.placeholder && <AptitudeLetters apt={memberLetters(member, uma, family, book)} course={event} style={member.style} />}
			</div>
		</div>
	)
}

function CardList({ cards, index }: { cards: number[]; index: PvpCatalogueIndex }) {
	return (
		<ul className="flex min-w-0 flex-col gap-2">
			{cards.map((id, at) => {
				const card = index.cardsById.get(id)
				return (
					// The place in the key: a placeholder can be there twice.
					<li key={`${at}-${id}`} className={`${ART_ROW} items-center`}>
						{card ? <FramedCard card={card} className="w-full" /> : <span className="aspect-[3/4] w-full rounded-md bg-gray-700" aria-hidden="true" />}
						<span className={NAME}>{card?.name ?? "Unknown card"}</span>
					</li>
				)
			})}
		</ul>
	)
}

function SkillList({ skills, label }: { skills: SkillDifference[]; label: string }) {
	if (skills.length === 0) return <Nothing />
	return (
		<ul aria-label={label} className="flex min-w-0 flex-col gap-2.5">
			{skills.map(({ skill, tier, sources }) => (
				// On a phone the tier sits under the icon, so the name gets the column's full width.
				<li key={skill.id} className="grid min-w-0 grid-cols-[1.5rem_minmax(0,1fr)] grid-rows-[auto_1fr] items-start gap-x-2 gap-y-1 sm:grid-cols-[1.5rem_minmax(0,1fr)_auto] sm:grid-rows-none">
					{skill.image ? (
						<img src={skill.image} alt="" loading="lazy" decoding="async" className="h-6 w-6" />
					) : (
						<span className="h-6 w-6 rounded-full bg-gray-700" aria-hidden="true" />
					)}
					<span className="row-span-2 min-w-0 sm:row-span-1">
						<span className={`${NAME} block`} lang={nameLang(skill.name)}>{skill.name}</span>
						<span className="block text-xs leading-snug text-gray-300 [overflow-wrap:anywhere]">{sources.join(", ")}</span>
					</span>
					{tier !== null && (
						<span className="justify-self-center rounded border sm:mt-0.5 border-gray-600 bg-gray-900 px-1 text-[10px] font-bold text-gray-300">{tierLabel(tier)}</span>
					)}
				</li>
			))}
		</ul>
	)
}
