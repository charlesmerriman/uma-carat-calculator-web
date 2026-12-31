/**
 * A record's source links (notes/admin-mode-plan.md, PR 8): buttons that open
 * each one in a new tab, and the rows that edit a list of them.
 *
 * Only http(s) addresses become links. The save refuses anything else
 * (validate_extra_links, and the URL fields' own check), but a row written
 * from a shell skips the form, so the page checks again rather than trust it.
 */

import { useState } from "react"
import { ExternalLink, Plus, X } from "lucide-react"
import type { SourceLink, WireValue } from "../../../types/siteAdmin"
import { ADMIN_BUTTON, ADMIN_INPUT, ADMIN_SMALL } from "./adminStyles"

/** The API's own cap (models/source_notes.EXTRA_LINKS_MAX). */
const LINKS_MAX = 20

const isWebAddress = (url: string) => /^https?:\/\//i.test(url)

/** One source as a button that opens it. `short` is a list row's own cell: the
 *  small size, and the column's word ("JP") for the link's whole name. */
export const SourceButton = ({ link, short }: { link: SourceLink; short?: string }) =>
	isWebAddress(link.url) ? (
		<a
			href={link.url}
			target="_blank"
			rel="noopener noreferrer"
			aria-label={short && link.label}
			className={short ? `${ADMIN_BUTTON} ${ADMIN_SMALL}` : ADMIN_BUTTON}
		>
			<ExternalLink aria-hidden="true" />
			{short ?? link.label}
		</a>
	) : null

export const SourceLinks = ({ links }: { links: SourceLink[] }) => {
	const shown = links.filter((link) => isWebAddress(link.url))
	if (shown.length === 0) return null
	return (
		<ul aria-label="Sources" className="flex flex-wrap gap-2">
			{shown.map((link, index) => <li key={`${link.url}-${index}`}><SourceButton link={link} /></li>)}
		</ul>
	)
}

/** A JP article on umapyoi.net as its Global one: the site numbers both alike. */
function globalArticle(jp: WireValue): string | null {
	const article = typeof jp === "string" && /^https?:\/\/(?:www\.)?umapyoi\.net\/news\/(\d+)\/?(?:\?lang=\w+)?$/i.exec(jp.trim())
	return article ? `https://umapyoi.net/en/news/${article[1]}` : null
}

/**
 * Under an empty Global source: the address its JP source points to, in one
 * press. Global may not have announced it yet, or not under that number, so once
 * filled in it is a link to look at before saving. Nothing is saved here.
 */
export const GlobalLinkFill = ({ jp, value, onFill }: { jp: WireValue; value: WireValue; onFill: (url: string) => void }) => {
	const url = globalArticle(jp)
	if (!url) return null
	if (value === url) return <div className="flex"><SourceButton link={{ label: "Open the Global link", url }} short="Open the Global link" /></div>
	if (value) return null
	return (
		<button type="button" onClick={() => onFill(url)} className={`${ADMIN_BUTTON} ${ADMIN_SMALL} self-start`}>
			Fill in the Global link
		</button>
	)
}

/** The wire value as rows, whatever its keys' order (Postgres reorders them). */
function asLinks(value: WireValue): SourceLink[] {
	if (!Array.isArray(value)) return []
	return value.map((item) => {
		const link = item && typeof item === "object" && !Array.isArray(item) ? item : {}
		return { label: typeof link.label === "string" ? link.label : "", url: typeof link.url === "string" ? link.url : "" }
	})
}

const filled = (rows: SourceLink[]) => rows.filter((row) => row.label.trim() || row.url.trim())

/**
 * The rows that edit a `links` field. A blank row stays on screen while it is
 * being filled but is never sent: the save would refuse an empty address.
 */
export const LinkRows = ({ value, onChange, label }: { value: WireValue; onChange: (value: WireValue) => void; label: string }) => {
	const [rows, setRows] = useState(() => asLinks(value))
	// The value last seen, compared as rows: when it changes from outside (a
	// reloaded record), the rows follow it. React's "adjust state while
	// rendering" pattern, so there is no effect and no flash of stale rows.
	const [seen, setSeen] = useState(() => JSON.stringify(filled(asLinks(value))))
	const incoming = JSON.stringify(filled(asLinks(value)))
	if (incoming !== seen) {
		setSeen(incoming)
		setRows(asLinks(value))
	}

	const edit = (next: SourceLink[]) => {
		setRows(next)
		const kept = filled(next)
		setSeen(JSON.stringify(kept))
		onChange(kept.map((row) => ({ label: row.label, url: row.url })))
	}

	return (
		<div role="group" aria-label={label} className="flex flex-col gap-2">
			{rows.map((row, index) => (
				<div key={index} className="flex items-center gap-2">
					<input
						aria-label={`Link ${index + 1} label`}
						placeholder="Label"
						maxLength={120}
						value={row.label}
						onChange={(event) => edit(rows.map((item, at) => (at === index ? { ...item, label: event.target.value } : item)))}
						className={`${ADMIN_INPUT} w-40 shrink-0`}
					/>
					<input
						type="url"
						aria-label={`Link ${index + 1} address`}
						placeholder="https://"
						value={row.url}
						onChange={(event) => edit(rows.map((item, at) => (at === index ? { ...item, url: event.target.value } : item)))}
						className={ADMIN_INPUT}
					/>
					<button
						type="button"
						aria-label={`Remove link ${index + 1}`}
						onClick={() => edit(rows.filter((_, at) => at !== index))}
						className="rounded p-1 text-(--admin-ink-3) hover:bg-(--admin-face) hover:text-(--admin-ink)"
					>
						<X className="h-4 w-4" aria-hidden="true" />
					</button>
				</div>
			))}
			<button
				type="button"
				disabled={rows.length >= LINKS_MAX}
				onClick={() => setRows([...rows, { label: "", url: "" }])}
				className={`${ADMIN_BUTTON} self-start`}
			>
				<Plus className="h-4 w-4" aria-hidden="true" />
				Add a link
			</button>
		</div>
	)
}
