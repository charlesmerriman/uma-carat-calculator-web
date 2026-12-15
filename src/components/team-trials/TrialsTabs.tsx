/**
 * The page's tabs, drawn as the game's menu bar: one cell each, with a line
 * of state under its name (how many are placed, how many lines the Score
 * check has). A phone shows the short name and the figure alone.
 */

import type { LucideIcon } from "lucide-react"

export interface TrialsTab<Key extends string> {
	key: Key
	icon: LucideIcon
	label: string
	/** The shorter name a phone shows, when the full one doesn't fit. */
	narrow?: string
	/** The headline figure and the words after it ("15", "of 15 placed"). */
	figure: string
	note: string
	/** A small tag over the cell ("4 cannot fire"). */
	tag?: string
}

export function TrialsTabs<Key extends string>({ tabs, value, onChange }: { tabs: Array<TrialsTab<Key>>; value: Key; onChange: (key: Key) => void }) {
	return (
		<nav className="g-menu" role="tablist" aria-label="Team Trials" style={{ gridTemplateColumns: `repeat(${tabs.length}, minmax(0, 1fr))` }}>
			{tabs.map(({ key, icon: Icon, label, narrow, figure, note, tag }) => (
				<button key={key} type="button" role="tab" aria-selected={value === key} aria-label={label} className="g-menu__tab" onClick={() => onChange(key)}>
					{tag && <span className="g-menu__tag">{tag}</span>}
					<span className="g-menu__ico">
						<Icon aria-hidden="true" />
					</span>
					<span className="g-menu__text">
						<b>
							{narrow ? (
								<>
									<span className="g-narrow">{narrow}</span>
									<span className="g-wide">{label}</span>
								</>
							) : (
								label
							)}
						</b>
						<small>
							<strong>{figure}</strong>
							<span className="g-wide"> {note}</span>
						</small>
					</span>
				</button>
			))}
		</nav>
	)
}
