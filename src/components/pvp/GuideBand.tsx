/**
 * The top of a guide, above the styles (release 3 of guide-visuals-plan.md):
 * what the guide says before a reader picks a style.
 *
 * Left, the style ranking as one line (parseStyleRanking: "Pace>>End>Late>Front"),
 * each step a button to that style's tab with its top umas, then the short
 * description and the meta analysis. Right, one panel: the recommended stats
 * (every row and footnote the guide has; one plain row as five tiles), the
 * scenario, the team comps as three places in each style's colour. The look is
 * the PvP restyle's (notes/pvp-restyle-options/, 2026-12-15), in pvp.css.
 *
 * Style colours are Hakuraku's (the --color-style-* tokens): on a name only
 * through .style-ink, which leaves text alone on the light themes; always
 * beside the word.
 */

import { Fragment, useEffect, useRef, useState, type CSSProperties } from "react"
import { MarkdownContent } from "../info/MarkdownContent"
import { FramedUma } from "../FramedUma"
import { useOshiIds } from "../../hooks/useOshiIds"
import { InlineNote, SkillMention, UmaMention } from "./PvpTiles"
import { CHAPTER, PARAGRAPH, SECTION, SUBHEADING } from "./guideStyles"
import { useUmaMentions } from "./skillMentionsContext"
import { umaStepName } from "../../utils/remarkHighlight"
import { STYLE_LABELS, compPlaceColor, compPlaceLetter, parseStyleRanking, parseTeamComp, styleColor, umasByStars, type RankingStep } from "../../utils/pvpGuide"
import type { PvpGuide, PvpStatConfig, PvpStyle, PvpStyleTab } from "../../types/pvpGuide"
import { hoverCardProps } from "../../utils/hoverCards"

// Module scope, so MarkdownContent's memoised components keep one identity.
const renderSkill = (name: string, { scenarioLink }: { scenarioLink: boolean }) => (
	<SkillMention name={name} scenarioLink={scenarioLink} />
)
const renderUma = (name: string) => <UmaMention name={name} />

type RankedStyle = Exclude<PvpStyle, "everyone">

/** A style's colour as the CSS variable .style-ink and the fills read. */
function styleVar(style: RankedStyle): CSSProperties {
	return { "--style-color": styleColor(style) } as CSSProperties
}

/**
 * The four marks, drawn and not typed: one stroke for all of them, the same
 * in every theme's display face (Winning Live's runs a quarter wider). In a
 * 16-unit box: ">" then, "≫" a clear gap, "=" and "≥" about level. Typed,
 * the old "›" came out half the size of the other three and read as a speck
 * beside them (the team, 2026-12-15).
 */
const MARK_PATHS: Record<NonNullable<RankingStep["gap"]>, string> = {
	">": "M6 3.5 10.5 8 6 12.5",
	">>": "M3.5 3.5 8 8l-4.5 4.5M8.5 3.5 13 8l-4.5 4.5",
	"=": "M4 5.75h8M4 10.25h8",
	">=": "M4.5 2.5 11.5 6 4.5 9.5M4.5 13.25h7",
}

/**
 * The mark before a step: "≫" over "gap" in the brand gold for a clear gap,
 * "=" / "≥" for two steps about level, ">" for an ordinary step. Where it
 * sits is the stylesheet's (pvp.css, "The style ranking"): a clear gap's in
 * the space between two boxes; the others on the hairline between two steps,
 * ">" as a disc and a level's as a tag with its word (five steps on a narrow
 * line: a disc too; on the phone's list an ordinary step draws none). Words
 * for a screen reader either way.
 */
function RankMark({ gap }: { gap: NonNullable<RankingStep["gap"]> }) {
	const big = gap === ">>"
	const level = gap === "=" || gap === ">="
	const words = big ? "A clear gap, then" : level ? "Level with it" : "Then"
	return (
		<span
			className="pvp-rank__mark"
			data-kind={big ? "gap" : level ? "level" : "step"}
			// Five steps on a narrow line draw a level's as a disc with no word, so a mouse gets it here.
			title={level ? "About level" : undefined}
		>
			<svg aria-hidden="true" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
				<path d={MARK_PATHS[gap]} />
			</svg>
			{(big || level) && <small aria-hidden="true">{big ? "gap" : "level"}</small>}
			<span className="sr-only">{words}</span>
		</span>
	)
}

/**
 * The style ranking as one line (the PvP restyle, the team's comments of
 * 2026-12-15: the podium was clear but read as "vibecoded"; this says the
 * same with position). The rank is a numeral in ink, the style's colour only
 * where the site already puts it (its dot, or the name on a dark theme).
 * Steps that sit close share a box, a hairline between them with their mark
 * on it; a clear gap (">>") opens a new one. From 40rem of room every step is
 * one width on one line and the umas take their size from it (pvp.css);
 * narrower, the same boxes stack as a list.
 *
 * A step for a style is a button to its tab; a word that names no style
 * (CM 20's "Blaze", CM 19's "C. Oguri") is a plain step, and ((Uma name))
 * draws her picture where a style's umas go.
 */
function RankingLine({ guide, steps, active, onStyleChange, label = "Style Ranking" }: {
	guide: PvpGuide
	/** The list's accessible name; the editor's preview names its own. */
	label?: string
	steps: RankingStep[]
	active: PvpStyleTab | null
	onStyleChange: (style: PvpStyleTab) => void
}) {
	const oshiIds = useOshiIds()
	const umaMentions = useUmaMentions()
	const faces = (style: RankedStyle) =>
		umasByStars(guide.uma_recommendations.filter((row) => row.style === style))
			.flatMap((group) => group.rows)
			.slice(0, 3)
	const gaps = steps.filter((step, index) => index > 0 && step.gap === ">>").length
	return (
		<div
			className="pvp-rank"
			data-many={steps.length > 4 ? "" : undefined}
			style={{ "--steps": steps.length, "--gaps": gaps } as CSSProperties}
		>
			<ol aria-label={label} className="pvp-rank__line">
				{steps.map((step, index) => {
					const style = step.style
					const shown = style ? faces(style) : []
					// A step written ((Uma name)) names an uma (the team's ask, review
					// item 6): her picture where a style's faces go, her name as
					// the step's. Unmatched, the words stay as written.
					const umaName = style ? null : umaStepName(step.label)
					const named = umaName ? (umaMentions[umaName.toLowerCase()] ?? null) : null
					// Where a box starts and ends: the first step, and every clear gap, opens one.
					const opensBox = index === 0 || step.gap === ">>"
					const closesBox = index === steps.length - 1 || steps[index + 1].gap === ">>"
					const body = (
						<>
							<span className="pvp-rank__no">{index + 1}</span>
							<span className="pvp-rank__name">
								{/* The colour on a dot only where the name can't carry it (the light themes, .style-dot). */}
								{style && <span aria-hidden="true" className="style-dot h-2.5 w-2.5 shrink-0 rounded-full" style={{ background: styleColor(style) }} />}
								<span className={`pvp-rank__label ${style ? "style-ink" : "text-gray-100"}`}>
									{named ? named.name : (umaName ?? step.label)}
								</span>
							</span>
							{named && (
								<span className="pvp-rank__faces">
									<span className="inline-block" {...hoverCardProps("uma", named.id, { tap: true })}>
										<FramedUma
											src={named.portrait} layers={named.portrait_layers} small={named.portrait_layers_small} sizes={64}
											alt=""
											title={named.name}
											oshi={oshiIds.has(named.id)}
											className="pvp-rank__face"
										/>
									</span>
								</span>
							)}
							{shown.length > 0 && (
								<span className="pvp-rank__faces">
									{shown.map((row) => (
										// The span carries her card (early access): a box the popup
										// can measure. It opens on a click only where the step is
										// plain; inside a style's button the click switches the tab.
										<span key={row.uma.id} className="inline-block" {...hoverCardProps("uma", row.uma.id)}>
											<FramedUma
												src={row.uma.portrait ?? row.uma.image} layers={row.uma.portrait_layers} small={row.uma.portrait_layers_small} sizes={64}
												alt=""
												title={row.uma.name}
												oshi={oshiIds.has(row.uma.id)}
												className="pvp-rank__face"
											/>
										</span>
									))}
								</span>
							)}
						</>
					)
					return (
						<li
							key={index}
							className="pvp-rank__cell"
							data-start={opensBox ? "" : undefined}
							data-end={closesBox ? "" : undefined}
							data-gap={index > 0 && step.gap === ">>" ? "" : undefined}
						>
							{index > 0 && <RankMark gap={step.gap ?? ">"} />}
							{style ? (
								<button
									type="button"
									aria-label={`${step.label}, rank ${index + 1}`}
									aria-pressed={active === style}
									onClick={() => onStyleChange(style)}
									style={styleVar(style)}
									className="pvp-rank__step"
								>
									{body}
								</button>
							) : (
								<div className="pvp-rank__step">{body}</div>
							)}
						</li>
					)
				})}
			</ol>
		</div>
	)
}

/** The phone's clamp, as the max-h class writes it: 5.25rem. */
const CLAMP_REM = 5.25

/**
 * The height, in px from the box's top, where the last line of text that fits
 * whole inside the clamp ends. The clamp itself is a rem height, and the box
 * mixes paragraphs, a heading and margins, so a fixed height lands mid-line
 * as often as not; reading the lines' own boxes finds the cut that doesn't.
 * Null when the browser gives no line boxes (jsdom) or nothing fits.
 */
function lastWholeLine(box: HTMLElement): number | null {
	if (typeof document.createRange !== "function") return null
	const range = document.createRange()
	range.selectNodeContents(box)
	if (typeof range.getClientRects !== "function") return null
	const top = box.getBoundingClientRect().top
	const limit = CLAMP_REM * parseFloat(getComputedStyle(document.documentElement).fontSize || "16")
	let best: number | null = null
	for (const rect of Array.from(range.getClientRects())) {
		const bottom = rect.bottom - top
		if (rect.height > 0 && bottom <= limit + 0.5 && (best === null || bottom > best)) best = bottom
	}
	return best === null ? null : Math.ceil(best)
}

/**
 * The short description and the meta analysis. On a phone they start at about
 * three lines with "Read more", when they run longer than that (measured once
 * the text is on screen); from sm, in full.
 */
function GuideText({ guide }: { guide: PvpGuide }) {
	const boxRef = useRef<HTMLDivElement>(null)
	const [long, setLong] = useState(false)
	const [open, setOpen] = useState(false)
	// Where the phone's cut falls: the bottom of the last line that fits whole
	// in the clamp, so the text stops on a full line with no fade over it
	// (owner, 2026-11-17: never fade text to cut it). Null until measured,
	// and in a browser without Range rects, when the plain clamp applies.
	const [cut, setCut] = useState<number | null>(null)
	// Measured again whenever the box changes size: a window opened wide (no
	// clamp, nothing to measure) and then narrowed must still get its "Read more".
	useEffect(() => {
		const box = boxRef.current
		if (!box) return
		const measure = () => {
			setLong(box.scrollHeight > box.clientHeight + 1)
			setCut(lastWholeLine(box))
		}
		measure()
		// No ResizeObserver in jsdom; every browser the site supports has one.
		if (typeof ResizeObserver === "undefined") return
		const observer = new ResizeObserver(measure)
		observer.observe(box)
		return () => observer.disconnect()
	}, [guide.short_description, guide.meta_analysis])
	if (!guide.short_description && !guide.meta_analysis) return null
	return (
		<>
			{/* Cut at the last whole line on a phone (`--guide-text-cut`), so the clamp never ends on half a line. */}
			<div
				ref={boxRef}
				className={`text-sm ${open ? "" : "max-h-(--guide-text-cut,5.25rem) overflow-hidden sm:max-h-none"}`}
				style={cut === null ? undefined : ({ "--guide-text-cut": `${cut}px` } as CSSProperties)}
			>
				{guide.short_description && (
					<MarkdownContent markdown={guide.short_description} paragraphClassName={PARAGRAPH} renderSkill={renderSkill} renderUma={renderUma} />
				)}
				{guide.meta_analysis && (
					<div className={guide.short_description ? "mt-3" : "mt-2"}>
						<h4 className={SUBHEADING}>Meta Analysis</h4>
						<MarkdownContent markdown={guide.meta_analysis} paragraphClassName={PARAGRAPH} renderSkill={renderSkill} renderUma={renderUma} />
					</div>
				)}
			</div>
			{long && !open && (
				<button type="button" onClick={() => setOpen(true)} className="mt-1 text-xs font-semibold text-brand sm:hidden">
					Read more
				</button>
			)}
		</>
	)
}

// The five stats in game order, headed by the game's own stat icons
// (public/0N_CM*.png, 84px squares), each with its colour for the tint down
// its column (the --pvp-* tokens in pvp.css, sampled from the icons).
const STAT_COLUMNS: Array<{ key: keyof PvpStatConfig; label: string; icon: string }> = [
	{ key: "speed", label: "Speed", icon: "/00_CMSPEED1.png" },
	{ key: "stamina", label: "Stamina", icon: "/01_CMStamina1.png" },
	{ key: "power", label: "Power", icon: "/02_CMPOWER1.png" },
	{ key: "guts", label: "Guts", icon: "/03_CMGUTS1.png" },
	{ key: "wit", label: "Wit", icon: "/04_CMWits1.png" },
]

/** A stat's colour, as the tint its column reads (`--stat`). */
function statVar(key: keyof PvpStatConfig): CSSProperties {
	return { "--stat": `var(--pvp-${key})` } as CSSProperties
}

/**
 * "1100+" -> 1100, marks "+"; "901*+1 Gold" -> 901, marks "*", extra
 * "+1 Gold". Marks (+ and *) sit beside the number as a superscript; anything
 * longer drops to a second line. Every number therefore lands on the same
 * line across a row, whatever the cells carry besides it.
 */
function splitStat(value: string): { number: string; marks: string; extra: string } {
	// A "+" right before a digit starts the extra ("901*+1 Gold"), not a mark.
	const match = /^(\d[\d,]*)((?:[+*](?!\d))*)(.*)$/.exec(value.trim())
	return match ? { number: match[1], marks: match[2], extra: match[3].trim() } : { number: "", marks: "", extra: value.trim() }
}

function StatValue({ value, label }: { value: string; label: string }) {
	// An en dash for a stat the guide says nothing about.
	if (!value) return <span className="pvp-stats__none">–</span>
	const { number, marks, extra } = splitStat(value)
	return (
		<span title={`${label}: ${value}`}>
			{number && (
				<span className="pvp-stats__fig tabular-nums">
					{number}
					{marks && <sup>{marks}</sup>}
				</span>
			)}
			{extra && (number ? <span className="pvp-stats__extra">{extra}</span> : <span className="text-sm text-gray-100">{extra}</span>)}
		</span>
	)
}

/** A stat's icon as the game draws it, its name under it. */
function StatHead({ column }: { column: (typeof STAT_COLUMNS)[number] }) {
	return (
		<>
			<img src={column.icon} alt="" width={28} height={28} />
			<span className="pvp-stats__statname">{column.label}</span>
		</>
	)
}

/** One plain row (the whole team, no variant, no footnote): five tiles. */
function StatTiles({ row }: { row: PvpStatConfig }) {
	return (
		<div className="pvp-stats__tiles">
			{STAT_COLUMNS.map((column) => (
				<div key={column.key} className="pvp-stats__tile" style={statVar(column.key)}>
					<StatHead column={column} />
					<StatValue value={row[column.key] as string} label={column.label} />
				</div>
			))}
		</div>
	)
}

/**
 * A statline's name, and whom it is for. A guide names its lines after a
 * build or an uma ("Guts Build", "C. Oguri"), so a named line leads with
 * that and says its style ("Everyone") small under it; an unnamed line is
 * its style (the team, 2026-12-15).
 */
function StatLineName({ row }: { row: PvpStatConfig }) {
	return row.label ? (
		<>
			<span className="pvp-stats__linename">{row.label}</span>{" "}
			<span className="pvp-stats__scope">{STYLE_LABELS[row.style]}</span>
		</>
	) : (
		<span className="pvp-stats__linename">{STYLE_LABELS[row.style]}</span>
	)
}

/**
 * Every row the guide gives (per style, or a labelled variant such as "+ 1
 * GOLD" or "Monster": the team, 2026-10-23, "as long as I can add more than 1 stat
 * requirement"), as five tinted columns. Each line's name is drawn twice and
 * the stylesheet shows one: a column of its own beside the figures from 30rem
 * of room, and under that a line of its own over them, so a phone gives the
 * five figures the whole width (pvp.css, "Recommended stats").
 */
function StatTable({ rows }: { rows: PvpStatConfig[] }) {
	return (
		<table className="pvp-stats__table">
			<thead>
				<tr>
					<th className="pvp-stats__corner">
						<span className="sr-only">Statline</span>
					</th>
					{STAT_COLUMNS.map((column) => (
						<th key={column.key} className="pvp-stats__head" style={statVar(column.key)} title={column.label}>
							<StatHead column={column} />
						</th>
					))}
				</tr>
			</thead>
			<tbody>
			{rows.map((row, index) => (
				<Fragment key={index}>
					<tr className="pvp-stats__namerow">
						<th colSpan={5} scope="colgroup">
							<StatLineName row={row} />
						</th>
					</tr>
					<tr>
						{/* Top-aligned cells: the figures share one line even when a
						    cell or the name wraps below it. */}
						<th scope="row" className="pvp-stats__rowhead">
							<StatLineName row={row} />
						</th>
						{STAT_COLUMNS.map((column) => (
							<td key={column.key} className="pvp-stats__cell" style={statVar(column.key)}>
								<StatValue value={row[column.key] as string} label={column.label} />
							</td>
						))}
					</tr>
				</Fragment>
			))}
			</tbody>
		</table>
	)
}

function Stats({ rows }: { rows: PvpStatConfig[] }) {
	// One line each under the stats, in order of first appearance.
	const footnotes = [...new Set(rows.map((row) => row.footnote).filter(Boolean))]
	const plain = rows.length === 1 && rows[0].style === "everyone" && !rows[0].label && !rows[0].footnote
	return (
		<div aria-labelledby="pvp-stats" role="group" className="pvp-stats">
			<h3 id="pvp-stats" className={CHAPTER}>Recommended Stats</h3>
			{plain ? <StatTiles row={rows[0]} /> : <StatTable rows={rows} />}
			{footnotes.length > 0 && (
				<ul className="mt-2 space-y-0.5 border-t border-gray-700/70 pt-2 text-xs text-gray-400">
					{footnotes.map((footnote) => (
						<li key={footnote}>
							<InlineNote text={footnote} />
						</li>
					))}
				</ul>
			)}
		</div>
	)
}

/** A comp's places, each in its style's colour (a debuffer in its red); a place two share is split corner to corner. */
function CompPlaces({ text }: { text: string }) {
	const places = parseTeamComp(text)
	if (!places) return null
	return (
		<span aria-hidden="true" className="flex shrink-0 gap-0.5">
			{places.map((styles, index) => (
				<span
					key={index}
					className="grid h-5 w-5 place-items-center rounded text-[9px] font-bold text-black/75"
					style={{
						background:
							styles.length > 1
								? `linear-gradient(135deg, ${compPlaceColor(styles[0])} 50%, ${compPlaceColor(styles[1])} 50%)`
								: compPlaceColor(styles[0]),
					}}
				>
					{styles.map(compPlaceLetter).join("")}
				</span>
			))}
		</span>
	)
}

/**
 * The guide's team comps: a recommended team shape and why, each with its
 * places as chips. They sit under the Meta analysis in the ranking's box
 * (review item 5, 2026-11-24): both say what shape of team wins, and the
 * ranking's box no longer stands half empty beside the taller stats box.
 * Without a ranking or any text they stay in the stats box.
 */
function TeamComps({ guide, className = "" }: { guide: PvpGuide; className?: string }) {
	return (
		<div role="group" aria-labelledby="pvp-team-comps" className={className}>
			<h3 id="pvp-team-comps" className={CHAPTER}>Team Comps</h3>
			<ul className="mt-2 space-y-1.5 text-sm text-gray-300">
				{guide.team_comps.map((comp, index) => (
					<li key={index} className="flex items-center gap-2.5">
						<CompPlaces text={comp.text} />
						<span className="min-w-0">
							<span className="font-medium text-gray-100">{comp.text}</span>
							{comp.note && (
								<>
									<span className="text-gray-500"> · </span>
									<InlineNote text={comp.note} />
								</>
							)}
						</span>
					</li>
				))}
			</ul>
		</div>
	)
}

/**
 * The ranking strip alone, for the guide editor (review item 17, 2026-11-24):
 * drawn under the Style ranking field from the document as typed, so `>>`,
 * `>=` and `((Uma name))` show what they become without leaving the editor.
 * The same line the guide draws; its style steps don't switch tabs here.
 */
export function RankingPreview({ guide }: { guide: PvpGuide }) {
	const steps = parseStyleRanking(guide.style_ranking)
	if (steps.length === 0) return null
	return (
		<div aria-label="How the ranking will look" role="group">
			<RankingLine guide={guide} steps={steps} active={null} onStyleChange={() => {}} label="Ranking preview" />
		</div>
	)
}

export function GuideBand({ guide, active, onStyleChange }: {
	guide: PvpGuide
	/** The style tab on screen, for the ladder's pressed step. */
	active: PvpStyleTab | null
	onStyleChange: (style: PvpStyleTab) => void
}) {
	const steps = parseStyleRanking(guide.style_ranking)
	const hasText = steps.length > 0 || Boolean(guide.short_description || guide.meta_analysis)
	const hasComps = guide.team_comps.length > 0
	const hasSide = guide.stat_configs.length > 0
	if (!hasText && !hasComps && !hasSide) return null
	return (
		// One panel (owner, 2026-12-15): the ranking across the top, the Meta
		// analysis under it, then Team comps on the left and the stats on the
		// right; the scenario sits by the event's name (EventHeader). The pair
		// stacks, comps first, when the panel is too narrow for both (pvp.css,
		// "The band"). Headed "Style ranking" when the guide ranks
		// its styles, and not at all when it doesn't: the Meta analysis has a
		// heading of its own ("About this guide" should not be a header).
		<section
			className={`${SECTION} pvp-band`}
			aria-labelledby={steps.length > 0 ? "pvp-ranking" : undefined}
			aria-label={steps.length > 0 ? undefined : "About this guide"}
		>
			{steps.length > 0 && (
				<>
					<h3 id="pvp-ranking" className={CHAPTER}>Style Ranking</h3>
					<RankingLine guide={guide} steps={steps} active={active} onStyleChange={onStyleChange} />
				</>
			)}
			{(guide.short_description || guide.meta_analysis) && (
				<div className={steps.length > 0 ? "mt-3" : ""}>
					<GuideText guide={guide} />
				</div>
			)}
			{(hasComps || hasSide) && (
				<div className="pvp-band__pair" data-both={hasComps && hasSide ? "" : undefined}>
					{hasComps && <TeamComps guide={guide} />}
					{hasSide && (
						<div className="pvp-band__side">
							<Stats rows={guide.stat_configs} />
						</div>
					)}
				</div>
			)}
		</section>
	)
}
