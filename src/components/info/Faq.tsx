import type React from "react"
import { useEffect, useRef } from "react"
import { useLocation } from "react-router-dom"
import { Link2 } from "lucide-react"
import { toast } from "sonner"
import { OguriLoading } from "../OguriLoading"
import { Navbar } from "../navbar/Navbar"
import { Footer } from "../footer/Footer"
import { useDocumentMeta } from "../../hooks/useDocumentMeta"
import { useBackToTop } from "../../hooks/useBackToTop"
import { FloatingBackToTop } from "../BackToTop"
import { useSiteContent } from "../../services/SiteContentContext"
import { MarkdownContent } from "./MarkdownContent"
import { useOguriLeaves } from "../../hooks/useOguriLeaves"
import { useReading } from "../../hooks/useReading"
import { faqQuestionLinkPath } from "../../utils/appRoutes"
import { scrollBehavior } from "../../services/motionStore"

/**
 * "Copy link" on one question: its /help/<slug> link (faqQuestionLinkPath),
 * which Discord and X unfurl with the question and the start of its answer
 * (backend views/faq_share.py), then open here at /faq#<slug>. A /faq#slug
 * link can only ever preview as the whole FAQ: the #fragment never reaches a
 * server.
 *
 * The URL is built in the click handler, never at render time: this page is
 * prerendered, and render-time code must not touch `window` (frontend-ui
 * rules). A refused clipboard shows the link in a toast to copy by hand, as
 * the Timeline's and the PvP guide's "Copy link" do.
 */
const CopyQuestionLink = ({ slug, question }: { slug: string; question: string }) => {
	const copy = async () => {
		const url = `${window.location.origin}${faqQuestionLinkPath(slug)}`
		try {
			await navigator.clipboard.writeText(url)
			toast.success("Link copied.")
		} catch {
			toast(url)
		}
	}

	return (
		<button
			type="button"
			onClick={copy}
			// Starts with the visible text, so voice control users can say what they see.
			aria-label={`Copy link to ${question}`}
			className="btn btn-sm"
		>
			<Link2 aria-hidden="true" />
			Copy link
		</button>
	)
}

/**
 * Jump list. Plain in-page anchors rather than router links: these target sections
 * on this page, so letting the browser handle the hash is both correct and free.
 * Chips that wrap on a phone; from lg a column of quiet links that stays in view
 * (top-24 clears the sticky navbar), the way a docs page lists its sections, with the
 * green line beside the one being read. Its own component, so that following the
 * reader draws the list again and not every answer.
 */
const SectionList = ({ categories }: { categories: { slug: string; title: string }[] }) => {
	const list = useRef<HTMLElement>(null)
	const { reading, press } = useReading(list, categories.map((category) => category.slug))
	return (
		<nav
			ref={list}
			aria-label="FAQ sections"
			className="mt-6 flex flex-wrap gap-1.5 lg:sticky lg:top-24 lg:mt-0 lg:flex-col lg:gap-0.5 lg:self-start lg:border-l lg:border-gray-700"
		>
			{categories.map((category) => (
				<a
					key={category.slug}
					href={`#${category.slug}`}
					aria-current={category.slug === reading ? "location" : undefined}
					onClick={() => press(category.slug)}
					className="chip lg:-ml-px lg:rounded-none lg:border-0 lg:border-l-2 lg:border-transparent lg:bg-transparent lg:px-3 lg:py-1.5 lg:text-sm lg:font-normal lg:hover:border-brand lg:aria-[current]:border-brand lg:aria-[current]:text-gray-50"
				>
					{category.title}
				</a>
			))}
		</nav>
	)
}

/**
 * Public FAQ page (route: /faq).
 *
 * Answers render expanded rather than in an accordion. Two reasons: the page exists to
 * present readable content, and collapsed answers show a reviewer (or a search crawler
 * weighing the page) a wall of headings with nothing under them; and expanded needs no
 * open/closed state at all. The category jump-list covers the navigation an accordion
 * would otherwise have provided.
 *
 * The categories and questions are the admin's Site content -> FAQ, served by
 * /site-content. Answers are markdown. A question's slug is its anchor, which is why
 * the admin asks editors not to change one once published.
 */
export const Faq: React.FC = () => {
	useDocumentMeta("FAQ", "How the Uma Musume carat calculator works, where its numbers come from, whether you need an account, and what it does with your data.")

	const { topRef, isAwayFromTop, scrollToTop } = useBackToTop()

	const categories = useSiteContent().faq()
	const oguri = useOguriLeaves("faq", categories !== null)
	const { hash } = useLocation()

	// The browser scrolls to a #fragment on a full page load, but not on a
	// client-side navigation — React Router changes the URL without ever firing
	// the navigation the browser would act on. Arriving from the homepage teaser
	// (/faq#do-i-need-an-account) is exactly that case, so do it by hand. Re-run
	// when the content lands, since the target does not exist before then.
	useEffect(() => {
		if (!hash || !categories) return
		// decodeURIComponent: ids are plain slugs today, but a future one with a
		// non-ASCII character would arrive percent-encoded and never match.
		const target = document.getElementById(decodeURIComponent(hash.slice(1)))
		target?.scrollIntoView({ behavior: scrollBehavior(), block: "start" })
	}, [hash, categories])

	return (
		// Mirrors PrivacyPolicy: flex-1 on <main> absorbs leftover viewport height so the
		// footer keeps its fixed band at the bottom of a short page, and there is no
		// overflow-y-auto, so long content scrolls the page rather than a nested region.
		<div className="flex min-h-dvh flex-col bg-gray-900">
			{/* Scroll anchor for "back to top", as on HomePage: first child, above
			    the navbar, so the arrow returns to the very top of the page. */}
			<div ref={topRef} aria-hidden="true" />
			<Navbar />
			<main id="content" tabIndex={-1} className="flex-1 outline-none">
				{/* 48rem of reading column, and from lg a 64rem page: the section list
				    becomes a sticky rail in the margin that was empty canvas (design
				    polish item 23). The answers keep their 48rem measure either way. */}
				<div className="mx-auto max-w-read px-4 py-8 lg:max-w-[64rem]">
					<h1 className="page-title">Frequently Asked Questions</h1>
					<p className="mt-2 text-gray-400">
						How the calculator works, where its numbers come from, and what it does with your
						data.
					</p>

					{categories === null ? (
						<OguriLoading in="page" ref={oguri}>Loading the questions…</OguriLoading>
					) : (
						<div className="lg:mt-10 lg:grid lg:grid-cols-[13rem_minmax(0,48rem)] lg:gap-10">
							<SectionList categories={categories} />

							<div className="min-w-0">
								{categories.map((category) => (
									// html's scroll-padding-top (index.css) keeps the heading clear of
									// the sticky navbar when a jump link or a deep link lands on it;
									// scroll-mt is only the air above it.
									<section key={category.slug} id={category.slug} className="mt-12 scroll-mt-6 lg:first:mt-0">
										<h2 className="section-heading">{category.title}</h2>

										<div className="mt-4 space-y-4">
											{category.items.map((item) => (
												<article
													key={item.slug}
													// Per-question anchor, so a single answer can be linked
													// directly — e.g. from the homepage teaser or in a reply
													// to someone asking. Clears the navbar the same way as the
													// section above.
													id={item.slug}
													className="card-panel scroll-mt-6 p-5"
												>
													{/* The button sits beside the question, top-aligned, so a
													    question that wraps keeps its first line level with it. */}
													<div className="flex items-start justify-between gap-3">
														<h3 className="card-heading">{item.question}</h3>
														<CopyQuestionLink slug={item.slug} question={item.question} />
													</div>
													<MarkdownContent markdown={item.answer} pageHeadings />
												</article>
											))}
										</div>
									</section>
								))}
							</div>
						</div>
					)}

					{/* Under the answers, not the rail: 13rem of rail plus the 2.5rem gap. */}
					<p className="mt-12 text-sm text-gray-500 lg:ml-[15.5rem]">
						Still stuck? Email{" "}
						<a
							href="mailto:Henryhandsomederby@gmail.com"
							className="text-brand transition hover:text-brand/75"
						>
							Henryhandsomederby@gmail.com
						</a>
						.
					</p>
				</div>
			</main>
			<Footer />
			<FloatingBackToTop onClick={scrollToTop} visible={isAwayFromTop} column="64rem" />
		</div>
	)
}
