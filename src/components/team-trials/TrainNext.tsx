/**
 * The Train next tab, "By letters": per race, the place that adds least to
 * Team Rank, what a veteran at the player's own usual level would add there,
 * the two letters that race reads, the four strategies, and the umas that
 * start with both letters (utils/teamTrialsTrainNext.ts).
 *
 * A Team Rank figure and nothing more: the one line at the top says so.
 *
 * Once a match has been read the tab opens on "From your last match"
 * (MatchReview.tsx) instead, with a switch back to the letters.
 */

import { useState, type ReactNode } from "react"
import { slotSubject, type TrialsBook } from "../../utils/teamTrialsLineup"
import { formatPoints } from "../../utils/teamTrialsRating"
import type { TrainGap } from "../../utils/teamTrialsTrainNext"
import { gradeLabel } from "../../utils/veteranGrade"
import { AptitudeRow, Chip, StyleMark } from "./gamePieces"
import { EmptyPortrait, RoundPortrait } from "./RoundPortrait"

/** What the place holds now, in a few words. */
function stateOf(gap: TrainGap, book: TrialsBook): string {
	if (!gap.slot) return "Empty"
	const subject = slotSubject(gap.slot, gap.race, book)
	if (subject.kind === "plan") return "Planned, not trained yet"
	if (subject.score == null) return "No evaluation on record"
	return `counts ${formatPoints(gap.counts)} of ${formatPoints(subject.score)}`
}

function Gap({ gap, book, average }: { gap: TrainGap; book: TrialsBook; average: number }) {
	const subject = gap.slot ? slotSubject(gap.slot, gap.race, book) : null
	return (
		<section className="g-col g-gap" aria-label={`${gap.race.label}, slot ${gap.index + 1}`}>
			<header className="g-col__tab">
				<h2>
					{gap.race.label}, slot {gap.index + 1}
				</h2>
				<b>+{formatPoints(gap.gain)}</b>
			</header>
			<div className="g-col__body g-gap__body">
				<p className="g-gap__basis">Team Rank, at your top fifteen's average of {formatPoints(average)}</p>
				<div className="g-gap__now">
					{subject && gap.slot ? (
						<RoundPortrait
							size="md"
							src={subject.uma?.portrait ?? subject.uma?.image}
							grade={subject.veteran ? gradeLabel(subject.veteran.rank_grade) : null}
							style={gap.slot.style}
							plan={subject.kind === "plan"}
						/>
					) : (
						<EmptyPortrait size="md" />
					)}
					<span className="g-gap__who">
						<b>{subject ? subject.uma?.name ?? "Unknown uma" : "No one yet"}</b>
						<small>In the slot now · {stateOf(gap, book)}</small>
					</span>
					{subject && gap.slot && <AptitudeRow apt={subject.apt} race={gap.race} style={gap.slot.style} />}
				</div>
				<div className="g-gap__with">
					<span>Letters this race reads</span>
					<Chip tone="good">{gap.race.surfaceName} A</Chip>
					<Chip tone="good">{gap.race.distanceName} A</Chip>
				</div>
				<div className="g-gap__with">
					<span>Strategies</span>
					{gap.styles.map((style) => (
						<span key={style.key} className="g-chip">
							<StyleMark style={style.key} />
							{style.label}
							{style.taken && <small> · in the race</small>}
						</span>
					))}
				</div>
				<h3 className="g-sub">Umas that start with both letters</h3>
				<ul className="g-gap__fits">
					{gap.fits.map((uma) => (
						<li key={uma.id}>
							<RoundPortrait size="md" src={uma.portrait ?? uma.image} />
							<span>{uma.name}</span>
						</li>
					))}
					{gap.fits.length === 0 && <li className="g-gap__none">None that aren't on the team already</li>}
					{gap.moreFits > 0 && <li className="g-gap__none">and {gap.moreFits} more</li>}
				</ul>
			</div>
		</section>
	)
}

/** The "By letters" view: each race's weakest place against the player's own usual level. */
function ByLetters({ gaps, book, average }: { gaps: TrainGap[]; book: TrialsBook; average: number | null }) {
	if (average === null) {
		return <p className="g-card g-empty">Add a veteran with an evaluation to your Collection and this tab has a level to measure against.</p>
	}
	return (
		<>
			<p className="g-gap__basis g-gap__note">Sized by Team Rank only. It says nothing about who wins a race.</p>
			<div className="g-grid2">
				{gaps.map((gap) => (
					<Gap key={gap.race.key} gap={gap} book={book} average={average} />
				))}
				{gaps.length === 0 && <p className="g-card g-empty">No slot is far enough under your top fifteen's average to call a gap.</p>}
			</div>
		</>
	)
}

export function TrainNext({ gaps, book, average, review }: {
	gaps: TrainGap[]
	book: TrialsBook
	/** The player's usual level (utils/teamTrialsTrainNext.ts usualLevel), null with no evaluation on record. */
	average: number | null
	/** The last match's review (MatchReview), when one has been read: it shows first, with a switch to the letters. */
	review?: ReactNode
}) {
	const [view, setView] = useState<"match" | "letters">("match")
	if (!review) return <ByLetters gaps={gaps} book={book} average={average} />
	return (
		<>
			<div className="g-seg" role="group" aria-label="Train next">
				<button type="button" aria-pressed={view === "match"} onClick={() => setView("match")}>
					From your last match
				</button>
				<button type="button" aria-pressed={view === "letters"} onClick={() => setView("letters")}>
					By letters
				</button>
			</div>
			{view === "match" ? review : <ByLetters gaps={gaps} book={book} average={average} />}
		</>
	)
}
