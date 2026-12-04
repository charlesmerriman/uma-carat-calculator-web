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
import { useQueries } from "@tanstack/react-query"
import { Check, Pencil, TriangleAlert } from "lucide-react"
import { resourceIcon } from "../../adminIcons"
import { ADMIN_BUTTON, ADMIN_CARD, ADMIN_SMALL, adminChip, adminCount } from "../../form/adminStyles"
import { useLabScripts } from "../../../../services/labScripts"
import { labKeys, type LabSnapshot, type LabTable } from "../../../../services/labSnapshot"
import type { CheckResult } from "./checks"
import { useOpenRecord } from "./openRecord"
import { runCheckInTurn, tookText } from "./scriptChecks"

/** How many names a closed check previews under its title. */
const NAMES_SHOWN = 4

/** "A, B, C and 4 more": the first few records a check found. */
function names(result: CheckResult): string {
	const shown = result.items.slice(0, NAMES_SHOWN).map((item) => item.label)
	const more = result.items.length - shown.length
	return more > 0 ? `${shown.join(", ")} and ${more} more` : shown.join(", ")
}

/**
 * The team's own checks (PR 13): each script saved as a Check, run read-only
 * in this browser's cage when the screen opens (scriptChecks.ts), one after
 * another. A result is kept for that saved text over that read of the data,
 * so coming back to the screen does not run them again.
 *
 * They are NOT part of `results`: the Overview's summary, the Lab tab's count
 * and Review's what-if read the built-in list only, which costs nothing to
 * run. These take time, so each says how long, and one the page had to stop
 * says so in place of a result.
 */
const TeamChecks = ({ tables, readAt, asOf }: { tables: readonly LabTable[]; readAt: number; asOf: number }) => {
	const openRecord = useOpenRecord()
	const scripts = useLabScripts()
	const checks = (scripts.data?.scripts ?? []).filter((script) => script.kind === "check")
	const runs = useQueries({
		queries: checks.map((script) => ({
			queryKey: labKeys.checkRun(script.id, script.updated_at, asOf, readAt),
			queryFn: () => runCheckInTurn(script.source, tables),
			staleTime: Infinity,
			retry: false,
		})),
	})
	const [open, setOpen] = useState<number | null>(null)
	if (checks.length === 0) return null

	return (
		<section className={`${ADMIN_CARD} lab-card`} aria-label="Team checks">
			<div className="lab-card__head">
				Team checks
				<span className={adminCount()}>{checks.length}</span>
			</div>
			{checks.map((script, index) => {
				const run = runs[index]?.data
				const found = run && !run.error ? run.items.length : 0
				const isOpen = open === script.id
				const by = script.by ? `Saved by ${script.by}. ` : ""
				return (
					<Fragment key={script.id}>
						<div className="lab-row lab-row--short">
							{!run && <span className="lab-row__fig lab-row__fig--count">…</span>}
							{run?.error && <span className="lab-row__fig lab-row__fig--count lab-warn"><TriangleAlert aria-hidden="true" /></span>}
							{run && !run.error && found > 0 && <span className="lab-row__fig lab-row__fig--count lab-warn">{found}</span>}
							{run && !run.error && found === 0 && <span className="lab-row__fig lab-row__fig--count lab-ok"><Check aria-hidden="true" /></span>}
							<div className="lab-row__main">
								<span className={found > 0 || run?.error ? "lab-row__title" : "lab-row__title lab-row__title--plain"}>{script.name}</span>
								{!run && <span className="lab-row__sub" role="status">{by}Running</span>}
								{run?.error && <span className="lab-row__sub" role="alert">{by}{run.timedOut ? run.error : `It failed: ${run.error}`}</span>}
								{run && !run.error && <span className="lab-row__sub">{by}Took {tookText(run.ms)}</span>}
							</div>
							{found > 0 && (
								<button
									type="button"
									className={`${ADMIN_BUTTON} ${ADMIN_SMALL}`}
									aria-expanded={isOpen}
									aria-label={`${isOpen ? "Close" : "Show"}: ${script.name}`}
									onClick={() => setOpen(isOpen ? null : script.id)}
								>
									{isOpen ? "Close" : "Show"}
								</button>
							)}
						</div>
						{isOpen && run?.items.map((item) => {
							const Icon = resourceIcon(item.resource)
							return (
								<div key={`${item.resource}-${item.id}`} className="lab-row lab-row--nested">
									<span className="lab-kind"><Icon aria-hidden="true" /></span>
									<div className="lab-row__main">
										<span className="lab-row__title">{item.label}</span>
										{item.note && <span className="lab-row__sub">{item.note}</span>}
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
	)
}

export const LabChecks = ({ results, snapshot, readAt = 0 }: { results: readonly CheckResult[]; snapshot?: LabSnapshot; readAt?: number }) => {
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

			{snapshot && <TeamChecks tables={snapshot.tables} asOf={snapshot.as_of} readAt={readAt} />}
		</>
	)
}
