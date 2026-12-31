/**
 * "Put in a slot" (the team, 2026-12-21): an uma on a race page goes straight
 * into the lineup, a planned one from the bench or a veteran from "Ran it
 * before" (2026-12-24). Without it the only way in is the other way round,
 * from the slot, through its picker. The window lists the race's places, each
 * with who stands there now, and one press puts her in it (teamTrialsPlans.ts
 * `putInSlot`). It only needs to know which uma: the page holds the slot she
 * would make.
 *
 * WHICH PLACES: the ones the account's class fields (`perRace`), never always
 * three: a place the page doesn't draw would hide her.
 *
 * NOT "Make active" (MakeActiveWindow.tsx). That one links the veteran a
 * trained plan became; a plan put in a slot here is still a plan, only on the
 * lineup now.
 *
 * Her character may already run somewhere on this lineup (her own veteran,
 * another outfit). She is one runner on the whole team, so she moves and
 * whoever stood in the place pressed takes the old one (`placeRunner`); a chip
 * says where that is, in the picker's words.
 */

import type { TrialsRaces, TrialsSlot } from "../../types/teamTrials"
import { slotSubject, whereOnTeam, type TrialsBook } from "../../utils/teamTrialsLineup"
import { formatPoints, trialsRace, type TrialsRace } from "../../utils/teamTrialsRating"
import { gradeLabel } from "../../utils/veteranGrade"
import { Chip, GameWindow } from "./gamePieces"
import { EmptyPortrait, RoundPortrait } from "./RoundPortrait"

/** The button's label. The window's title is the same with capitals. */
export const PUT_IN_SLOT = "Put in a slot"

export function PutInSlotWindow({ book, race, races, perRace, goal, uma, onPick, onClose }: {
	book: TrialsBook
	race: TrialsRace
	/** The lineup on the board: whose places are offered. */
	races: TrialsRaces
	perRace: number
	/** The Goal lineup is showing: a stronger runner counts her target there. */
	goal: boolean
	/** Who is being put in: her outfit's id. */
	uma: number
	onPick: (index: number) => void
	onClose: () => void
}) {
	const name = book.umasById.get(uma)?.name ?? "Unknown uma"
	const where = whereOnTeam(races, uma, book)
	return (
		<GameWindow title={`${name} · Put in a Slot`} onClose={onClose}>
			<div className="g-dialog__body">
				{where && (
					<p>
						<Chip tone="info">In {trialsRace(where.race).label} now</Chip>
					</p>
				)}
				<ul className="g-places">
					{races[race.key].slice(0, perRace).map((slot, index) => (
						<li key={index}>
							<button type="button" className="g-vet" onClick={() => onPick(index)}>
								<span className="g-vet__top">
									{slot ? <Holder book={book} slot={slot} index={index} goal={goal} /> : <EmptyPlace index={index} />}
								</span>
							</button>
						</li>
					))}
				</ul>
			</div>
		</GameWindow>
	)
}

function EmptyPlace({ index }: { index: number }) {
	return (
		<>
			<EmptyPortrait size="md" ace={index === 0} />
			<span className="g-vet__text">
				<small>Slot {index + 1}</small>
				<b>Empty</b>
			</span>
		</>
	)
}

/** Who stands in a place now, with the figure her column shows. */
function Holder({ book, slot, index, goal }: { book: TrialsBook; slot: TrialsSlot; index: number; goal: boolean }) {
	const subject = slotSubject(slot, book)
	const name = subject.uma?.name ?? "Unknown uma"
	const usesTarget = subject.kind === "plan" || (goal && subject.kind === "stronger")
	const figure = usesTarget ? subject.goalScore : subject.score
	return (
		<>
			<RoundPortrait
				size="md"
				src={subject.uma?.portrait ?? subject.uma?.image}
				trained={subject.uma?.trained_icon}
				ace={index === 0}
				grade={subject.veteran ? gradeLabel(subject.veteran.rank_grade) : null}
				style={slot.style}
				tag={subject.kind === "plan" ? "planned" : subject.kind === "stronger" ? "stronger" : undefined}
				plan={subject.kind === "plan"}
			/>
			<span className="g-vet__text">
				<small>Slot {index + 1}</small>
				<b title={name}>{name}</b>
				{figure != null && (
					<span className="g-fig">
						<b>{formatPoints(figure)}</b>
						{usesTarget && subject.target != null && <small>target</small>}
					</span>
				)}
			</span>
		</>
	)
}
