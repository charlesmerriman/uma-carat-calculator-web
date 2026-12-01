/**
 * Adding a Champions Meeting or a League of Heroes (notes/admin-mode-plan.md,
 * PR 15): once its number is in, its course and conditions are filled from
 * the game's race links (GET /site-admin/game-files/race/<resource>/<n>), in
 * the fields still empty, for the editor to review before saving. Only what
 * the file states; nothing is saved by this. Draws one line when it filled
 * something, and nothing otherwise.
 */

import { useEffect, useState } from "react"
import { siteAdminFetch } from "../../../services/siteAdminFetchCalls"
import type { AdminRecord, WireValue } from "../../../types/siteAdmin"
import { fieldValue, setField, type Draft } from "./draft"

const NUMBER_FIELD: Record<string, string> = { championsmeeting: "cm_number", leagueofheroes: "loh_number" }

interface RaceFillProps {
	record: AdminRecord
	draft: Draft
	onFill: (draft: Draft) => void
}

export const RaceFill = ({ record, draft, onFill }: RaceFillProps) => {
	const numberField = NUMBER_FIELD[record.resource]
	const number = numberField ? fieldValue(record, draft, numberField) : null
	const [filled, setFilled] = useState<{ number: WireValue; names: string[] } | null>(null)
	useEffect(() => {
		if (!numberField || typeof number !== "number" || filled?.number === number) return
		const controller = new AbortController()
		siteAdminFetch<{ values: Record<string, WireValue> }>(`game-files/race/${record.resource}/${number}`, { signal: controller.signal })
			.then(({ values }) => {
				let next = draft
				const names: string[] = []
				for (const [name, value] of Object.entries(values)) {
					const current = fieldValue(record, next, name)
					if (record.fields[name] && (current === null || current === "")) {
						next = setField(record, next, name, value)
						names.push(record.fields[name].label)
					}
				}
				setFilled({ number, names })
				if (names.length) onFill(next)
			})
			.catch(() => setFilled({ number, names: [] }))
		return () => controller.abort()
		// Asked once per number typed; the draft it fills is the one at that moment.
		// eslint-disable-next-line react-hooks/exhaustive-deps
	}, [numberField, number])
	if (!filled || filled.number !== number || filled.names.length === 0) return null
	return (
		<p className="rounded-lg border border-admin/40 bg-admin/10 px-3 py-2 text-sm text-gray-100">
			From the game files: {filled.names.join(", ")}
		</p>
	)
}
