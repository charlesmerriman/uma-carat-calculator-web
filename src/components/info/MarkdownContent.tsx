import { useMemo, type ReactNode } from "react"
import { Link } from "react-router-dom"
import ReactMarkdown from "react-markdown"
import type { Components } from "react-markdown"
import remarkGfm from "remark-gfm"
import { childrenToText, slugify } from "../../utils/guideMarkdown"
import { remarkHighlight } from "../../utils/remarkHighlight"
import { useUntrustedText } from "./untrustedText"

// Same text-style vocabulary as the legal pages, so every public content page
// reads the same whether its words come from a component or from the admin.
const PARAGRAPH = "mt-3 leading-relaxed text-gray-300"
const list = "mt-3 space-y-1 pl-6 leading-relaxed text-gray-300"
const link = "text-brand transition hover:text-brand/75"

/** A page made of markdown (About, the FAQ): the shared headings and column names (pieces.css). */
const PAGE_HEADINGS = {
	h2: "section-heading mt-12 scroll-mt-6",
	h3: "card-heading mt-8 scroll-mt-6",
	th: "col-name border-b border-gray-600 px-3 py-2 align-bottom",
}
/** Everything else: a guide, a card, a preview, each inside a page that has its own. */
const PLAIN_HEADINGS = {
	h2: "mt-12 scroll-mt-6 text-xl font-semibold text-brand",
	h3: "mt-8 scroll-mt-6 text-lg font-semibold text-gray-100",
	th: "border-b border-gray-600 px-3 py-2 align-bottom font-semibold text-gray-100",
}

// Module scope so every render passes the same array, and react-markdown does
// not re-run its pipeline setup for an identity change.
const REMARK_PLUGINS = [remarkGfm, remarkHighlight]

/** A site-relative href: "/faq", "/faq#anchor". Not "//host" and not "#anchor". */
function isInternalHref(href: string): boolean {
	return href.startsWith("/") && !href.startsWith("//")
}

/**
 * Maps markdown elements onto the site's styles.
 *
 * Every override drops `node` (the syntax-tree node react-markdown passes along)
 * before spreading the rest, so it never reaches the DOM as an unknown attribute.
 * Headings get their id from the same `slugify` a jump list uses on the source text,
 * so a pill and the heading it targets cannot drift apart.
 *
 * Links: a site-relative href becomes a router <Link>, so `[FAQ](/faq#anchor)` written
 * in the admin navigates client-side like a link in a component would; an external
 * one opens in a new tab, as the hand-written About page's did; mailto: and in-page
 * anchors stay plain.
 *
 * Two arbitrary variants do work a plain class cannot: `[&>p]` on list items keeps a
 * loose list (items with blank lines between them, which render as <li><p>) from
 * inheriting the paragraph top margin, and `[&>code]` on <pre> strips the inline-code
 * chip styling from a fenced block, since react-markdown routes both through `code`.
 */
function buildComponents(
	paragraph: string,
	renderSkill?: (name: string, options: { scenarioLink: boolean }) => ReactNode,
	renderUma?: (name: string) => ReactNode,
	untrusted = false,
	headings = PLAIN_HEADINGS,
): Components {
	const components = trustedComponents(paragraph, headings, renderSkill, renderUma)
	if (!untrusted) return components
	// A player's text (untrustedText.ts): no picture from any host, and a link
	// is its words only.
	return {
		...components,
		img: () => null,
		a: ({ children }) => <span>{children}</span>,
	}
}

function trustedComponents(
	paragraph: string,
	headings: typeof PLAIN_HEADINGS,
	renderSkill?: (name: string, options: { scenarioLink: boolean }) => ReactNode,
	renderUma?: (name: string) => ReactNode,
): Components {
	return {
		h2: ({ node: _node, children, ...props }) => (
			<h2
				id={slugify(childrenToText(children))}
				className={headings.h2}
				{...props}
			>
				{children}
			</h2>
		),
		h3: ({ node: _node, children, ...props }) => (
			<h3
				id={slugify(childrenToText(children))}
				className={`${headings.h3} [&>em]:font-normal [&>em]:text-gray-400`}
				{...props}
			>
				{children}
			</h3>
		),
		p: ({ node: _node, ...props }) => <p className={paragraph} {...props} />,
		ul: ({ node: _node, ...props }) => <ul className={`${list} list-disc`} {...props} />,
		ol: ({ node: _node, ...props }) => <ol className={`${list} list-decimal`} {...props} />,
		li: ({ node: _node, ...props }) => <li className="[&>p]:mt-0 [&>p+p]:mt-2" {...props} />,
		strong: ({ node: _node, ...props }) => <strong className="font-semibold text-gray-100" {...props} />,
		a: ({ node: _node, href, children, ...props }) => {
			if (href && isInternalHref(href)) {
				return (
					<Link to={href} className={link} {...props}>
						{children}
					</Link>
				)
			}
			const external = href?.startsWith("http") ?? false
			return (
				<a
					href={href}
					className={link}
					{...(external ? { target: "_blank", rel: "noopener noreferrer" } : {})}
					{...props}
				>
					{children}
				</a>
			)
		},
		hr: ({ node: _node, ...props }) => <hr className="my-10 border-gray-700" {...props} />,
		table: ({ node: _node, ...props }) => (
			<div className="mt-4 overflow-x-auto">
				<table className="w-full border-collapse text-left text-sm" {...props} />
			</div>
		),
		th: ({ node: _node, ...props }) => (
			<th className={headings.th} {...props} />
		),
		td: ({ node: _node, ...props }) => (
			<td className="border-b border-gray-800 px-3 py-2 align-top text-gray-300" {...props} />
		),
		pre: ({ node: _node, ...props }) => (
			<pre
				className="mt-4 overflow-x-auto rounded-lg border border-gray-700 bg-gray-800 p-4 text-sm leading-relaxed text-gray-200 [&>code]:bg-transparent [&>code]:p-0 [&>code]:text-sm"
				{...props}
			/>
		),
		code: ({ node: _node, ...props }) => (
			<code className="rounded bg-gray-800 px-1.5 py-0.5 text-[0.9em] text-gray-200" {...props} />
		),
		// `==words==` (utils/remarkHighlight.ts): the sheet's red must-haves.
		// No background: the <mark> default yellow would fight every theme.
		mark: ({ node: _node, ...props }) => <mark className="bg-transparent font-semibold text-highlight" {...props} />,
		// `[[Skill name]]` (utils/remarkHighlight.ts) arrives as a span with
		// data-skill, and data-scenario-link when "& Scenario Link" follows it.
		// A caller that knows skills renders a chip; any other caller shows the
		// bare name.
		span: ({ node: _node, children, ...props }) => {
			const data = props as Record<string, unknown>
			const name = data["data-skill"]
			if (typeof name === "string") {
				return <>{renderSkill ? renderSkill(name, { scenarioLink: data["data-scenario-link"] !== undefined }) : name}</>
			}
			// `((Uma name))` arrives as a span with data-uma; without a renderer, her name.
			const uma = data["data-uma"]
			if (typeof uma === "string") return <>{renderUma ? renderUma(uma) : uma}</>
			return <span {...props}>{children}</span>
		},
	}
}

/**
 * Renders a block of admin-authored markdown in the site's styles.
 *
 * react-markdown does not render raw HTML by default, and that default is relied
 * on: it is what makes a content row unable to put script on the site, whoever
 * edits it. Do not add rehype-raw.
 *
 * `paragraphClassName` exists for the homepage teaser, whose cards set paragraphs
 * smaller than a content page does. Everything else is the same map.
 */
export function MarkdownContent({
	markdown,
	paragraphClassName = PARAGRAPH,
	renderSkill,
	renderUma,
	untrusted,
	pageHeadings = false,
}: {
	markdown: string
	paragraphClassName?: string
	/** Renders a `[[Skill name]]` mention. Without it the bare name shows. */
	renderSkill?: (name: string, options: { scenarioLink: boolean }) => ReactNode
	/** Renders a `((Uma name))` mention. Without it the bare name shows. */
	renderUma?: (name: string) => ReactNode
	/**
	 * A player wrote it: no pictures, links as plain words. Read from
	 * UntrustedTextContext when not given (untrustedText.ts).
	 */
	untrusted?: boolean
	/** This markdown is the page itself (About, the FAQ), so its headings are the site's page headings. */
	pageHeadings?: boolean
}) {
	const inPlayerText = useUntrustedText()
	const playerText = untrusted ?? inPlayerText
	const components = useMemo(
		() => buildComponents(paragraphClassName, renderSkill, renderUma, playerText, pageHeadings ? PAGE_HEADINGS : PLAIN_HEADINGS),
		[paragraphClassName, renderSkill, renderUma, playerText, pageHeadings]
	)
	return (
		<ReactMarkdown remarkPlugins={REMARK_PLUGINS} components={components}>
			{escapeMentions(markdown)}
		</ReactMarkdown>
	)
}

/**
 * `[[Updrafters]](FF)` is a markdown LINK (text "[Updrafters]", href "FF")
 * before remarkHighlight ever sees it. Escaping the brackets keeps a mention
 * literal text for the plugin to find. The one cost: a mention written inside
 * a code span shows its backslashes, and nobody writes one there.
 */
function escapeMentions(markdown: string): string {
	return markdown.replace(/\[\[([^[\]\n]+)\]\]/g, "\\[\\[$1\\]\\]")
}
