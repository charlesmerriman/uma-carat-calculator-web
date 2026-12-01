/**
 * Adding a Champions Meeting or a League of Heroes (notes/admin-mode-plan.md,
 * PR 15): once its number is in, its course and conditions are filled from
 * the game's race links (GET /site-admin/game-files/race/<resource>/<n>), in
 * the fields still empty, for the editor to review before saving. Only what
 * the file states; nothing is saved by this. It says what it filled.
 *
 * Three rules keep a fill honest:
 *   - it asks once the number has SETTLED (SETTLE_MS without a change), so
 *     typing "52" never asks for event 5 on the way;
 *   - it fills the draft as it is when the answer arrives (the refs below),
 *     so nothing typed meanwhile is lost;
 *   - a new number first takes back what the last fill set, where nobody has
 *     changed it since, so another event's values never linger (and a number
 *     the file doesn't have leaves those fields as they started).
 *
 * The form, its draft and `onFill` are read through refs: the form hands a
 * new `onFill` every render, and the request must depend on the number alone.
 */

import { useEffect, useRef, useState } from "react"
import { SiteAdminError, siteAdminFetch } from "../../../services/siteAdminFetchCalls"
import type { AdminRecord, WireValue } from "../../../types/siteAdmin"
import { fieldValue, sameValue, setField, type Draft } from "./draft"

const NUMBER_FIELD: Record<string, string> = { championsmeeting: "cm_number", leagueofheroes: "loh_number" }
const SETTLE_MS = 500

interface RaceFillProps {
	record: AdminRecord
	draft: Draft
	onFill: (draft: Draft) => void
}

export const RaceFill = ({ record, draft, onFill }: RaceFillProps) => {
	const numberField = NUMBER_FIELD[record.resource]
	const typed = numberField ? fieldValue(record, draft, numberField) : null
	const number = typeof typed === "number" ? typed : null
	const [settled, setSettled] = useState<number | null>(null)
	const [note, setNote] = useState<{ number: number; names: string[] } | null>(null)
	// The form as it is now, for an answer that arrives later.
	const latest = useRef({ record, draft, onFill })
	useEffect(() => {
		latest.current = { record, draft, onFill }
	})
	// What the last fill set: {field: value}.
	const lastFill = useRef<Record<string, WireValue>>({})

	useEffect(() => {
		const timer = window.setTimeout(() => setSettled(number), SETTLE_MS)
		return () => window.clearTimeout(timer)
	}, [number])

	const resource = record.resource
	useEffect(() => {
		if (!numberField || settled === null) return
		const controller = new AbortController()
		siteAdminFetch<{ values: Record<string, WireValue> }>(`game-files/race/${resource}/${settled}`, { signal: controller.signal })
			.catch((failure: unknown) => {
				// No such event in the file: nothing to fill, and the last fill comes back out.
				if (failure instanceof SiteAdminError && failure.status === 404) return { values: {} as Record<string, WireValue> }
				throw failure
			})
			.then(({ values }) => {
				const { record: form, draft: current, onFill: fill } = latest.current
				let next = current
				for (const [name, value] of Object.entries(lastFill.current)) {
					if (sameValue(fieldValue(form, next, name), value)) next = setField(form, next, name, form.values[name] ?? null)
				}
				const filled: Record<string, WireValue> = {}
				for (const [name, value] of Object.entries(values)) {
					const now = fieldValue(form, next, name)
					if (form.fields[name] && (now === null || now === "")) {
						next = setField(form, next, name, value)
						filled[name] = value
					}
				}
				lastFill.current = filled
				setNote({ number: settled, names: Object.keys(filled).map((name) => form.fields[name].label) })
				if (next !== current) fill(next)
			})
			.catch(() => {
				// Aborted for a newer number, or the network: the draft stays as it is.
			})
		return () => controller.abort()
	}, [numberField, resource, settled])

	if (!note || note.number !== number || note.names.length === 0) return null
	return (
		<p className="rounded-lg border border-admin/40 bg-admin/10 px-3 py-2 text-sm text-gray-100">
			From the game files: {note.names.join(", ")}
		</p>
	)
}
