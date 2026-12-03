/**
 * The Lab's Checks tool (notes/data-lab-plan.md, canvas shot 08): the checks
 * that found something, each listing its records one click from their
 * editor, and the checks that pass.
 *
 * The checks are pure functions (checks.ts) run by the Lab's page on the
 * snapshot and the Dates answer, so this screen, the Overview's summary and
 * the count on the Lab's own tab all read one result.
 */

import { Fragment, useState } from "react"
import { Check, Pencil, TriangleAlert } from "lucide-react"
import { resourceIcon } from "../../adminIcons"
import { ADMIN_BUTTON, ADMIN_CARD, ADMIN_SMALL, adminChip, adminCount } from "../../form/adminStyles"
import type { CheckResult } from "./checks"
import { useOpenRecord } from "./openRecord"

/** How many names a closed check previews under its title. */
const NAMES_SHOWN = 4

/** "A, B, C and 4 more": the first few records a check found. */
function names(result: CheckResult): string {
	const shown = result.items.slice(0, NAMES_SHOWN).map((item) => item.label)
	const more = result.items.length - shown.length
	return more > 0 ? `${shown.join(", ")} and ${more} more` : shown.join(", ")
}

export const LabChecks = ({ results }: { results: readonly CheckResult[] }) => {
	const openRecord = useOpenRecord()
	const failing = results.filter((result) => result.items.length > 0)
	const passing = results.filter((result) => result.items.length === 0)
	// One check is open at a time; the first that found something, to start with.
	const [open, setOpen] = useState<string | null>(failing[0]?.key ?? null)

	return (
		<>
			<div className="lab-head">
				<span className={adminChip("ok")}><Check aria-hidden="true" />{passing.length} pass</span>
				{failing.length > 0 && (
					<span className={adminChip("warn")}><TriangleAlert aria-hidden="true" />{failing.length} found something</span>
				)}
			</div>

			{failing.length > 0 && (
				<section className={`${ADMIN_CARD} lab-card`} aria-label="Found something">
					{failing.map((result) => {
						const isOpen = open === result.key
						return (
							<Fragment key={result.key}>
								<div className="lab-row">
									<span className="lab-row__fig lab-row__fig--count lab-warn">{result.items.length}</span>
									<div className="lab-row__main">
										<span className="lab-row__title">{result.title}</span>
										{!isOpen && <span className="lab-row__sub">{names(result)}</span>}
									</div>
									<button
										type="button"
										className={`${ADMIN_BUTTON} ${ADMIN_SMALL}`}
										aria-expanded={isOpen}
										aria-label={`${isOpen ? "Close" : "Show"}: ${result.title}`}
										onClick={() => setOpen(isOpen ? null : result.key)}
									>
										{isOpen ? "Close" : "Show"}
									</button>
								</div>
								{isOpen && result.items.map((item, index) => {
									const Icon = resourceIcon(item.resource)
									return (
										<div key={`${item.resource}-${item.id}-${index}`} className="lab-row lab-row--nested">
											<span className="lab-kind"><Icon aria-hidden="true" /></span>
											<div className="lab-row__main">
												<span className="lab-row__title">{item.label}</span>
												<span className="lab-row__sub">{item.note}</span>
											</div>
											<button type="button" className={`${ADMIN_BUTTON} ${ADMIN_SMALL}`} aria-label={`Open ${item.label}`} onClick={() => openRecord(item.resource, item.id)}>
												<Pencil aria-hidden="true" />
												Open
											</button>
										</div>
									)
								})}
							</Fragment>
						)
					})}
				</section>
			)}

			<section className={`${ADMIN_CARD} lab-card`} aria-label="Passing">
				<div className="lab-card__head">
					Passing
					<span className={adminCount()}>{passing.length}</span>
				</div>
				{passing.map((result) => (
					<div key={result.key} className="lab-row lab-row--short">
						<span className="lab-row__fig lab-row__fig--count lab-ok"><Check aria-hidden="true" /></span>
						<div className="lab-row__main">
							<span className="lab-row__title lab-row__title--plain">{result.title}</span>
						</div>
					</div>
				))}
				{passing.length === 0 && <p className="admin-help px-3.5 py-3">Every check found something</p>}
			</section>
		</>
	)
}
