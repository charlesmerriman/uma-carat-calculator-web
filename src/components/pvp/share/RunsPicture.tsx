import { X } from "lucide-react"
import type { RaceEvent } from "../../../types"
import type { PortraitLayers } from "../../../types/portraitLayers"
import type { CatalogueUma } from "../../../types/pvpTeam"
import type { PvpRun } from "../../../types/pvpRun"
import type { TrainedUma } from "../../../types/trainedUma"
import { formatDate } from "../../../utils/dateFormat"
import { splitEventName } from "../../../utils/pvpEvent"
import { STYLE_LABELS, styleColor } from "../../../utils/pvpGuide"
import { formatRate, type Tally } from "../../../utils/pvpRuns"
import { runsFigures, type PictureFinals, type PictureRace, type PictureRound, type PictureTicket, type PictureUma } from "../../../utils/runsPicture"
import { splitUmaName } from "../../../utils/teamPicture"
import { veteranText } from "../../../utils/veteranGrade"
import { Avatar } from "../../account/Avatar"
import { FramedUma } from "../../FramedUma"
import { Wordmark } from "../../Wordmark"

/**
 * A player's Champions Meeting results as a picture, made to be posted.
 *
 * TeamPicture's sibling: the same 960px frame drawn at 2x, the event's art
 * faded behind the top, the theme's glow, the racecourse in the corner and the
 * last row. Between them it runs from the one number people post to the detail
 * behind it: the win rate and the Finals, then each uma, then all 16 tickets at
 * once, which the page can only show a day at a time.
 *
 * With only the Finals logged there is nothing for the rest to say, so the
 * Finals block is the whole picture (utils/runsPicture.ts, `days` null).
 *
 * EVERY SIZE IS A FIXED PIXEL SIZE. The page's own Summary and Pip change with
 * the viewport (`sm:`), so mounting them here would give a phone a different
 * picture from a desktop's.
 *
 * Draws only; the figures are utils/runsPicture.ts's, from the page's own
 * counting. Every colour is a theme token.
 */
export function RunsPicture({ event, runs, umasById, isFavorite, veterans, ownerName, ownerPicture, ownerPictureLayers = null, now }: {
	event: RaceEvent
	runs: PvpRun[]
	umasById: ReadonlyMap<number, CatalogueUma>
	/** The player's favorites, framed in the rainbow. */
	isFavorite: (umaId: number) => boolean
	/** The account's veterans when "Show my veterans" is ticked, else null. */
	veterans: TrainedUma[] | null
	/** Shown only when the player ticks the box; null reads "My ... results". */
	ownerName: string | null
	/** The account's picture (its first favorite uma), under the same box. */
	ownerPicture: string | null
	ownerPictureLayers?: PortraitLayers | null
	now: Date
}) {
	const { kicker, title } = splitEventName(event)
	const { days, finals } = runsFigures(runs, veterans)
	// Three across, but two or four go two across: a fourth card alone on a row leaves a hole.
	const twoAcross = days !== null && (days.umas.length === 2 || days.umas.length === 4)
	const faces: Faces = { umasById, isFavorite }
	const art = event.image
	// See-through over the art, so it reads behind the top blocks; solid without it.
	const fill = art ? "bg-[color-mix(in_srgb,var(--card-fill)_78%,transparent)]" : "bg-(--card-fill)"

	return (
		<div className={`share-picture ${art ? "share-picture--art" : ""} relative w-[960px] overflow-hidden text-gray-100`}>
			{art && (
				<>
					<img src={art} alt="" className="share-picture-art" />
					<div className="share-picture-glow" />
				</>
			)}
			{/* A racecourse rail in the corner, in the theme's accent: decoration only. */}
			<div className="share-picture-track" />

			<header className="relative flex items-start justify-between gap-8 px-10 pt-9">
				<div className="flex min-w-0 items-center gap-4">
					{ownerPicture && <Avatar src={ownerPicture} layers={ownerPictureLayers} size="lg" oshi />}
					<div className="min-w-0">
						{kicker && <p className="text-[13px] font-bold tracking-[0.12em] text-brand uppercase">{kicker}</p>}
						<h2 className="font-display mt-1.5 text-[2.375rem] leading-[1.08] font-bold tracking-tight text-gray-50">
							{ownerName ? `${ownerName}'s ${title} results` : `My ${title} results`}
						</h2>
						<p className="mt-2 text-[15px] text-gray-300">{`${formatDate(event.start_date)} to ${formatDate(event.end_date)}`}</p>
					</div>
				</div>
				{/* Never squeezed: a long headline wraps, and the wordmark keeps its one line. */}
				<div className="shrink-0 whitespace-nowrap">
					<Wordmark size="card" />
				</div>
			</header>

			<div className="relative mx-10 mt-6 flex gap-4">
				{days && <WinRateBlock total={days.total} fill={fill} alone={!finals} />}
				{finals && <FinalsBlock finals={finals} faces={faces} fill={fill} alone={!days} />}
			</div>

			{days && (
				<>
					<div className="relative mx-10 mt-7">
						<h3 className={HEADING}>By uma</h3>
						<div className={`mt-3 grid gap-4 ${twoAcross ? "grid-cols-2" : "grid-cols-3"}`}>
							{days.umas.map((uma) => (
								<UmaCard key={uma.key} uma={uma} faces={faces} wide={twoAcross} />
							))}
						</div>
					</div>
					{days.rounds.map((round) => (
						<RoundTickets key={round.round} round={round} faces={faces} />
					))}
				</>
			)}

			{/* A plain div: the ad network adds its privacy links to every footer
			    element on the page, and they were drawn into the picture. */}
			<div className="relative mt-8 flex items-center justify-between gap-4 border-t border-edge px-10 py-[18px] text-sm">
				<p className="text-gray-300">
					Track your runs at <span className="font-semibold text-brand">umacaratcalculator.com</span>
				</p>
				<p className="text-gray-400">As of {formatDate(now.toISOString())}</p>
			</div>
		</div>
	)
}

/** What drawing a face needs. */
interface Faces {
	umasById: ReadonlyMap<number, CatalogueUma>
	isFavorite: (umaId: number) => boolean
}

const BLOCK = "rounded-2xl border border-edge shadow-(--card-shadow)"
const HEADING = "font-display text-[21px] leading-none font-bold text-gray-50"
const LABEL = "text-[13px] font-semibold tracking-wider text-gray-300 uppercase"

/** One uma's portrait. The caller leaves a sixth of its width free above it for the ears (FramedUma). */
function Face({ id, faces, alt = "", className }: { id: number | undefined; faces: Faces; alt?: string; className: string }) {
	const uma = id === undefined ? undefined : faces.umasById.get(id)
	return <FramedUma src={uma?.portrait ?? uma?.image} layers={uma?.portrait_layers} oshi={id !== undefined && faces.isFavorite(id)} alt={alt} className={className} />
}

/**
 * A name's text size. "Matikanetannhauser" is one word, so it has nowhere to
 * wrap and ran out of its card: a name with a word that long drops a size.
 */
function nameSize(name: string, size: string, longSize: string): string {
	return name.split(" ").some((word) => word.length > 14) ? longSize : size
}

/**
 * The biggest number on the picture. With no Finals beside it, it takes the
 * whole row as a low band, its count at the far edge like an uma's card.
 */
function WinRateBlock({ total, fill, alone }: { total: Tally; fill: string; alone: boolean }) {
	const count = `${total.wins} of ${total.raced} races`
	const rate = formatRate(total)
	// "100%" beside the Finals drops a size: on Winning Live's wide face it ran past the block's padding.
	const size = !alone && rate.length > 3 ? "text-[72px]" : "text-[84px]"
	return (
		<section aria-label="Win rate" className={`${BLOCK} ${fill} flex flex-col justify-between px-6 py-5 ${alone ? "flex-1" : "w-[316px] shrink-0"}`}>
			<p className={LABEL}>Win rate</p>
			<div className={alone ? "mt-2 flex items-baseline justify-between gap-6" : "contents"}>
				<p className={`font-display leading-none font-bold text-gray-50 tabular-nums ${size}`}>{rate}</p>
				<p className={`text-gray-200 tabular-nums ${alone ? "text-[24px]" : "text-[17px]"}`}>{count}</p>
			</div>
		</section>
	)
}

/**
 * The placement and the three who ran it, the winner in a thin ring. Their
 * names are in the cards right below, so they're under the faces only when
 * this block is the whole picture.
 */
function FinalsBlock({ finals, faces, fill, alone }: { finals: PictureFinals; faces: Faces; fill: string; alone: boolean }) {
	// "Won" and "Lost" (no placement logged) are wider than "1st" and would push the faces out on Winning Live.
	const word = !/^\d/.test(finals.result)
	const size = alone ? "text-[84px]" : word ? "text-[42px]" : "text-[60px]"
	return (
		<section aria-label="Finals" className={`${BLOCK} ${fill} flex min-w-0 flex-1 justify-between gap-6 px-6 py-5`}>
			{/* justify-between, as in the win rate's block: the labels share a line at the top and the last lines one at the bottom. */}
			<div className="flex shrink-0 flex-col justify-between">
				<p className={LABEL}>Finals</p>
				<p className={`font-display leading-none font-bold text-gray-50 ${size}`}>{finals.result}</p>
				{/* An empty line when the group was never set, so the placement stays in the middle. */}
				<p className="min-h-[25px] text-[17px] text-gray-200">{finals.group}</p>
			</div>
			{finals.runners.length > 0 && (
				// The top padding is the ears' room.
				<div className={`flex ${alone ? "items-start gap-5 pt-7" : "items-end gap-3.5 pt-4"}`}>
					{finals.runners.map((runner) => {
						const { name } = splitUmaName(faces.umasById.get(runner.uma)?.name ?? "Unknown uma")
						const won = runner.position === finals.winner
						return (
							<div key={runner.position} className={`flex flex-col items-center ${alone ? "w-[156px]" : "w-[104px]"}`}>
								<Face
									id={runner.uma}
									faces={faces}
									alt={won ? `${name} won the Finals` : name}
									className={`w-full ${won ? "ring-3 ring-brand" : ""}`}
								/>
								{alone && <p className={`mt-3 text-center leading-tight font-semibold text-gray-100 ${nameSize(name, "text-[17px]", "text-[13.5px]")}`}>{name}</p>}
							</div>
						)
					})}
				</div>
			)}
		</section>
	)
}

function UmaCard({ uma, faces, wide }: {
	uma: PictureUma
	faces: Faces
	/** Two across, where the longest name fits at full size. */
	wide: boolean
}) {
	const { name, outfit } = splitUmaName(faces.umasById.get(uma.uma)?.name ?? "Unknown uma")
	return (
		<section aria-label={name} className={`${BLOCK} flex flex-col bg-(--card-fill) px-4 pt-5 pb-4`}>
			{/* A fixed height that holds a two-line name, its outfit and its style, so the win
			    rates of a row share one line whatever sits above or below them. */}
			<div className="flex min-h-[86px] items-start gap-3">
				<Face id={uma.uma} faces={faces} className="w-[76px] shrink-0" />
				<div className="min-w-0 flex-1">
					{/* The body face, not the display one: Winning Live's is 40% wider. */}
					<p className={`leading-[1.15] font-bold text-gray-50 ${wide ? "text-[17px]" : nameSize(name, "text-[17px]", "text-[13.5px]")}`}>{name}</p>
					{outfit && <p className="mt-0.5 text-[13.5px] leading-tight text-gray-300">{outfit}</p>}
					{uma.style && (
						<p className="mt-1.5 flex items-center gap-1.5 text-[13.5px] text-gray-200">
							<span className="size-2 shrink-0 rounded-full" style={{ background: styleColor(uma.style) }} />
							{STYLE_LABELS[uma.style]}
						</p>
					)}
				</div>
			</div>
			<div className="mt-2 flex items-baseline justify-between gap-2">
				<p className="font-display text-[34px] leading-none font-bold text-gray-50 tabular-nums">{formatRate(uma)}</p>
				<p className="text-[15px] text-gray-200 tabular-nums">{`${uma.wins} of ${uma.raced} won`}</p>
			</div>
			{uma.places && <p className="mt-2 text-[13px] text-gray-300 tabular-nums">{uma.places}</p>}
			{uma.veteran && <p className="mt-2 text-[13px] font-semibold text-brand">{veteranText(uma.veteran)}</p>}
			{uma.noVeteran && <p className="mt-2 text-[13px] text-gray-300">No veteran picked</p>}
		</section>
	)
}

/** A round: its best ticket (the one the game counts) and its two days side by side. */
function RoundTickets({ round, faces }: { round: PictureRound; faces: Faces }) {
	return (
		<section aria-label={`Round ${round.round}`} className="relative mx-10 mt-7">
			<div className="flex items-baseline justify-between gap-4">
				<h3 className={HEADING}>{`Round ${round.round}`}</h3>
				{round.best && (
					<p className="text-[15px] text-gray-200">
						Best ticket <span className="font-bold text-gray-50 tabular-nums">{round.best}</span>
					</p>
				)}
			</div>
			<div className="mt-3 grid grid-cols-2 gap-4">
				{round.days.map(({ day, total, tickets }) => (
					<div key={day} className={`${BLOCK} bg-(--card-fill) px-4 pt-3.5 pb-4`}>
						<div className="flex items-baseline justify-between gap-3">
							<h4 className="text-[17px] font-bold text-gray-50">{`Day ${day}`}</h4>
							<p className="text-[15px] text-gray-200 tabular-nums">{total.raced ? `${total.wins} of ${total.raced} won` : "–"}</p>
						</div>
						{/* gap-3.5: the ears of one row's faces rise 8px, and must not touch the row above. */}
						<div className="mt-4 flex flex-col gap-3.5">
							{tickets.map((ticket) => (
								<TicketLine key={ticket.ticket} ticket={ticket} faces={faces} />
							))}
						</div>
					</div>
				))}
			</div>
		</section>
	)
}

function TicketLine({ ticket, faces }: { ticket: PictureTicket; faces: Faces }) {
	return (
		<div role="group" aria-label={`Ticket ${ticket.ticket}`} className="flex h-12 items-center">
			<p className="w-[72px] shrink-0 text-[14px] font-semibold text-gray-200">{`Ticket ${ticket.ticket}`}</p>
			{ticket.skipped ? (
				<p className="text-[15px] text-gray-300">Skipped</p>
			) : (
				<>
					<div className="flex gap-2">
						{ticket.races.map((race, index) => (
							<RaceSquare key={index} race={race} faces={faces} />
						))}
					</div>
					<p className="font-display ml-auto text-[22px] leading-none font-bold text-gray-50 tabular-nums">{ticket.score}</p>
				</>
			)}
		</div>
	)
}

/** The winner's face, a cross for a loss, a dash for a race a stopped ticket never ran, or an empty square. */
function RaceSquare({ race, faces }: { race: PictureRace; faces: Faces }) {
	if (race.result === "won") return <Face id={race.runner?.uma} faces={faces} alt="Won" className="w-12" />
	const square = "flex size-12 items-center justify-center rounded-[5px]"
	if (race.result === "lost") {
		return (
			<span role="img" aria-label="Lost" className={`${square} border border-highlight/55 bg-highlight/15 text-highlight`}>
				<X className="h-6 w-6" />
			</span>
		)
	}
	if (race.result === "never") {
		return (
			<span role="img" aria-label="Never ran" className={`${square} border border-edge bg-gray-900/60`}>
				<span className="h-[3px] w-4 rounded-full bg-gray-500" />
			</span>
		)
	}
	return <span role="img" aria-label="Not run" className={`${square} border-[1.5px] border-dashed border-gray-500`} />
}
