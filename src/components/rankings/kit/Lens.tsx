/**
 * The segmented control that picks what one list shows (the PvP window's
 * Umas and Cards, the banner types), and the Events window's All / Next 3 /
 * 5 / 10 inside its menu. The Guides tab's nine lists are PageTabs. Scrolls
 * sideways when it doesn't fit (phones, the pinned window); never wraps.
 *
 * The look is the shared small switch (`.switch-tray`, pieces.css), whose pick
 * `.enc-switch` (encyclopedia.css) also reads from a tab's `aria-selected`.
 */

export interface LensOption<T extends string | number> {
	id: T
	label: string
}

export function Lens<T extends string | number>({ options, value, onChange, label, className = "" }: {
	options: LensOption<T>[]
	value: T
	onChange: (value: T) => void
	label: string
	className?: string
}) {
	return (
		<div className={`max-w-full overflow-x-auto [scrollbar-width:none] ${className}`}>
			<div role="tablist" aria-label={label} className="switch-tray enc-switch max-w-none">
				{options.map((option) => {
					const on = option.id === value
					return (
						<button
							key={option.id}
							type="button"
							role="tab"
							aria-selected={on}
							onClick={() => onChange(option.id)}
						>
							{option.label}
						</button>
					)
				})}
			</div>
		</div>
	)
}
