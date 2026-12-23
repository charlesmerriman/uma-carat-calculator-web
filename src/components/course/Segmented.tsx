/**
 * The course map's segmented control: a named group of buttons, one pressed.
 * On the page for a phone, and inside the Layers menu everywhere else
 * (CourseViewChoices). `fill` spreads the buttons over the row, so the menu's
 * groups all start and end on the same two edges.
 */
export default function Segmented<T extends string>({ label, value, options, onChange, fill = false }: {
	label: string
	value: T
	options: { value: T; label: string }[]
	onChange: (next: T) => void
	fill?: boolean
}) {
	return (
		<div role="group" aria-label={label} className={`flex gap-0.5 rounded-lg bg-gray-900/60 p-0.5 ${fill ? "w-full" : ""}`}>
			{options.map((option) => (
				<button
					key={option.value}
					type="button"
					aria-pressed={value === option.value}
					onClick={() => onChange(option.value)}
					className={`rounded-md px-2.5 py-1 text-xs font-semibold transition ${fill ? "flex-1 whitespace-nowrap" : ""} ${
						value === option.value ? "bg-gray-700 text-gray-100" : "text-gray-400 hover:text-gray-200"
					}`}
				>
					{option.label}
				</button>
			))}
		</div>
	)
}
