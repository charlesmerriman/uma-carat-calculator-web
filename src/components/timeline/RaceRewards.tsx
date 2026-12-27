/**
 * The Timeline race card's "Your rewards" panel: what this Champions Meeting or
 * League of Heroes pays the player at the finish they picked, one box per
 * payout day (owner, 2026-10-29: it fills the space under Course details and
 * puts a number next to the "Taking part" switch).
 *
 * The numbers come from hooks/useRaceRewards, which reads the projection's own
 * ledger row, so this panel and the planner rows can't disagree. A day fully
 * logged in CM Runs shows what it earned in both, and a finished Champions
 * Meeting the player logged keeps the panel, with a dash on a day that isn't
 * fully logged and is in their balance (notes/run-carats-plan.md, Design 6).
 */

import { Check, Gift } from "lucide-react"
import { formatDate } from "../../utils/dateFormat"
import type { RaceRewardDay, RaceRewards as RaceRewardsData } from "../../hooks/useRaceRewards"

/** "5 uma, 5 support": the parts the rank pays, zeros left out. */
function itemParts(parts: [number, string][]): string {
	return parts
		.filter(([count]) => count > 0)
		.map(([count, label]) => `${count} ${label}`)
		.join(", ")
}

/** "+130", an en dash when it isn't known, and a real minus sign for a day whose fourth ticket cost more than the day paid. */
function dayText(carats: number | null): string {
	if (carats === null) return "–"
	return `${carats < 0 ? "−" : "+"}${Math.abs(carats).toLocaleString()}`
}

function dayTitle({ carats, paid, inBalance, logged }: RaceRewardDay): string | undefined {
	if (logged) return inBalance ? "What you earned, from CM Runs. It's in the balance you entered" : "What you earned, from CM Runs"
	if (carats === null) return paid ? "Not fully logged in CM Runs" : undefined
	return inBalance ? "Already paid, so it's in the balance you entered" : undefined
}

function totalTitle({ days, rankName }: RaceRewardsData): string {
	if (rankName === null) return "From what you logged in CM Runs"
	return days.some((day) => day.logged)
		? "From what you logged in CM Runs and the finish you picked in your income settings"
		: "From the finish you picked in your income settings"
}

/** What the heading's total is. It names the picked finish only while the Finals still counts as that finish. */
function totalLabel({ counted, rankName, finalsLogged }: RaceRewardsData): string {
	if (!counted) return "carats left out"
	if (rankName === null) return "carats earned"
	return finalsLogged ? "carats" : `carats as ${rankName}`
}

export function RaceRewards({ rewards }: { rewards: RaceRewardsData }) {
	const { days, total, tickets, shards, counted } = rewards
	return (
		<section data-kind="rewards" className="tl-panel card-panel p-3">
			<div className="mb-3 flex flex-wrap items-center justify-between gap-x-3 gap-y-1">
				<div className="tl-panel-title flex items-center gap-2 text-sm font-semibold text-brand">
					<Gift className="h-4 w-4" />
					<span>Your rewards</span>
				</div>
				<p className="text-sm text-gray-300" title={totalTitle(rewards)}>
					<span className={`font-semibold ${counted ? "text-gray-50" : "text-gray-400"}`}>
						{total.toLocaleString()}
					</span>{" "}
					{totalLabel(rewards)}
				</p>
			</div>

			{/*
			 * Three to a row on a phone; from sm up, one row with a column per
			 * payout (5 for a CM, 8 for an LoH), however many the ledger has.
			 */}
			<ol
				className={`grid grid-cols-3 gap-2 sm:grid-flow-col sm:grid-cols-none sm:auto-cols-fr ${counted ? "" : "opacity-60"}`}
				aria-label="Carats by payout day"
			>
				{days.map((day) => (
					<li
						key={day.at}
						className={`min-w-0 rounded-lg border border-gray-600/80 bg-gray-700/70 px-2 py-2 ${day.inBalance && !day.logged && day.carats !== null ? "opacity-50" : ""}`}
						title={dayTitle(day)}
					>
						<div className="flex items-center gap-1 truncate text-xs font-semibold tracking-wide text-gray-400">
							{day.inBalance && day.carats !== null && <Check className="h-3 w-3 shrink-0" aria-label="Paid" />}
							<span className="truncate">{formatDate(day.at)}</span>
						</div>
						<div className="mt-1 truncate text-[15px] leading-snug font-semibold text-gray-50">
							{dayText(day.carats)}
						</div>
					</li>
				))}
			</ol>

			{(tickets || shards) && (
				<p className={`mt-2 flex flex-wrap gap-x-4 gap-y-1 text-sm text-gray-300 ${counted ? "" : "opacity-60"}`}>
					{tickets && (
						<span>
							Tickets:{" "}
							<span className="font-semibold text-gray-100">
								{itemParts([[tickets.uma, "uma"], [tickets.support, "support"]])}
							</span>{" "}
							on {formatDate(tickets.at)}
						</span>
					)}
					{shards && (
						<span>
							Shards:{" "}
							<span className="font-semibold text-gray-100">
								{itemParts([[shards.ssr, "SSR"], [shards.sr, "SR"]])}
							</span>{" "}
							on {formatDate(shards.at)}
						</span>
					)}
				</p>
			)}
		</section>
	)
}
