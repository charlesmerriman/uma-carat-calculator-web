/**
 * The Pulls tab's records as a spreadsheet file: one line a record, newest
 * banner first, as the tab lists them. Made in the browser; nothing is asked
 * of the API.
 */

import { formatDate } from "./dateFormat"
import { recordCarats, recordKey, totalPulls, type PullBanner, type PullCard } from "./pullHistory"
import type { PulledCard, PullRecord } from "../types/pullRecord"

const HEAD = ["Banner", "Campaign", "Type", "Starts", "Ends", "Full price", "Daily", "Free", "Tickets", "Pulls", "Carats", "Got", "Exchanged", "From"]

/** One cell, quoted where it must be. A spreadsheet runs a text that starts like a formula, so an apostrophe keeps it a text. */
function cell(value: string | number): string {
	if (typeof value === "number") return String(value)
	const text = /^[=+\-@\t\r]/.test(value) ? `'${value}` : value
	return /[",\r\n]/.test(text) ? `"${text.replaceAll('"', '""')}"` : text
}

export function pullsCsv(rows: readonly PullBanner[], records: readonly PullRecord[], cardsById: ReadonlyMap<number, PullCard>): string {
	const byKey = new Map(records.map((record) => [recordKey(record), record]))
	/** "Air Groove [Tailwind to My Goals] x2; Vodka": the title tells two cards of one uma apart. */
	const names = (cards: readonly PulledCard[], how: "pulled" | "exchanged") =>
		cards
			.filter((each) => each[how] > 0)
			.map((each) => {
				const known = cardsById.get(each.card)
				const title = known?.kind === "card" ? known.card.title : ""
				return [known?.name ?? `Card ${each.card}`, title, each[how] > 1 && `x${each[how]}`].filter(Boolean).join(" ")
			})
			.join("; ")
	const lines = rows.flatMap((row) => {
		const record = byKey.get(row.key)
		if (!record) return []
		return [
			[
				row.name, row.campaign, row.cardType === "uma" ? "Uma" : "Support card", formatDate(row.startsAt), formatDate(row.endsAt),
				record.full_price_pulls, record.daily_pulls, record.free_pulls, record.ticket_pulls, totalPulls(record), recordCarats(record, row),
				names(record.cards, "pulled"), names(record.cards, "exchanged"), record.source === "file" ? "umadump" : "Typed",
			],
		]
	})
	// Excel reads a ★ right only with the mark at the start.
	return `\uFEFF${[HEAD, ...lines].map((line) => line.map(cell).join(",")).join("\r\n")}\r\n`
}
