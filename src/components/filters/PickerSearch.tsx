import { Search } from "lucide-react"

/** The search of a window that picks a veteran, in the site's look. A game window has its own (team-trials/gamePieces.tsx SearchBox). */
export function PickerSearch({ label, hint, value, onChange }: { label: string; hint: string; value: string; onChange: (text: string) => void }) {
	return (
		<label className="relative block min-w-0">
			<span className="sr-only">{label}</span>
			<Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-gray-400" aria-hidden="true" />
			<input
				type="search"
				placeholder={hint}
				value={value}
				onChange={(change) => onChange(change.target.value)}
				className="pvp-field w-full rounded border border-gray-600 bg-gray-900 py-2 pl-9 pr-3 text-sm text-gray-100 outline-none placeholder:text-gray-500 focus:border-brand"
			/>
		</label>
	)
}
