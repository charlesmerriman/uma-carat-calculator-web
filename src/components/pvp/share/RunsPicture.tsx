import { Check, X } from "lucide-react"
import type { RaceEvent } from "../../../types"
import type { PortraitLayers } from "../../../types/portraitLayers"
import type { CatalogueUma } from "../../../types/pvpTeam"
import type { PvpRun } from "../../../types/pvpRun"
import type { TrainedUma } from "../../../types/trainedUma"
import { formatDate } from "../../../utils/dateFormat"
import { splitEventName } from "../../../utils/pvpEvent"
import { STYLE_LABELS, styleColor } from "../../../utils/pvpGuide"
import { formatRate, runShape } from "../../../utils/pvpRuns"
import { lohFigures, runsFigures, type LohFigures, type PictureFinals, type PictureRace, type PictureRound, type PictureTicket, type PictureTickets, type PictureUma, type RunsFigures } from "../../../utils/runsPicture"
import { splitUmaName } from "../../../utils/teamPicture"
import { veteranText } from "../../../utils/veteranGrade"
import { standInWord } from "../../../utils/pvpTeams"
import { Avatar } from "../../account/Avatar"
import { FramedUma } from "../../FramedUma"
import { PictureFooter, PictureHeadline, PictureMark } from "../../share/PictureParts"
import groupA from "../../../assets/cm-group-a.png"
import groupB from "../../../assets/cm-group-b.png"

/**
 * A player's Champions Meeting or League of Heroes results as a picture, made
 * to be posted.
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
 * A League of Heroes has no Finals and is scored, not won, so it leads with
 * the points, the best ticket and the placement, and its thirty tickets are in
 * the page's fives. Drawn whole it is nearly twice as tall as it is wide, so
 * it has a short version: each five's total in place of its tickets.
 *
 * EVERY SIZE IS A FIXED PIXEL SIZE. The page's own Summary and Pip change with
 * the viewport (`sm:`), so mounting them here would give a phone a different
 * picture from a desktop's.
 *
 * Draws only; the figures are utils/runsPicture.ts's, from the page's own
 * counting. Every colour is a theme token but the game's own gold and metals:
 * the crown, and the Finals box (App.css).
 */
export function RunsPicture({ event, runs, umasById, isFavorite, veterans, ownerName, ownerPicture, ownerPictureLayers = null, short = false, now }: {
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
	/** Each five's total in place of its tickets. A League of Heroes only. */
	short?: boolean
	now: Date
}) {
	const { kicker, title } = splitEventName(event)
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
						{kicker && <p className="text-[14.5px] font-bold tracking-[0.12em] text-brand uppercase">{kicker}</p>}
						<PictureHeadline under>
							{ownerName ? `${ownerName}'s ${title} Results` : `My ${title} Results`}
						</PictureHeadline>
						<p className="mt-2 text-[16.5px] text-gray-300">{`${formatDate(event.start_date)} to ${formatDate(event.end_date)}`}</p>
					</div>
				</div>
				<PictureMark />
			</header>

			{runShape(event).points ? (
				<LohResults figures={lohFigures(runs, veterans)} faces={faces} fill={fill} short={short} />
			) : (
				<CmResults figures={runsFigures(runs, veterans)} faces={faces} fill={fill} />
			)}

			<PictureFooter lead="Track your runs at" now={now} />
		</div>
	)
}

/** A Champions Meeting: the win rate and the Finals, the umas, then the rounds. */
function CmResults({ figures: { days, finals }, faces, fill }: { figures: RunsFigures; faces: Faces; fill: string }) {
	return (
		<>
			<div className={TOP_ROW}>
				{days && <LeadBlock label="Win rate" value={formatRate(days.total)} detail={`${days.total.wins} of ${days.total.raced} races`} fill={fill} alone={!finals} className="w-[316px] shrink-0" />}
				{finals && <FinalsBlock finals={finals} faces={faces} fill={fill} alone={!days} />}
			</div>
			{days && (
				<>
					<UmaCards umas={days.umas} unnamed={days.unnamed} faces={faces} />
					{days.rounds.map((round) => (
						<RoundTickets key={round.round} round={round} faces={faces} />
					))}
				</>
			)}
		</>
	)
}

/** A League of Heroes: the points, the best ticket and the placement (each once there is one), the umas, then the tickets. */
function LohResults({ figures: { points, perTicket, best, placement, umas, groups }, faces, fill, short }: { figures: LohFigures; faces: Faces; fill: string; short: boolean }) {
	return (
		<>
			<div className={TOP_ROW}>
				<LeadBlock label="Points" value={points} detail={perTicket} fill={fill} alone={!best && !placement} className="flex-1" />
				{best && <SideBlock label="Best ticket" value={best} detail="points" fill={fill} />}
				{placement && <SideBlock label="Placement" value={placement} fill={fill} />}
			</div>
			<UmaCards umas={umas} faces={faces} />
			<section aria-label="Tickets" className="relative mx-10 mt-7">
				<h3 className={HEADING}>By Tickets</h3>
				{short ? (
					<div className={`mt-3 grid gap-4 ${acrossClass(groups.length)}`}>
						{groups.map(({ label, total }) => (
							<div key={label} className={`${BLOCK} flex items-baseline justify-between gap-3 bg-(--card-fill) px-4 py-4`}>
								<h4 className="text-[16.5px] font-semibold text-gray-200">{label}</h4>
								<p className="font-display text-[26px] leading-none font-bold text-gray-50 tabular-nums">{total}</p>
							</div>
						))}
					</div>
				) : (
					<div className="mt-3 grid grid-cols-2 gap-4">
						{groups.map((group) => (
							<TicketsCard key={group.label} group={group} unit="points" faces={faces} />
						))}
					</div>
				)}
			</section>
		</>
	)
}

/** Three across, but two or four go two across: a fourth card alone on a row leaves a hole. */
function acrossClass(count: number): string {
	return count === 2 || count === 4 ? "grid-cols-2" : "grid-cols-3"
}

/** What drawing a face needs. */
interface Faces {
	umasById: ReadonlyMap<number, CatalogueUma>
	isFavorite: (umaId: number) => boolean
}

/** The blocks across the top: the event's art shows through them. */
const TOP_ROW = "relative mx-10 mt-6 flex gap-4"
const BLOCK = "rounded-2xl border border-edge shadow-(--card-shadow)"
const HEADING = "font-display text-[21px] leading-none font-bold text-gray-50"
const LABEL = "text-[14.5px] font-semibold tracking-wider text-gray-300 uppercase"

/** One uma's portrait. The caller leaves a sixth of its width free above it for the ears (FramedUma). */
function Face({ id, faces, alt = "", className }: { id: number | undefined; faces: Faces; alt?: string; className: string }) {
	const uma = id === undefined ? undefined : faces.umasById.get(id)
	return <FramedUma src={uma?.portrait ?? uma?.image} layers={uma?.portrait_layers} oshi={id !== undefined && faces.isFavorite(id)} word={standInWord(uma)} alt={alt} className={className} />
}

/**
 * A name's text size. "Matikanetannhauser" is one word, so it has nowhere to
 * wrap and ran out of its card: a name with a word that long drops a size.
 */
function nameSize(name: string, size: string, longSize: string): string {
	return name.split(" ").some((word) => word.length > 14) ? longSize : size
}

/**
 * The biggest number on the picture: a CM's win rate, a LoH's points. With
 * nothing beside it, it takes the whole row as a low band, its count at the
 * far edge like an uma's card.
 */
function LeadBlock({ label, value, detail, fill, alone, className }: {
	label: string
	value: string
	detail: string
	fill: string
	alone: boolean
	/** Its width beside the others. */
	className: string
}) {
	// "100%" and a LoH's points drop a size beside the others: on Winning Live's wide face they ran past the block's padding.
	const size = !alone && value.length > 3 ? "text-[72px]" : "text-[84px]"
	return (
		<section aria-label={label} className={`${BLOCK} ${fill} flex flex-col justify-between gap-3 px-6 py-5 ${alone ? "flex-1" : className}`}>
			<p className={LABEL}>{label}</p>
			<div className={alone ? "flex items-baseline justify-between gap-6" : "contents"}>
				<p className={`font-display leading-none font-bold text-gray-50 tabular-nums ${size}`}>{value}</p>
				<p className={`text-gray-200 tabular-nums ${alone ? "text-[24px]" : "text-[17px]"}`}>{detail}</p>
			</div>
		</section>
	)
}

/** A smaller figure beside a LoH's points. A placement can run to "1,000,000th", so a long one drops a size and widens the block. */
function SideBlock({ label, value, detail, fill }: { label: string; value: string; detail?: string; fill: string }) {
	const size = value.length > 8 ? "text-[26px]" : value.length > 5 ? "text-[42px]" : "text-[52px]"
	return (
		<section aria-label={label} className={`${BLOCK} ${fill} flex min-w-[232px] shrink-0 flex-col justify-between gap-3 px-6 py-5`}>
			<p className={LABEL}>{label}</p>
			<p className={`font-display leading-none font-bold whitespace-nowrap text-gray-50 tabular-nums ${size}`}>{value}</p>
			{/* An empty line when there is nothing to say, so every value sits in the middle. */}
			<p className="min-h-[25px] text-[17px] text-gray-200">{detail}</p>
		</section>
	)
}

/**
 * The placement and the three who ran it, a crown over the winner. Their names
 * are in the cards right below, so they're under the faces only when this
 * block is the whole picture. A Group A title gives the box its metal
 * (titleMetal), and the group is the game's own lettering.
 */
function FinalsBlock({ finals, faces, fill, alone }: { finals: PictureFinals; faces: Faces; fill: string; alone: boolean }) {
	// "Won", "Lost" (no placement logged) and "Did not qualify" are wider than "1st" and would push the faces out on Winning Live.
	const word = !/^\d/.test(finals.result)
	const size = alone ? "text-[84px]" : word ? "text-[42px]" : "text-[60px]"
	const lettering = finals.group === "A" ? groupA : finals.group === "B" ? groupB : null
	// The room over the faces: the ears', and the crown's when one of them won.
	const crowned = finals.winner !== null
	const room = alone ? (crowned ? "pt-[72px]" : "pt-7") : crowned ? "pt-11" : "pt-4"
	return (
		<section aria-label="Finals" data-metal={finals.metal ?? undefined} className={`${BLOCK} ${fill} flex min-w-0 flex-1 justify-between gap-6 px-6 py-5`}>
			{/* justify-between, as in the win rate's block: the labels share a line at the top and the last lines one at the bottom. */}
			<div className="flex shrink-0 flex-col justify-between">
				<p className={LABEL}>Finals</p>
				<p className={`font-display leading-none font-bold text-gray-50 ${size}`}>{finals.result}</p>
				{/* An empty line when the group was never set, so the placement stays in the middle. */}
				{lettering ? (
					// The art is 350px across and the picture is drawn at 2x: past 175px it would blur.
					<img src={lettering} alt={`Group ${finals.group}`} className={`-ml-1 h-auto ${alone ? "w-[172px]" : "w-[118px]"}`} />
				) : (
					<div className="min-h-[25px]" />
				)}
			</div>
			{finals.runners.length > 0 && (
				<div className={`flex ${room} ${alone ? "items-start gap-5" : "items-end gap-3.5"}`}>
					{finals.runners.map((runner) => {
						const { name } = splitUmaName(faces.umasById.get(runner.uma)?.name ?? "Unknown uma")
						const won = runner.position === finals.winner
						return (
							<div key={runner.position} className={`flex flex-col items-center ${alone ? "w-[156px]" : "w-[104px]"}`}>
								<div className="relative w-full">
									<Face id={runner.uma} faces={faces} alt={won ? `${name} won the Finals` : name} className="w-full" />
									{won && <WinnerCrown />}
								</div>
								{alone && <p className={`mt-3 text-center leading-tight font-semibold text-gray-100 ${nameSize(name, "text-[17px]", "text-[14.5px]")}`}>{name}</p>}
							</div>
						)
					})}
				</div>
			)}
		</section>
	)
}

/**
 * The winner's crown. Its base sits 14.5% of the tile above the frame: no
 * layered art fills more than 80% of the sixth above it (all 270 checked,
 * 2026-12-23), so it clears every ear and hat. The one gold on every theme, its
 * brown edge what keeps it off a white card and a gold box.
 */
function WinnerCrown() {
	return (
		<svg
			viewBox="1 2 22 19"
			aria-hidden="true"
			className="absolute bottom-[114.5%] left-1/2 w-[46%] -translate-x-1/2"
			style={{ fill: "#f6c52e", stroke: "#94600a", strokeWidth: 1.5, strokeLinejoin: "round" }}
		>
			<path d="M11.562 3.266a.5.5 0 0 1 .876 0L15.39 8.87a1 1 0 0 0 1.516.294L21.183 5.5a.5.5 0 0 1 .798.519l-2.834 10.246a1 1 0 0 1-.956.734H5.81a1 1 0 0 1-.957-.734L2.02 6.02a.5.5 0 0 1 .798-.519l4.276 3.664a1 1 0 0 0 1.516-.294z" />
			<rect x="4.9" y="17.6" width="14.2" height="2.6" rx="0.8" />
		</svg>
	)
}

function UmaCards({ umas, unnamed = null, faces }: {
	umas: PictureUma[]
	/** The wins nobody was named for, a card of their own. */
	unnamed?: Pick<PictureUma, "figure" | "detail"> | null
	faces: Faces
}) {
	const across = acrossClass(umas.length + (unnamed ? 1 : 0))
	return (
		<div className="relative mx-10 mt-7">
			<h3 className={HEADING}>By Uma</h3>
			<div className={`mt-3 grid gap-4 ${across}`}>
				{umas.map((uma) => (
					<UmaCard key={uma.key} uma={uma} faces={faces} wide={across === "grid-cols-2"} />
				))}
				{unnamed && (
					<section aria-label="Not sure who" className={`${BLOCK} flex flex-col justify-between bg-(--card-fill) px-4 pt-5 pb-4`}>
						<div className="flex min-h-[86px] items-start gap-3">
							<span className="flex size-[76px] shrink-0 items-center justify-center rounded-[9px] border-2 border-dashed border-gray-500 text-gray-300">
								<Check className="h-8 w-8" />
							</span>
							<p className="text-[17px] leading-[1.15] font-bold text-gray-50">Not sure who</p>
						</div>
						<CardFigure figure={unnamed.figure} detail={unnamed.detail} />
					</section>
				)}
			</div>
		</div>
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
					<p className={`leading-[1.15] font-bold text-gray-50 ${wide ? "text-[17px]" : nameSize(name, "text-[17px]", "text-[14.5px]")}`}>{name}</p>
					{outfit && <p className="mt-0.5 text-[14.5px] leading-tight text-gray-300">{outfit}</p>}
					{uma.style && (
						<p className="mt-1.5 flex items-center gap-1.5 text-[14.5px] text-gray-200">
							<span className="size-2 shrink-0 rounded-full" style={{ background: styleColor(uma.style) }} />
							{STYLE_LABELS[uma.style]}
						</p>
					)}
				</div>
			</div>
			<CardFigure figure={uma.figure} detail={uma.detail} />
			{uma.places && <p className="mt-2 text-[14.5px] text-gray-300 tabular-nums">{uma.places}</p>}
			{uma.veteran && <p className="mt-2 text-[14.5px] font-semibold text-brand">{veteranText(uma.veteran)}</p>}
			{uma.noVeteran && <p className="mt-2 text-[14.5px] text-gray-300">No veteran picked</p>}
		</section>
	)
}

/** A By Uma card's number and what is beside it. */
function CardFigure({ figure, detail }: Pick<PictureUma, "figure" | "detail">) {
	return (
		<div className="mt-2 flex items-baseline justify-between gap-2">
			<p className="font-display text-[34px] leading-none font-bold text-gray-50 tabular-nums">{figure}</p>
			<p className="text-[16.5px] text-gray-200 tabular-nums">{detail}</p>
		</div>
	)
}

/** A round: its best ticket (the one the game counts) and its two days side by side. */
function RoundTickets({ round, faces }: { round: PictureRound; faces: Faces }) {
	return (
		<section aria-label={`Round ${round.round}`} className="relative mx-10 mt-7">
			<div className="flex items-baseline justify-between gap-4">
				<h3 className={HEADING}>{`Round ${round.round}`}</h3>
				{round.best && (
					<p className="text-[16.5px] text-gray-200">
						Best ticket <span className="font-bold text-gray-50 tabular-nums">{round.best}</span>
					</p>
				)}
			</div>
			<div className="mt-3 grid grid-cols-2 gap-4">
				{round.days.map((day) => (
					<TicketsCard key={day.label} group={day} faces={faces} />
				))}
			</div>
		</section>
	)
}

/** One box of tickets: a day of a CM, or five of a LoH's. */
function TicketsCard({ group: { label, total, tickets }, unit = "", faces }: {
	group: PictureTickets
	/** What the total counts, when it is a bare number. */
	unit?: string
	faces: Faces
}) {
	const counted = total !== "–" && unit !== ""
	return (
		<section aria-label={label} className={`${BLOCK} bg-(--card-fill) px-4 pt-3.5 pb-4`}>
			<div className="flex items-baseline justify-between gap-3">
				<h4 className="text-[17px] font-bold text-gray-50">{label}</h4>
				<p className="text-[16.5px] text-gray-200 tabular-nums">{counted ? `${total} ${unit}` : total}</p>
			</div>
			{/* gap-3.5: the ears of one row's faces rise 8px, and must not touch the row above. */}
			<div className="mt-4 flex flex-col gap-3.5">
				{tickets.map((ticket) => (
					<TicketLine key={ticket.ticket} ticket={ticket} faces={faces} />
				))}
			</div>
		</section>
	)
}

function TicketLine({ ticket, faces }: { ticket: PictureTicket; faces: Faces }) {
	return (
		<div role="group" aria-label={`Ticket ${ticket.ticket}`} className="flex h-12 items-center">
			<p className="w-[74px] shrink-0 text-[14.5px] font-semibold whitespace-nowrap text-gray-200">{`Ticket ${ticket.ticket}`}</p>
			{ticket.skipped ? (
				<p className="text-[16.5px] text-gray-300">Skipped</p>
			) : (
				<>
					{/* gap-1.5: a LoH's three digits need the room on Winning Live's wide face. */}
					<div className="flex gap-1.5">
						{ticket.races.map((race, index) => (
							<RaceSquare key={index} race={race} faces={faces} />
						))}
					</div>
					{/* "1,000", a perfect LoH ticket, drops a size to fit beside its five squares. */}
					<p className={`font-display ml-auto ${ticket.score.length > 4 ? "text-[16px]" : "text-[22px]"} leading-none font-bold text-gray-50 tabular-nums`}>{ticket.score}</p>
				</>
			)}
		</div>
	)
}

/**
 * The winner's face, a check for a win nobody was named for, a cross for a loss, a dash for a race a stopped ticket
 * never ran, or an empty square. A LoH race none of yours won still scored, so
 * its square holds the points: a cross would sit beside a total it added to.
 */
function RaceSquare({ race, faces }: { race: PictureRace; faces: Faces }) {
	if (race.result === "won") return <Face id={race.runner?.uma} faces={faces} alt="Won" className="w-12" />
	const square = "flex size-12 items-center justify-center rounded-[5px]"
	if (race.result === "scored") {
		return (
			<span role="img" aria-label={`${race.points} points`} className={`${square} border border-edge bg-gray-900/60 text-[17px] font-bold text-gray-100 tabular-nums`}>
				{race.points}
			</span>
		)
	}
	if (race.result === "unnamed") {
		return (
			<span role="img" aria-label="Won, not sure who" className={`${square} border-2 border-brand text-brand`}>
				<Check className="h-6 w-6" />
			</span>
		)
	}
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
