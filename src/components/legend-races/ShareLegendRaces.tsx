import { useState } from "react"
import { PictureFooter, PictureHeadline, PictureMark } from "../share/PictureParts"
import { ShareOption, SharePictureButton } from "../share/SharePictureButton"
import { shareFileName } from "../../utils/shareFileName"
import type { RaceBatch } from "../../utils/dailyLegendRaces"
import type { MarkedLine, StarPieceActions } from "../../hooks/useStarPieces"
import { BatchRows } from "./BatchRows"
import { MarkedChart } from "./MarkedChart"
import { EstimatedKey } from "./parts"

const NOBODY: ReadonlySet<number> = new Set()

interface Shown {
	title: string
	/** Every batch, whatever the page is narrowed to. */
	batches: RaceBatch[]
	lines: MarkedLine[]
	oshiIds: ReadonlySet<number>
	actions: StarPieceActions | null
}

/**
 * "Share picture" on the Legend Races page: the whole schedule, the marked umas
 * with their Star Pieces, or both. The second starts off, every time, because
 * the picture is posted in public; without it the schedule shows no mark either.
 */
export function ShareLegendRaces(shown: Shown) {
	const [schedule, setSchedule] = useState(true)
	const [marked, setMarked] = useState(false)
	const canMark = shown.lines.length > 0
	const withMarked = marked && canMark
	const withSchedule = schedule || !withMarked
	return (
		<SharePictureButton
			buttonClassName="btn"
			blurb={canMark ? "A picture of the schedule and your marked umas, to post anywhere." : "A picture of the schedule, to post anywhere."}
			shareTitle={shown.title}
			filename={(stamp) => shareFileName("uma-legend-races", [], stamp)}
			optionsKey={`${withSchedule}|${withMarked}`}
			options={canMark && (
				// A picture has something in it, so taking off the last tick puts on the other.
				<>
					<ShareOption checked={withSchedule} onChange={(on) => { setSchedule(on); if (!on) setMarked(true) }}>Every uma</ShareOption>
					<ShareOption checked={withMarked} onChange={(on) => { setMarked(on); if (!on) setSchedule(true) }}>
						{shown.actions ? "My marked umas and Star Pieces" : "My marked umas"}
					</ShareOption>
				</>
			)}
			picture={(now) => <LegendRacesPicture {...shown} now={now} schedule={withSchedule} marked={withMarked} />}
		/>
	)
}

function LegendRacesPicture({ title, batches, lines, oshiIds, actions, now, schedule, marked }: Shown & { now: Date; schedule: boolean; marked: boolean }) {
	return (
		<div className="share-picture relative w-[1480px] overflow-hidden text-gray-100">
			<div className="share-picture-track" />
			<header className="relative flex items-start justify-between gap-8 px-10 pt-8 pb-5">
				<div>
					<PictureHeadline>{title}</PictureHeadline>
					<EstimatedKey className="mt-1.5 gap-1.5 text-[15px]" />
				</div>
				<PictureMark />
			</header>
			<div className="relative flex flex-col gap-3 px-10">
				{marked && <MarkedChart lines={lines} batches={batches} oshiIds={oshiIds} now={now} actions={actions} picture />}
				{schedule && <BatchRows batches={batches} marked={marked ? new Set(lines.map((line) => line.uma.id)) : NOBODY} onMark={null} oshiIds={oshiIds} now={now} picture />}
			</div>
			<PictureFooter lead="Plan your races at" now={now} />
		</div>
	)
}
