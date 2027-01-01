import type React from "react"
import { useEffect, useState } from "react"
import { useLocation } from "react-router-dom"
import { ChevronDown, Link2 } from "lucide-react"
import { toast } from "sonner"
import { OguriLoading } from "../OguriLoading"
import { Navbar } from "../navbar/Navbar"
import { Footer } from "../footer/Footer"
import { useOguriLeaves } from "../../hooks/useOguriLeaves"
import { ChangelogNotes } from "./ChangelogNotes"
import { EmptyBox } from "../EmptyBox"
import { askForFold, pressDetails } from "../foldCode"
import { changelogFetch } from "../../services/changelogFetchCalls"
import { scrollBehavior } from "../../services/motionStore"
import { takeNewEntryIds } from "../../utils/changelogSeen"
import { formatDate } from "../../utils/dateFormat"
import type { ChangeCategory, ChangelogEntry } from "../../types"
import { useDocumentMeta } from "../../hooks/useDocumentMeta"
import { useBackToTop } from "../../hooks/useBackToTop"
import { FloatingBackToTop } from "../BackToTop"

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

/** The entry a #fragment names, or undefined. */
function entryNamedBy(hash: string, entries: ChangelogEntry[]) {
	if (hash.length < 2) return undefined
	try {
		const anchor = decodeURIComponent(hash.slice(1))
		return entries.find((entry) => entry.anchor === anchor)
	} catch {
		// A stray % in the address: no entry's link looks like that.
		return undefined
	}
}

const elementId = (entry: ChangelogEntry) => `entry-${entry.id}`

/** A refused clipboard shows the link in a toast to copy by hand, as the FAQ's button does. */
async function copyLink(entry: ChangelogEntry) {
	const url = `${window.location.origin}/changelog#${encodeURIComponent(entry.anchor)}`
	try {
		await navigator.clipboard.writeText(url)
		toast.success("Link copied.")
	} catch {
		toast(url)
	}
}

/**
 * Public Changelog page (route: /changelog).
 *
 * Fetches patch notes standalone (no CalculatorProvider) and renders them as a
 * newest-first list of dated cards. An entry is free text (ChangelogNotes); one
 * from before 2026-12-31 is a list of lines, each with its label.
 */
export const Changelog: React.FC = () => {
	useDocumentMeta("Changelog", "Recent updates to the Uma Musume Carat Calculator: new banners, corrected event data and calculator changes.")

	const { topRef, isAwayFromTop, scrollToTop } = useBackToTop()

	const location = useLocation()

	const [entries, setEntries] = useState<ChangelogEntry[]>([])
	// Both worked out once, as the entries land, and set with them: nothing is
	// drawn before then, so no tag appears late and nothing unfolds by itself.
	const [newIds, setNewIds] = useState<ReadonlySet<number>>(new Set())
	const [openIds, setOpenIds] = useState<ReadonlySet<number>>(new Set())
	const [isLoading, setIsLoading] = useState(true)
	const [error, setError] = useState(false)
	const oguri = useOguriLeaves("changelog", !isLoading && !error)

	useEffect(() => {
		const controller = new AbortController()

		async function load() {
			try {
				const res = await changelogFetch(controller.signal)
				if (!res.ok) throw new Error(`Changelog fetch failed: ${res.status}`)
				const data = (await res.json()) as ChangelogEntry[]
				const newOnes = takeNewEntryIds(data.map((entry) => entry.id))
				// The entry the address names, or the newest one, and all the new ones.
				const first = entryNamedBy(window.location.hash, data) ?? data[0]
				setNewIds(newOnes)
				setOpenIds(new Set(first ? [first.id, ...newOnes] : []))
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

	// Go to the entry the address names, once it exists, and again when the bell
	// sends someone who is already here to one, the same one included (so the
	// whole location, not its hash). Opened by hand: it may have been folded since.
	useEffect(askForFold, [])
	useEffect(() => {
		const entry = entryNamedBy(location.hash, entries)
		const card = entry && document.getElementById(elementId(entry))
		if (!(card instanceof HTMLDetailsElement)) return
		card.open = true
		card.scrollIntoView({ behavior: scrollBehavior(), block: "start" })
	}, [location, entries])

	const newOnes = entries.filter((entry) => newIds.has(entry.id))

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
						<OguriLoading in="page" ref={oguri}>Loading the changelog…</OguriLoading>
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
						/* Every release is a native <details>: the newest open, with any
						   that came out since the last visit and the one a link names,
						   the rest folded to their heading line (date, version, title) until tapped
						   (design polish item 22). All open, the page ran to about
						   23,000px on a phone. Native rather than state so the folded
						   text stays in the page for find-in-page and screen readers, and
						   the keyboard works with no code of ours. `open` is only ever the
						   initial value: it never changes for an entry, so React leaves
						   the reader's own toggling alone on later renders. */
						<div className="mt-8 space-y-3">
							{entries.map((entry) => (
								<details
									key={entry.id}
									id={elementId(entry)}
									open={openIds.has(entry.id)}
									className={`${card} relative scroll-mt-6`}
								>
									<summary onClick={pressDetails} className="flex cursor-pointer list-none items-start gap-3 p-5 [&::-webkit-details-marker]:hidden">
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
												{newIds.has(entry.id) && (
													// The one thing on the page that moves: one tag after another, once the entries are there.
													<span
														className="new-tag tag tag-tint text-status-running"
														style={{ "--turn": Math.min(newOnes.indexOf(entry), 7) } as React.CSSProperties}
													>
														New
													</span>
												)}
											</div>
											{/* A size up from .card-heading: the entry's own headings are that. */}
											<h2 className="card-heading mt-1 text-lg">{entry.title}</h2>
										</div>
										<ChevronDown
											className="mt-1 h-5 w-5 shrink-0 text-gray-400 fold-arrow"
											aria-hidden="true"
										/>
									</summary>
									{/* Beside the arrow, but outside the summary: a button inside
									    one would fold the entry too. */}
									<button
										type="button"
										onClick={() => copyLink(entry)}
										aria-label={`Copy link to ${entry.title}`}
										className="btn btn-sm absolute top-4 right-13 hidden group-open:inline-flex"
									>
										<Link2 aria-hidden="true" />
										<span className="max-sm:hidden">Copy link</span>
									</button>

									{entry.notes && (
										<div data-fold-body="" className="-mt-2 px-5 pb-5">
											<ChangelogNotes notes={entry.notes} pictures={entry.pictures} />
										</div>
									)}

									{/* An entry from before the notes. The labels share a column, so
									    the words share an edge; as wide as "Changed", or wider in
									    a theme whose letters are. */}
									{!entry.notes && entry.changes.length > 0 && (
										<ul data-fold-body="" className="-mt-2 grid grid-cols-[minmax(4.125rem,max-content)_minmax(0,1fr)] gap-x-2.5 gap-y-2 px-5 pb-5">
											{entry.changes.map((change) => (
												<li key={change.id} className="col-span-2 grid grid-cols-subgrid items-start">
													<span
														className={`tag tag-tint mt-0.5 justify-self-start ${categoryStyles[change.category]}`}
													>
														{categoryLabel[change.category]}
													</span>
													<span className="leading-relaxed text-gray-300">{change.text}</span>
												</li>
											))}
										</ul>
									)}
								</details>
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
