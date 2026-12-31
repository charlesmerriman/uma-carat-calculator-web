import type React from "react"
import { useEffect, useState } from "react"
import { motion } from "framer-motion"
import { ChevronDown } from "lucide-react"
import { Navbar } from "../navbar/Navbar"
import { Footer } from "../footer/Footer"
import { OguriSpinner } from "../OguriSpinner"
import { EmptyBox } from "../EmptyBox"
import { changelogFetch } from "../../services/changelogFetchCalls"
import { formatDate } from "../../utils/dateFormat"
import type { ChangeCategory, ChangelogEntry } from "../../types"
import { useDocumentMeta } from "../../hooks/useDocumentMeta"
import { useBackToTop } from "../../hooks/useBackToTop"
import { FloatingBackToTop } from "../BackToTop"

/** Subtle fade/slide-up on mount — matches the motion used elsewhere in the app. */
const fadeUp = {
	initial: { opacity: 0, y: 16 },
	animate: { opacity: 1, y: 0 },
	transition: { duration: 0.4, ease: "easeOut" as const },
}

// `group` so the chevron can turn with the element's open state (group-open:).
const card = "card-panel group"

// Theme tokens, so each colour is deep enough to read on a light theme too.
const categoryStyles: Record<ChangeCategory, string> = {
	added: "text-status-running",
	fixed: "text-highlight",
	changed: "text-status-upcoming",
}

const categoryLabel: Record<ChangeCategory, string> = {
	added: "Added",
	fixed: "Fixed",
	changed: "Changed",
}

/**
 * Public Changelog page (route: /changelog).
 *
 * Fetches patch notes standalone (no CalculatorProvider) and renders them as a
 * newest-first timeline of dated cards, each listing categorized change lines.
 */
export const Changelog: React.FC = () => {
	useDocumentMeta("Changelog", "Recent updates to the Uma Musume Carat Calculator: new banners, corrected event data and calculator changes.")

	const { topRef, isAwayFromTop, scrollToTop } = useBackToTop()

	const [entries, setEntries] = useState<ChangelogEntry[]>([])
	const [isLoading, setIsLoading] = useState(true)
	const [error, setError] = useState(false)

	useEffect(() => {
		const controller = new AbortController()

		async function load() {
			try {
				const res = await changelogFetch(controller.signal)
				if (!res.ok) throw new Error(`Changelog fetch failed: ${res.status}`)
				const data = (await res.json()) as ChangelogEntry[]
				setEntries(data)
				setIsLoading(false)
			} catch (err) {
				// AbortError is expected under React StrictMode's double-mount; ignore it.
				if (err instanceof DOMException && err.name === "AbortError") return
				console.error(err)
				setError(true)
				setIsLoading(false)
			}
		}

		load()
		return () => controller.abort()
	}, [])

	return (
		// See PrivacyPolicy: flex-1 lets <main> absorb leftover viewport height so the
		// footer stays a fixed band at the bottom of a short page, and no overflow-y-auto
		// so long content scrolls the page (footer included) instead of a nested region.
		<div className="flex min-h-dvh flex-col bg-gray-900">
			{/* Scroll anchor for "back to top", as on HomePage: first child, above
			    the navbar, so the arrow returns to the very top of the page. */}
			<div ref={topRef} aria-hidden="true" />
			<Navbar />
			<main id="content" tabIndex={-1} className="flex-1 outline-none">
				<div className="mx-auto max-w-read px-4 py-8">
					<h1 className="page-title">Changelog</h1>
					<p className="mt-2 text-sm text-gray-500">
						Updates and fixes to the calculator, newest first.
					</p>

					{/* Loading */}
					{isLoading && (
						<div className="mt-10 flex justify-center" role="status" aria-live="polite">
							<OguriSpinner />
							<span className="sr-only">Loading the changelog…</span>
						</div>
					)}

					{/* Error */}
					{!isLoading && error && (
						<div className="mt-10 text-center">
							<p className="text-gray-400">
								Something went wrong loading the changelog. Please try again.
							</p>
							<button
								type="button"
								onClick={() => window.location.reload()}
								className="btn btn-main mt-4"
							>
								Reload
							</button>
						</div>
					)}

					{/* Empty */}
					{!isLoading && !error && entries.length === 0 && (
						<EmptyBox className="mt-10">No updates yet. Check back soon.</EmptyBox>
					)}

					{/* Entries */}
					{!isLoading && !error && entries.length > 0 && (
						/* Every release is a native <details>: the newest open, the rest
						   folded to their heading line (date, version, title) until tapped
						   (design polish item 22). All open, the page ran to about
						   23,000px on a phone. Native rather than state so the folded
						   text stays in the page for find-in-page and screen readers, and
						   the keyboard works with no code of ours. `open` is only ever the
						   initial value: it never changes for an entry, so React leaves
						   the reader's own toggling alone on later renders. */
						<div className="mt-8 space-y-3">
							{entries.map((entry, index) => (
								<motion.details key={entry.id} {...fadeUp} open={index === 0} className={card}>
									<summary className="flex cursor-pointer list-none items-start gap-3 p-5 [&::-webkit-details-marker]:hidden">
										<div className="min-w-0 flex-1">
											<div className="flex flex-wrap items-center gap-3">
												<time className="text-sm font-medium text-gray-400">
													{formatDate(entry.date)}
												</time>
												{entry.version && (
													<span className="tag tag-tint text-brand">
														{entry.version}
													</span>
												)}
											</div>
											<h2 className="card-heading mt-1">{entry.title}</h2>
										</div>
										<ChevronDown
											className="mt-1 h-5 w-5 shrink-0 text-gray-400 transition-transform group-open:rotate-180"
											aria-hidden="true"
										/>
									</summary>

									{entry.changes.length > 0 && (
										<ul className="-mt-2 space-y-2 px-5 pb-5">
											{entry.changes.map((change) => (
												<li key={change.id} className="flex items-start gap-2.5">
													<span
														className={`tag tag-tint mt-0.5 ${categoryStyles[change.category]}`}
													>
														{categoryLabel[change.category]}
													</span>
													<span className="leading-relaxed text-gray-300">{change.text}</span>
												</li>
											))}
										</ul>
									)}
								</motion.details>
							))}
						</div>
					)}
				</div>
			</main>
			<Footer />
			<FloatingBackToTop onClick={scrollToTop} visible={isAwayFromTop} column="48rem" />
		</div>
	)
}
