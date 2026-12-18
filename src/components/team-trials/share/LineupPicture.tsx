import type { CSSProperties } from "react"
import type { PortraitLayers } from "../../../types/portraitLayers"
import type { TeamTrialsRules, TrialsRaces } from "../../../types/teamTrials"
import { formatDate } from "../../../utils/dateFormat"
import { slotSubject, type TrialsBook } from "../../../utils/teamTrialsLineup"
import { TRIALS_RACES } from "../../../utils/teamTrialsRating"
import { gradeLabel } from "../../../utils/veteranGrade"
import { Avatar } from "../../account/Avatar"
import { Wordmark } from "../../Wordmark"
import { GAME_ROOT } from "../gameArt"
import { RoundPortrait } from "../RoundPortrait"
import { RankEmblem } from "../TrialsStage"

/**
 * A Team Trials lineup as a picture, made to be posted (notes/team-trials-plan.md,
 * PR 10; canvas still 14 sketched the content).
 *
 * The frame is the pull plan's and the PvP team's (PlanPicture, TeamPicture):
 * the same 960px poster drawn at 2x, the theme's glow, the racecourse in the
 * corner, a headline that says whose it is, the wordmark and the footer.
 *
 * Inside the frame sits one card in the game's look, the page's own pieces at
 * a poster's size: the team room with the five Aces standing over their
 * columns, the Team Rank emblem above them (only while the box is ticked),
 * and the five races, each with its runners as the board's round portraits,
 * the Ace wearing the game's ACE mark.
 *
 * The card wears the game's root class itself, because the picture is mounted
 * off screen, outside the page's own root (the same reason a window does). So
 * it takes the page's palette with it: the game's daylight on a light theme,
 * the night palette on a dark one (owner, 2026-12-18; teamTrials.css "Night").
 *
 * ONE LINEUP, DRAWN PLAINLY (owner, 2026-12-15): the picture is the Current
 * lineup or the Goal lineup, never one marked against the other. So it leaves
 * out what the board draws to compare them: no "Planned" or "Stronger" tag and
 * no dashed ring. Every runner is her portrait, her strategy and, when a
 * veteran is linked, that veteran's rank badge.
 *
 * Draws only: the caller picks the lineup and the options. A place nobody is
 * in is left out, so a part-built lineup posts without holes drawn as boxes.
 */
export function LineupPicture({ rules, book, races, perRace, goal, className, rating, ownerName, ownerPicture, ownerPictureLayers = null, now }: {
	rules: TeamTrialsRules
	book: TrialsBook
	/** The lineup on the board when the panel opened. */
	races: TrialsRaces
	/** How many run each race in the player's class. */
	perRace: number
	/** The Goal lineup is the one being posted. */
	goal: boolean
	/** The player's class ("Class 6"), or null when they haven't said. */
	className: string | null
	/** The lineup's Team Rank points, or null to leave Team Rank off ("Show Team Rank" unticked). */
	rating: number | null
	/** Shown only when the player ticks the box; null reads "My ...". */
	ownerName: string | null
	/** The account's picture (its first favorite uma), under the same box. */
	ownerPicture: string | null
	/** The same picture's layered art. */
	ownerPictureLayers?: PortraitLayers | null
	now: Date
}) {
	const what = goal ? "Team Trials goal" : "Team Trials lineup"

	return (
		<div className="share-picture relative w-[960px] overflow-hidden text-gray-100">
			{/* A racecourse rail in the corner, in the theme's accent: decoration only. */}
			<div className="share-picture-track" />

			<header className="relative px-10 pt-9">
				<div className="flex items-start justify-between gap-8">
					<div className="flex min-w-0 items-center gap-4">
						{ownerPicture && <Avatar src={ownerPicture} layers={ownerPictureLayers} size="lg" oshi />}
						<div className="min-w-0">
							<p className="text-[13px] font-bold tracking-[0.12em] text-brand uppercase">{className ? `Team Trials · ${className}` : "Team Trials"}</p>
							<h2 className="font-display mt-1.5 text-[2.375rem] leading-[1.08] font-bold tracking-tight text-gray-50">
								{ownerName ? `${ownerName}'s ${what}` : `My ${what}`}
							</h2>
						</div>
					</div>
					<Wordmark size="card" />
				</div>
			</header>

			<div className={`${GAME_ROOT} g-pic relative mx-10 mt-7`}>
				<div className="g-stage g-pic__stage" data-bare={rating == null ? "" : undefined}>
					<div className="g-stage__room" />
					{rating != null && (
						<div className="g-ranks">
							<RankEmblem rules={rules} value={rating} label="Team Rank" />
						</div>
					)}
					<ol className="g-aces">
						{TRIALS_RACES.map((race, order) => {
							const ace = races[race.key][0]
							const uma = ace ? book.umasById.get(ace.uma) : undefined
							const art = uma?.portrait ?? uma?.image
							return (
								// --n layers the middle Ace in front, as on the page's stage.
								<li key={race.key} style={{ "--n": order } as CSSProperties}>
									<span>{art && <img alt="" src={art} />}</span>
								</li>
							)
						})}
					</ol>
				</div>

				<div className="g-board g-pic__board">
					{TRIALS_RACES.map((race) => (
						<section key={race.key} className="g-col">
							<header className="g-col__tab">
								<h2>{race.label}</h2>
							</header>
							<div className="g-col__body">
								<ol>
									{races[race.key].slice(0, perRace).map((slot, index) => {
										if (!slot) return null
										const subject = slotSubject(slot, book)
										return (
											// Keyed by place: a lineup holds a character once, but a place is the surer key.
											<li key={index}>
												<span className="g-slot">
													<RoundPortrait
														src={subject.uma?.portrait ?? subject.uma?.image}
														trained={subject.uma?.trained_icon}
														ace={index === 0}
														grade={subject.veteran ? gradeLabel(subject.veteran.rank_grade) : null}
														style={slot.style}
													/>
													<span className="g-name">{subject.uma?.name ?? "Unknown uma"}</span>
												</span>
											</li>
										)
									})}
								</ol>
							</div>
						</section>
					))}
				</div>
			</div>

			<footer className="relative mt-8 flex items-center justify-between gap-4 border-t border-edge px-10 py-5 text-sm">
				<p className="text-gray-300">
					Made at <span className="font-semibold text-brand">umacaratcalculator.com</span>
				</p>
				<p className="text-gray-400">As of {formatDate(now.toISOString())}</p>
			</footer>
		</div>
	)
}
