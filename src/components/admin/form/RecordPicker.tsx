/**
 * A foreign key (or a many-to-many) picked by searching the other table, the
 * way the Django admin's autocomplete does (GET /site-admin/pick/<resource>).
 * Shows the chosen records by name and picture from the record's `refs`, or
 * from what the search returned once one is picked.
 */

import { useEffect, useState } from "react"
import { Search, X } from "lucide-react"
import { pickRecords, type PickResult } from "../../../services/siteAdminQueries"
import type { RefEntry, WireValue } from "../../../types/siteAdmin"
import { ADMIN_INPUT } from "./adminStyles"

interface RecordPickerProps {
	resource: string
	value: WireValue
	multiple: boolean
	/** What the record already names: "id" -> {label, image}. */
	known: Record<string, RefEntry>
	onChange: (value: WireValue) => void
	disabled?: boolean
	label: string
}

export const RecordPicker = ({ resource, value, multiple, known, onChange, disabled, label }: RecordPickerProps) => {
	const [query, setQuery] = useState("")
	const [results, setResults] = useState<PickResult[]>([])
	const [seen, setSeen] = useState<Record<string, RefEntry>>({})
	const chosen = (multiple ? ((value as number[] | null) ?? []) : value === null || value === "" ? [] : [value]) as Array<number | string>

	useEffect(() => {
		if (!query.trim()) return
		const controller = new AbortController()
		const timer = window.setTimeout(() => {
			pickRecords(resource, query.trim(), controller.signal)
				.then((answer) => setResults(answer.results))
				.catch(() => {})
		}, 200)
		return () => {
			window.clearTimeout(timer)
			controller.abort()
		}
	}, [resource, query])

	const nameOf = (id: number | string) => seen[String(id)]?.label ?? known[String(id)]?.label ?? `#${id}`
	const choose = (result: PickResult) => {
		setSeen((prev) => ({ ...prev, [String(result.id)]: { label: result.label, image: result.image } }))
		onChange(multiple ? [...chosen.filter((id) => String(id) !== String(result.id)), result.id] as number[] : result.id)
		setQuery("")
		setResults([])
	}
	const drop = (id: number | string) =>
		onChange(multiple ? (chosen.filter((item) => String(item) !== String(id)) as number[]) : null)

	return (
		<div className="flex flex-col gap-1.5">
			{chosen.length > 0 && (
				<ul className="flex flex-wrap gap-1.5">
					{chosen.map((id) => (
						<li key={String(id)} className="flex items-center gap-1.5 rounded-full border border-(--admin-line-strong) bg-(--admin-well) py-0.5 pr-1 pl-2.5 text-sm">
							{nameOf(id)}
							{!disabled && (
								<button type="button" aria-label={`Remove ${nameOf(id)}`} onClick={() => drop(id)} className="rounded-full p-0.5 text-(--admin-ink-3) hover:text-(--admin-ink)">
									<X className="h-3.5 w-3.5" />
								</button>
							)}
						</li>
					))}
				</ul>
			)}
			{!disabled && (multiple || chosen.length === 0) && (
				<div className="relative">
					<Search className="pointer-events-none absolute top-1/2 left-2.5 h-4 w-4 -translate-y-1/2 text-(--admin-ink-3)" aria-hidden="true" />
					<input
						type="search"
						aria-label={`Search ${label}`}
						value={query}
						onChange={(event) => setQuery(event.target.value)}
						className={`${ADMIN_INPUT} admin-field--icon`}
						placeholder="Search"
					/>
					{query.trim() && results.length > 0 && (
						<ul role="listbox" className="absolute z-10 mt-1 max-h-64 w-full overflow-y-auto rounded-md border border-(--admin-line-strong) bg-(--admin-card) p-1 shadow-lg">
							{results.map((result) => (
								<li key={result.id}>
									<button
										type="button"
										role="option"
										aria-selected={false}
										onClick={() => choose(result)}
										className="flex w-full items-center gap-2 rounded px-2 py-1.5 text-left text-sm hover:bg-(--admin-face)"
									>
										{result.image && <img src={result.image} alt="" className="h-7 w-7 rounded object-cover" />}
										{result.label}
									</button>
								</li>
							))}
						</ul>
					)}
				</div>
			)}
		</div>
	)
}
