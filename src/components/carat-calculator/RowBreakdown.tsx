/**
 * "Where this comes from" on a planner row (notes/data-lab-plan.md, PR 11):
 * a read-only card that opens from the row's figures and lays the figure out
 * as three sums, what the account holds now, the income by the banner's end
 * and what the banners before it spend. Everything in it is rowBreakdown.ts's
 * answer; this file only draws.
 *
 * It is for players: no record ids, no edit targets, the site's own colours
 * (the same grey and brand classes the row uses, so it follows every theme),
 * dates through `formatDate`. The one admin thing in it is the "Open the
 * trace" link, drawn only when the caller passes `onOpenTrace`.
 *
 * TWO SHAPES, picked once when it opens: a card beside the figure on a wide
 * screen, a sheet from the bottom on a narrow one. Neither puts a scrim over
 * the page (the row stays readable beside it), so it closes on Escape, on its
 * own button, and on a press anywhere outside it.
 *
 * Inside the `/app` loading gate, so reading `window` in an effect is safe,
 * and nothing here is prerendered (frontend-ui.md).
 */

import { useEffect, useId, useLayoutEffect, useMemo, useRef, useState } from "react"
import { ChevronDown, X } from "lucide-react"
import type { BannerResources } from "../../hooks/bannerResources"
import { useCalculatorData } from "../../services/CalculatorContext"
import { shownCarats } from "../../utils/bannerRowFigures"
import { formatDate } from "../../utils/dateFormat"
import { eventKindNames } from "../../utils/incomeLabels"
import { balanceDate } from "../../utils/projectionAnchor"
import { BALANCES, rowBreakdown, type BreakdownBalance, type BreakdownEntry, type BreakdownLine, type BreakdownSide, type BreakdownType } from "./rowBreakdown"

/** Narrower than this, the breakdown is a sheet from the bottom (Tailwind's `sm`). */
export const BREAKDOWN_SHEET_BELOW = 640
const CARD_WIDTH = 432
const GAP = 12
const EDGE = 8

export interface RowBreakdownProps {
	/** The row's position in the plan (`userPlannedBannerData`). */
	index: number
	/** The hook's rows, positional against the plan. */
	rows: readonly BannerResources[]
	/** The instant those rows were worked out from. */
	now?: Date
	/** The figures' box on screen when it opened: the card sits beside it. */
	anchor: { top: number; left: number; right: number; bottom: number }
	sheet: boolean
	onClose: () => void
	/** Admin view only: hand the row to the admin's own trace. */
	onOpenTrace?: () => void
}

const whole = (value: number) => Math.round(value).toLocaleString("en-US")
/** An amount with its sign always written: "+13,570", "-13,800". Zero has none. */
const signed = (value: number) => (Math.round(value) > 0 ? `+${whole(value)}` : whole(value))

/** A line's name and sum, with a count and an arrow when it opens. */
const Head = ({ name, count, amount, open }: { name: string; count: number; amount: number; open: boolean }) => (
	<>
		<span className="flex min-w-0 items-center gap-1.5 font-semibold text-gray-100">
			<span className="truncate">{name}</span>
			{count > 0 && (
				<span className="inline-flex h-[1.15rem] min-w-5 items-center justify-center rounded-full border border-gray-600 bg-gray-700 px-1 text-[0.7rem] font-bold text-gray-400">
					{count}
				</span>
			)}
			{count > 0 && <ChevronDown aria-hidden="true" className={`h-3.5 w-3.5 shrink-0 text-gray-400 transition-transform ${open ? "rotate-180" : ""}`} />}
		</span>
		<span className="font-semibold tabular-nums text-gray-100">{whole(amount)}</span>
	</>
)

const Entry = ({ entry }: { entry: BreakdownEntry }) => (
	<li className="grid grid-cols-[4.6rem_minmax(0,1fr)_auto] items-baseline gap-2.5">
		<span className="tabular-nums text-gray-400">{formatDate(entry.at.toISOString())}</span>
		<span className="truncate text-gray-100">{entry.name}</span>
		<span className="font-semibold tabular-nums text-gray-100">{whole(entry.amount)}</span>
	</li>
)

/** One kind of event, which opens to its events. */
const TypeLine = ({ type }: { type: BreakdownType }) => {
	const [open, setOpen] = useState(false)
	const entriesId = useId()
	return (
		<li className="flex flex-col">
			<button type="button" aria-expanded={open} aria-controls={entriesId} onClick={() => setOpen((was) => !was)} className="flex items-baseline justify-between gap-4 py-0.5 text-left">
				<Head name={type.name} count={type.entries.length} amount={type.amount} open={open} />
			</button>
			{open && (
				<ul id={entriesId} className="mt-0.5 mb-1.5 flex flex-col gap-0.5">
					{type.entries.map((entry, position) => <Entry key={`${entry.name}-${position}`} entry={entry} />)}
				</ul>
			)}
		</li>
	)
}

/** One income line. A dated line opens to its entries, and event rewards to their types first. */
const Line = ({ line }: { line: BreakdownLine }) => {
	const [open, setOpen] = useState(false)
	const entriesId = useId()
	const head = <Head name={line.name} count={line.entries.length} amount={line.amount} open={open} />
	return (
		<li className="flex flex-col py-1.5 pl-3">
			{line.entries.length > 0 ? (
				<button type="button" aria-expanded={open} aria-controls={entriesId} onClick={() => setOpen((was) => !was)} className="flex items-baseline justify-between gap-4 text-left">
					{head}
				</button>
			) : (
				<div className="flex items-baseline justify-between gap-4">{head}</div>
			)}
			{line.working && <span className="text-xs text-gray-400">{line.working}</span>}
			{open && (
				<ul id={entriesId} className="mt-1.5 flex flex-col gap-0.5 rounded-lg bg-gray-700 px-2.5 py-2 text-xs">
					{line.types.length > 0
						? line.types.map((type) => <TypeLine key={type.key} type={type} />)
						: line.entries.map((entry, position) => <Entry key={`${entry.name}-${position}`} entry={entry} />)}
				</ul>
			)}
		</li>
	)
}

const Sum = ({ label, value, negative = false }: { label: string; value: string; negative?: boolean }) => (
	<div className="flex items-baseline justify-between gap-4 pt-2 pb-1 font-bold text-gray-100">
		<span>{label}</span>
		<span className={`text-base tabular-nums ${negative ? "text-(--color-pull-over)" : ""}`}>{value}</span>
	</div>
)

const Side = ({ side, end, held }: { side: BreakdownSide; end: string; held: string }) => {
	if (!side.agrees) {
		// The three sums and the row disagree (rowBreakdown.ts says when that can happen): show no parts.
		return (
			<div className="px-4 pt-1 pb-3">
				<Sum label={held} value={whole(side.held)} />
				<p className="pt-1 text-xs text-gray-400">These parts don't add up to the figure, so they aren't listed.</p>
			</div>
		)
	}
	return (
		<div className="flex flex-col px-4 pt-1 pb-1">
			<Sum label={held} value={whole(side.held)} />
			<Sum label={`Income by ${end}`} value={signed(side.income)} />
			{side.lines.length > 0 && (
				<ul className="mb-1 flex flex-col border-l-2 border-gray-600">
					{side.lines.map((line) => <Line key={line.key} line={line} />)}
				</ul>
			)}
			<Sum label="Spent on earlier banners" value={side.spentTotal ? `-${whole(side.spentTotal)}` : "0"} negative={side.spentTotal > 0} />
			{side.spent.length > 0 && (
				<ul className="mb-1 flex flex-col border-l-2 border-gray-600">
					{side.spent.map((item) => (
						<li key={item.index} className="flex items-baseline justify-between gap-4 py-1.5 pl-3">
							<span className="truncate font-semibold text-gray-100">{item.name}</span>
							<span className="font-semibold tabular-nums text-(--color-pull-over)">-{whole(item.amount)}</span>
						</li>
					))}
				</ul>
			)}
		</div>
	)
}

export const RowBreakdown = ({ index, rows, now, anchor, sheet, onClose, onOpenTrace }: RowBreakdownProps) => {
	const {
		userStatsData, clubRankData, teamTrialsRankData, championsMeetingRankData, leagueOfHeroesRankData,
		anniversaryEventData, userPlannedPurchaseData, incomeLedger, careerPeriods, calculationConstants, userPlannedBannerData,
		storyEventData, optionalStoryEventData,
	} = useCalculatorData()
	const eventKinds = useMemo(() => eventKindNames([...(storyEventData ?? []), ...(optionalStoryEventData ?? [])]), [storyEventData, optionalStoryEventData])
	const model = useMemo(
		() => userStatsData
			? rowBreakdown(index, {
				userStatsData, clubRankData, teamTrialsRankData, championsMeetingRankData, leagueOfHeroesRankData,
				anniversaryEventData, userPlannedPurchaseData, incomeLedger, careerPeriods, constants: calculationConstants, userPlannedBannerData,
				eventKinds,
			}, rows, now)
			: null,
		[
			index, rows, now, userStatsData, clubRankData, teamTrialsRankData, championsMeetingRankData, leagueOfHeroesRankData,
			anniversaryEventData, userPlannedPurchaseData, incomeLedger, careerPeriods, calculationConstants, userPlannedBannerData,
			eventKinds,
		],
	)
	const [balance, setBalance] = useState<BreakdownBalance>("carats")
	const card = useRef<HTMLDivElement>(null)
	const [top, setTop] = useState(anchor.top)
	const titleId = useId()

	// Beside the figures: to their right when there is room, else to their left; never off the screen.
	const left = sheet ? 0 : (() => {
		const right = anchor.right + GAP
		const side = right + CARD_WIDTH + EDGE <= window.innerWidth ? right : anchor.left - GAP - CARD_WIDTH
		return Math.max(EDGE, Math.min(side, window.innerWidth - CARD_WIDTH - EDGE))
	})()
	// Its top starts level with the figures and moves up only as far as it must to fit. Watched, since
	// a tab or an opened line changes the height, and the foot with the total on it went off the screen.
	useLayoutEffect(() => {
		const box = card.current
		if (sheet || !box) return
		const place = () => setTop(Math.max(EDGE, Math.min(anchor.top - 16, window.innerHeight - box.getBoundingClientRect().height - EDGE)))
		place()
		const observer = new ResizeObserver(place)
		observer.observe(box)
		return () => observer.disconnect()
	}, [sheet, anchor.top])

	useEffect(() => {
		card.current?.focus()
		const onKey = (event: KeyboardEvent) => {
			if (event.key === "Escape") onClose()
		}
		// A press outside closes it. `pointerdown`, so a press that opens ANOTHER row's breakdown closes this one first.
		const onPress = (event: PointerEvent) => {
			if (card.current && event.target instanceof Node && !card.current.contains(event.target)) onClose()
		}
		document.addEventListener("keydown", onKey)
		document.addEventListener("pointerdown", onPress)
		return () => {
			document.removeEventListener("keydown", onKey)
			document.removeEventListener("pointerdown", onPress)
		}
	}, [onClose])

	// The row lost its banner or its end date while this was open: nothing to show.
	useEffect(() => {
		if (!model) onClose()
	}, [model, onClose])
	if (!model) return null

	const side = model.sides[balance]
	const chosen = BALANCES.find((item) => item.key === balance) ?? BALANCES[0]
	const end = formatDate(model.end)
	const balancesAt = balanceDate(userStatsData)
	// The row shows its carats rounded down to the ten below (utils/bannerRowFigures.ts); the card ends on the same figure.
	const shown = balance === "carats" ? shownCarats(side.total) : Math.round(side.total)
	return (
		<div
			ref={card}
			role="dialog"
			aria-labelledby={titleId}
			tabIndex={-1}
			data-row-breakdown=""
			style={sheet ? undefined : { top, left, width: CARD_WIDTH, maxHeight: `calc(100dvh - ${EDGE * 2}px)` }}
			className={`fixed z-[62] flex flex-col border border-gray-600 bg-gray-800 text-sm text-gray-100 outline-none ${
				sheet ? "inset-x-0 bottom-0 max-h-[72dvh] rounded-t-2xl border-b-0 shadow-[0_-14px_40px_rgb(0_0_0/0.28)]" : "rounded-xl shadow-[0_16px_44px_rgb(0_0_0/0.28)]"
			}`}
		>
			{sheet && <span aria-hidden="true" className="mt-2 h-1 w-10 self-center rounded-full bg-gray-600" />}
			<div className="flex items-start justify-between gap-3 px-4 pt-3 pb-2">
				<div className="flex min-w-0 flex-col">
					<span className="text-xs font-semibold text-gray-400">{chosen.total}</span>
					<span id={titleId} className="text-[1.05rem] leading-tight font-bold">{model.title}</span>
				</div>
				<button type="button" aria-label="Close" onClick={onClose} className="grid h-8 w-8 shrink-0 place-items-center rounded-lg border border-gray-600 bg-gray-700 text-gray-100 hover:text-white">
					<X aria-hidden="true" className="h-4 w-4" />
				</button>
			</div>
			<div role="tablist" aria-label="Which balance" className="mx-4 flex gap-1 rounded-xl border border-gray-600 bg-gray-700 p-0.5">
				{BALANCES.map((item) => (
					<button
						key={item.key}
						type="button"
						role="tab"
						aria-selected={item.key === balance}
						onClick={() => setBalance(item.key)}
						className={`flex-1 rounded-lg px-1.5 py-1 text-center text-[0.8rem] font-semibold whitespace-nowrap ${item.key === balance ? "bg-gray-800 text-gray-100 shadow-sm" : "text-gray-400 hover:text-gray-200"}`}
					>
						{item.label}
					</button>
				))}
			</div>
			<div role="tabpanel" className="min-h-0 overflow-y-auto">
				<Side side={side} end={end} held={balancesAt ? `You had on ${formatDate(balancesAt.toISOString())}` : "You have now"} />
			</div>
			<div className={`mt-1 flex flex-col gap-1 border-t border-gray-600 bg-gray-700 px-4 pt-3 ${sheet ? "pb-5" : "rounded-b-xl pb-3.5"}`}>
				<div className="flex items-baseline justify-between gap-4 font-bold">
					<span>{chosen.total} by {end}</span>
					<span className={`text-xl tabular-nums ${shown < 0 ? "text-(--color-pull-over)" : "text-brand"}`}>{shown.toLocaleString("en-US")}</span>
				</div>
				{side.agrees && shown !== Math.round(side.total) && <span className="text-xs text-gray-400">Shown rounded down to the nearest 10.</span>}
				{onOpenTrace && (
					<button type="button" onClick={onOpenTrace} className="self-start text-xs font-semibold text-gray-400 underline hover:text-gray-100">
						Open the trace
					</button>
				)}
			</div>
		</div>
	)
}
