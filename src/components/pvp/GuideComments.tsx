/**
 * One section's comments on a PvP guide (the team, 2026-10-21: "each section
 * (styles) should have different comment section", for questions and
 * feedback). A section is "" for the whole guide, or a running style.
 *
 * Folded until opened, showing its count from the guide (`comment_counts`), so
 * a long thread never pushes the decks down and nothing is fetched for a
 * section nobody opens. Open, it is the gallery's own thread
 * (GalleryComments with a guideThread source): the same replies, edits,
 * reports and thumbs-up as a team's comments, and the same rule for what of
 * the commenter is public (their display name and picture, beside it).
 *
 * A LINK TO A COMMENT opens the one section it is in (hooks/useCommentArrival.ts).
 * The address says which: `?style=pace` with `?comment=` is Pace's thread, and
 * no style is the whole guide's, whatever tab the reader was last on.
 */

import { Suspense, lazy, useState } from "react"
import { useSearchParams } from "react-router-dom"
import { ChevronDown, Loader2, MessageSquare } from "lucide-react"
import { loadGalleryComments } from "./gallery/loadGallery"
import { useIsCommunityGuide } from "./communityGuideContext"
import { useLinkedComment, type LinkedComment } from "../../hooks/useCommentArrival"
import { guideCommentCount, guideRef, guideThread } from "../../services/guideComments"
import { PVP_STYLE_PARAM, stylesWithContent } from "../../utils/pvpGuide"
import type { PvpGuide } from "../../types/pvpGuide"

/** `className` sets the frame: a rule above it by default, under a style's pane. */
// The thread is a chunk of its own (gallery/loadGallery.ts), fetched the
// first time a section is opened.
const GalleryComments = lazy(() => loadGalleryComments().then((module) => ({ default: module.GalleryComments })))

/** The comment the address asks for when it is in this section, else null. */
function useLinkedHere(guide: PvpGuide, section: string): LinkedComment | null {
	const linked = useLinkedComment()
	const [params] = useSearchParams()
	const style = params.get(PVP_STYLE_PARAM) ?? ""
	// A style the guide has since dropped has no tab, so no thread on the page
	// to open: the whole guide's stands in for it.
	const meant = stylesWithContent(guide).some((shown) => shown === style) ? style : ""
	return meant === section ? linked : null
}

export function GuideComments({ guide, section, label, placeholder, className = "border-t border-gray-700/70 pt-3" }: {
	guide: PvpGuide
	section: string
	/**
	 * Which thread, on its button ("Comments on Pace"): on a phone the style's
	 * thread and the whole guide's sit one after the other, and two bare
	 * "Comments (0)" and "Comments (7)" did not say which was which (2026-10-24).
	 */
	label: string
	placeholder: string
	className?: string
}) {
	const [open, setOpen] = useState(false)
	const linked = useLinkedHere(guide, section)
	// Unfolded once per arrival, while rendering so it is never seen shut; the
	// button folds it again like any other.
	const [openedFor, setOpenedFor] = useState<string | null>(null)
	if (linked && linked.key !== openedFor) {
		setOpenedFor(linked.key)
		setOpen(true)
	}
	const community = useIsCommunityGuide()
	const count = guideCommentCount(guide, section)
	// A community guide's thread is its post's, drawn once under the guide.
	if (community) return null
	return (
		<section aria-label={label} className={className}>
			<button
				type="button"
				aria-expanded={open}
				onClick={() => setOpen(!open)}
				className="flex items-center gap-1.5 text-sm font-semibold text-gray-300 transition hover:text-gray-100"
			>
				<MessageSquare className="h-4 w-4" aria-hidden="true" />
				{label} ({count})
				<ChevronDown className={`h-4 w-4 transition-transform ${open ? "rotate-180" : ""}`} aria-hidden="true" />
			</button>
			{open && (
				<div className="mt-3">
					<Suspense
						fallback={
							<p className="flex items-center gap-2 text-sm text-gray-400" role="status">
								<Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
								Loading comments…
							</p>
						}
					>
						<GalleryComments source={guideThread(guideRef(guide), section)} linked={linked} heading={false} placeholder={placeholder} />
					</Suspense>
				</div>
			)}
		</section>
	)
}
