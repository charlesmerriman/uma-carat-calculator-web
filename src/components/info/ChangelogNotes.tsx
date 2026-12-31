import { Link } from "react-router-dom"
import ReactMarkdown from "react-markdown"
import type { Components } from "react-markdown"
import { isInternalHref } from "../../utils/internalHref"

const link = "text-brand transition hover:text-brand/75"

/** The tags an entry's notes can hold. Anything else is unwrapped to its words. */
const ALLOWED = ["p", "h2", "ul", "li", "strong", "a"]

/**
 * What draws each tag. The API refuses anything outside this slice of Markdown
 * (backend changelog_notes.py), and react-markdown never renders raw HTML, so
 * an entry can't put a tag of its own on the page.
 */
const COMPONENTS: Components = {
	// The page's h1 is "Changelog" and an entry's title its h2, so a part is an h3.
	h2: ({ children }) => (
		<h3 className="card-heading mt-5 border-t border-gray-700/70 pt-4 first:mt-0 first:border-t-0 first:pt-0">{children}</h3>
	),
	p: ({ children }) => <p className="mt-3 first:mt-0">{children}</p>,
	// A list inside a line sits closer to that line than the next line does,
	// which is what says "this belongs to the one above".
	ul: ({ children }) => (
		<ul className="mt-2 list-disc space-y-2.5 pl-5 marker:text-gray-500 first:mt-0 [&_ul]:mt-1! [&_ul]:list-[circle] [&_ul]:space-y-1">
			{children}
		</ul>
	),
	li: ({ children }) => <li>{children}</li>,
	strong: ({ children }) => <strong className="font-semibold text-gray-100">{children}</strong>,
	a: ({ href, children }) =>
		href && isInternalHref(href) ? (
			<Link to={href} className={link}>
				{children}
			</Link>
		) : (
			<a href={href} target="_blank" rel="noopener noreferrer" className={link}>
				{children}
			</a>
		),
}

/** One entry's free-written text. */
export function ChangelogNotes({ notes }: { notes: string }) {
	return (
		<div className="leading-relaxed text-gray-300">
			<ReactMarkdown allowedElements={ALLOWED} unwrapDisallowed components={COMPONENTS}>
				{notes}
			</ReactMarkdown>
		</div>
	)
}
