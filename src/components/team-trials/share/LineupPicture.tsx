import type { CSSProperties } from "react"
import { ChartColumn } from "lucide-react"
import type { PortraitLayers } from "../../../types/portraitLayers"
import type { TeamTrialsRules, TrialsRaces, TrialsWeekEnd } from "../../../types/teamTrials"
import { formatDate } from "../../../utils/dateFormat"
import { slotSubject, type TrialsBook } from "../../../utils/teamTrialsLineup"
import { TRIALS_RACES, formatPoints } from "../../../utils/teamTrialsRating"
import { placeKey, type PictureFigures } from "../../../utils/teamTrialsShare"
import { classNumber } from "../../../utils/teamTrialsWeeks"
import { gradeLabel } from "../../../utils/veteranGrade"
import { Avatar } from "../../account/Avatar"
import { Wordmark } from "../../Wordmark"
import { GAME_ROOT, classEndSrc, classLabelSrc } from "../gameArt"
import { RoundPortrait } from "../RoundPortrait"
import { RankEmblem } from "../TrialsStage"

/** The end-of-week banners' words, for their alt text. */
const WEEK_END_TEXT: Record<Exclude<TrialsWeekEnd, "">, string> = { up: "Class promotion", stayed: "Class retention", down: "Class demotion" }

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
 * THE CLASS IN THE GAME'S OWN ART, and the figures (Daptrius, 2026-12-19;
 * notes/team-trials-plan-3.md, T6). The class was a small line over the
 * headline; it is the game's CLASS label now, where that line was, and on the
 * Current lineup the game's end-of-week banner beside it when last week's
 * result is logged and true for the class shown (utils/teamTrialsShare.ts,
 * `lastWeekEnd`). With stored matches, each runner's average in her race sits
 * under her name, each race's averages added up in its foot (the board's
 * receipt: a rule, then the total), and the five added up for the team in a
 * line under the board. That line says the match count most runners'
 * averages are over, once; only a runner whose count differs says hers.
 * The team's line stays when its total can't be shown, since it is what
 * names the figures above it.
 * A figure shows only where the data exists (`pictureFigures`): no matches,
 * no figures, and the picture is the lineup and the class.
 *
 * THE PICTURE NEVER FOLLOWS THE VIEWPORT. It is drawn off screen at one size,
 * but it is inside .tt-game, whose narrower-screen rules (teamTrials.css) are
 * media queries on the viewport: drawn from a phone, it lost every name and
 * shrank its portraits. The stylesheet's picture block pins each of those
 * back, so a picture made on a phone is the one made on a desktop.
 *
 * Draws only: the caller picks the lineup and the options. A place nobody is
 * in is left out, so a part-built lineup posts without holes drawn as boxes.
 */
export function LineupPicture({ rules, book, races, perRace, goal, className, figures = null, weekEnd = null, rating, ownerName, ownerPicture, ownerPictureLayers = null, now }: {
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
	/** The figures from the stored matches, or null for none (utils/teamTrialsShare.ts). */
	figures?: PictureFigures | null
	/** How last week ended, when it is true for this picture (`lastWeekEnd`); null shows no banner. */
	weekEnd?: Exclude<TrialsWeekEnd, ""> | null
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
	// The game's class ("Class 5.5" is the game's Class 5), drawn as the game's label.
	const classNo = classNumber(className)
	const classArt = classLabelSrc(classNo)
	// The match count most runners share is said once, on the team's line; a runner whose
	// count differs says hers under her figure (the header; utils/teamTrialsShare.ts).
	const common = figures?.matches ?? null
	const count = (matches: number) => `${matches} match average`
	// Any count under a runner makes every figure's box two lines tall, so the rows stay level.
	const anyOwn = figures != null && [...figures.runners.values()].some((runner) => runner.matches !== common)

	return (
		<div className="share-picture relative w-[960px] overflow-hidden text-gray-100">
			{/* A racecourse rail in the corner, in the theme's accent: decoration only. */}
			<div className="share-picture-track" />

			<header className="relative px-10 pt-9">
				<div className="flex items-start justify-between gap-8">
					<div className="flex min-w-0 items-center gap-4">
						{ownerPicture && <Avatar src={ownerPicture} layers={ownerPictureLayers} size="lg" oshi />}
						<div className="min-w-0">
							{classArt && (
								// The game's art is 48px tall and the picture is drawn at 2x: 34px keeps it close to sharp.
								<p className="flex h-[34px] items-center gap-3">
									<img className="h-full w-auto" src={classArt} alt={`Class ${classNo}`} />
									{weekEnd && <img className="h-[26px] w-auto" src={classEndSrc(weekEnd)} alt={WEEK_END_TEXT[weekEnd]} />}
								</p>
							)}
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

				<div className="g-board g-pic__board" data-each={anyOwn ? "" : undefined}>
					{TRIALS_RACES.map((race) => {
						const total = figures?.races[race.key]
						return (
							<section key={race.key} className="g-col">
								<header className="g-col__tab">
									<h2>{race.label}</h2>
								</header>
								<div className="g-col__body">
									<ol>
										{races[race.key].slice(0, perRace).map((slot, index) => {
											if (!slot) return null
											const subject = slotSubject(slot, book)
											const figure = figures?.runners.get(placeKey(race.key, index))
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
														{/* Every runner keeps the figure's line once any has one, so the three rows stay level across the columns. */}
														{figures && (
															<span className="g-pic__fig">
																{figure && <b>{formatPoints(figure.average)}</b>}
																{figure && figure.matches !== common && <small>{count(figure.matches)}</small>}
															</span>
														)}
													</span>
												</li>
											)
										})}
									</ol>
									{/* The receipt's total: a rule, then the three above added up. Every foot keeps its height. */}
									{figures && (
										<footer className="g-pic__foot">{total !== undefined && <b>{formatPoints(total)}</b>}</footer>
									)}
								</div>
							</section>
						)
					})}
				</div>

				{/* The team's line names the figures above it, so it stays when the total can't be shown (a Goal with a plan in it). */}
				{figures && (
					<p className="g-pic__team">
						<ChartColumn aria-hidden="true" />
						<span>{count(figures.matches)}</span>
						{figures.team != null && <b>{formatPoints(figures.team)}</b>}
					</p>
				)}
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
