/**
 * "Make active" (notes/team-trials-plan-3.md, item 8, flow c): the player
 * planned an uma, trained her in the game, and now holds the veteran she
 * became. One window picks that veteran and the page swaps her in at once
 * (utils/teamTrialsLineup.ts `makeActive`). Opened from the buttons of a
 * race page column (RacePage.tsx) on a plan slot, either lineup, and on a Goal "Same uma,
 * stronger" runner.
 *
 * WHO IS OFFERED. The player's veterans of HER outfit only: a slot's veteran
 * must be its own outfit (the server's trained_umas.check_links), so any
 * other would be refused. Newest first, the Collection's own order (the
 * API's). A Stronger runner's own veteran is left out: she is who the runner
 * was before, not who she became, so with no other the window says so.
 *
 * NOT IN THE COLLECTION YET. Veterans are added in the Collection only (the
 * site's rule, notes/pvp-planner-plan.md, "Manage in the Collection"), so the
 * window's foot links there, its list started on her outfit (`?uma=`). The
 * player adds her, comes back, and presses Make active again.
 *
 * The plan she ran is left alone: with no slot holding her she sits on the
 * race's bench, deck and parents kept, and the bench's Delete removes her.
 */

import { Link } from "react-router-dom"
import { Library } from "lucide-react"
import type { CatalogueUma } from "../../types/pvpTeam"
import type { TrialsRaces, TrialsSlot } from "../../types/teamTrials"
import type { TrainedUma } from "../../types/trainedUma"
import type { TrialsBook } from "../../utils/teamTrialsLineup"
import { TRIALS_RACES, formatPoints, type TrialsRace } from "../../utils/teamTrialsRating"
import { gradeLabel } from "../../utils/veteranGrade"
import { tileLines } from "../../utils/veteranLook"
import { AptitudeRow, Chip, GameWindow } from "./gamePieces"
import { RoundPortrait } from "./RoundPortrait"

/** The button's label: the player's words, a planned runner made an active runner. The window's title has capitals. */
export const MAKE_ACTIVE = "Make active"

/** Where the Current lineup runs this very veteran, if anywhere. */
function placeOf(current: TrialsRaces, veteranId: number): TrialsRace | null {
	for (const race of TRIALS_RACES) if (current[race.key].some((slot) => slot?.trained_uma === veteranId)) return race
	return null
}

export function MakeActiveWindow({ book, race, slot, uma, current, onPick, onClose }: {
	book: TrialsBook
	race: TrialsRace
	/** The slot pressed: her outfit, her strategy here, and (a Stronger runner) the veteran she was. */
	slot: TrialsSlot
	uma: CatalogueUma
	/** The Current lineup, to say where a veteran already runs (picking her moves her). */
	current: TrialsRaces
	/** The veteran she became. */
	onPick: (veteran: TrainedUma) => void
	onClose: () => void
}) {
	// A Stronger runner's veteran is who she was, never who she became (the header comment).
	const was = slot.retrain ? slot.trained_uma : null
	// The book's map keeps the list's order, newest first.
	const hers = [...book.veteransById.values()].filter((veteran) => veteran.uma === uma.id && veteran.id !== was)
	// Only her old self in the Collection: "none" would read as if that one were missing.
	const empty = was != null && book.veteransById.get(was)?.uma === uma.id ? "No other veteran of her yet" : "None in your Collection"
	return (
		<GameWindow
			title={`${uma.name} · Make Active`}
			onClose={onClose}
			foot={
				// A link styled as the game's small button: the same markup as GameButton.
				<Link className="g-btn g-btn--sm" to={`/app/collection?uma=${uma.id}`}>
					<Library aria-hidden="true" />
					<span>Add her in your Collection</span>
				</Link>
			}
		>
			{hers.length === 0 ? (
				<p className="g-empty">{empty}</p>
			) : (
				<ul className="g-pick__list">
					{hers.map((veteran) => {
						const { title, sub } = tileLines(veteran, uma.name)
						const where = placeOf(current, veteran.id)
						return (
							<li key={veteran.id}>
								<button type="button" className="g-vet" onClick={() => onPick(veteran)}>
									<span className="g-vet__top">
										<RoundPortrait size="md" src={uma.portrait ?? uma.image} trained={uma.trained_icon} grade={gradeLabel(veteran.rank_grade)} style={slot.style} />
										<span className="g-vet__text">
											<b title={title}>{title}</b>
											<small>{sub}</small>
											{veteran.rank_score == null ? (
												<small>No score</small>
											) : (
												<span className="g-fig">
													<b>{formatPoints(veteran.rank_score)}</b>
												</span>
											)}
										</span>
									</span>
									{where && <Chip tone="info">In {where.label} now</Chip>}
									<AptitudeRow apt={veteran.apt} race={race} style={slot.style} />
								</button>
							</li>
						)
					})}
				</ul>
			)}
		</GameWindow>
	)
}
