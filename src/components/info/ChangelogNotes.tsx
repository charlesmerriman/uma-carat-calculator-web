import { Link } from "react-router-dom"
import { useMemo } from "react"
import ReactMarkdown from "react-markdown"
import type { Components } from "react-markdown"
import { API_SERVER_URL } from "../../config/apiSource"
import type { ChangelogEntry, ChangelogPicture } from "../../types"
import { isInternalHref } from "../../utils/internalHref"

const link = "text-brand transition hover:text-brand/75"

/** The tags an entry's notes can hold. Anything else is unwrapped to its words. */
const ALLOWED = ["p", "h2", "ul", "li", "strong", "a", "img"]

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

/** The tallest a picture is drawn, in px: a phone's screenshot would fill the page at full width. */
const MAX_HEIGHT = 560

/** A picture under the words it belongs to, sharing their left edge. Press it for the whole file. */
function Picture({ picture, words }: { picture: ChangelogPicture; words?: string }) {
	const url = API_SERVER_URL + picture.src
	// A width of its own, with the height following from the two attributes, is
	// what keeps its room before it loads. Never wider than the file.
	const width = Math.round(Math.min(picture.width, (MAX_HEIGHT * picture.width) / picture.height))
	return (
		<a href={url} target="_blank" rel="noopener noreferrer" className="my-3 block w-fit max-w-full">
			<img
				src={url}
				alt={words}
				width={picture.width}
				height={picture.height}
				// A folded entry's pictures aren't fetched until it is opened.
				loading="lazy"
				style={{ width }}
				className="h-auto max-w-full rounded-xl border border-edge"
			/>
		</a>
	)
}

/** One entry's free-written text, with the pictures it names. */
export function ChangelogNotes({ notes, pictures }: Pick<ChangelogEntry, "notes" | "pictures">) {
	const components = useMemo<Components>(
		() => ({
			...COMPONENTS,
			img: ({ src, alt }) => {
				// Only a file the API named: an address written in the notes is never asked for.
				const picture = typeof src === "string" ? pictures?.[src] : undefined
				return picture ? <Picture picture={picture} words={alt} /> : null
			},
		}),
		[pictures],
	)
	return (
		<div className="leading-relaxed text-gray-300">
			<ReactMarkdown allowedElements={ALLOWED} unwrapDisallowed components={components}>
				{notes}
			</ReactMarkdown>
		</div>
	)
}
