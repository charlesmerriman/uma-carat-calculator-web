/**
 * The writer's bar on the event's community guides (notes/community-guides-plan.md):
 * "Write a guide" until they have one, then "My guides", their working copies
 * for this event (posted or not), with Edit on each and "Write another" until
 * the cap (5 per event, the owner's 2026-11-27 call). Starting asks where
 * from: empty, the event's site guide (the team's "copy from my guides") while it
 * is Public, or another of their own for the event.
 *
 * Anyone may write since 2026-12-01; a guest gets the same bar, and its button
 * asks them to sign in.
 */

import { useId, useState } from "react"
import { useQueryClient } from "@tanstack/react-query"
import { Loader2, PenLine } from "lucide-react"
import { GalleryModal } from "../gallery/GalleryModal"
import { FIELD, PRIMARY_BUTTON, SECONDARY_BUTTON } from "../gallery/galleryStyles"
import { SavedLink } from "../gallery/GalleryBits"
import { forgetMyGuides, useMyGuides } from "../../../services/communityGuideQueries"
import { useAccount } from "../../../services/AuthContext"
import { useSignInPrompt } from "../../../hooks/useSignInPrompt"
import { canStartFromSiteGuide } from "../../../hooks/usePvpAccess"
import { refusalText } from "../../../services/galleryFetchCalls"
import { myGuideCreate, type GuideStart } from "../../../services/guideGalleryFetchCalls"
import { formatDate } from "../../../utils/dateFormat"
import { refForRaceEvent } from "../../../utils/pvpEvent"
import type { RaceEvent } from "../../../types"
import type { CommunityGuideDocument, MyGuideRow } from "../../../types/guideDocument"

const BAR = "flex flex-wrap items-center gap-2 rounded-xl border border-gray-700 bg-gray-900/40 px-3 py-2 text-sm text-gray-300"
const BUTTON =
	"flex items-center gap-1.5 rounded-md border border-gray-600 px-3 py-1.5 text-sm font-medium text-gray-100 transition hover:border-brand hover:text-brand"
const TITLE_MAX = 140

export function MyGuides({ event, onOpenDraft }: { event: RaceEvent; onOpenDraft: (guideId: number) => void }) {
	const { isLoggedIn } = useAccount()
	if (!isLoggedIn) return <GuestInvite event={event} />
	return <WriterBar event={event} onOpenDraft={onOpenDraft} />
}

/** A guest's bar: the same line, and the button asks them to sign in. */
function GuestInvite({ event }: { event: RaceEvent }) {
	const { prompt } = useSignInPrompt()
	return (
		<div className={BAR}>
			<span className="min-w-0 flex-1">Got your own build for {event.name}?</span>
			<button type="button" className={`${BUTTON} ml-auto`} onClick={() => prompt("Sign in to write a guide.")}>
				<PenLine className="h-4 w-4" aria-hidden="true" />
				Write a guide
			</button>
		</div>
	)
}

function WriterBar({ event, onOpenDraft }: { event: RaceEvent; onOpenDraft: (guideId: number) => void }) {
	const ref = refForRaceEvent(event)
	const mine = useMyGuides(ref)
	const [starting, setStarting] = useState(false)
	if (!mine.data || !mine.data.can_write) return null
	const { guides, cap } = mine.data
	const start = (
		<button type="button" className={`${BUTTON} ml-auto`} onClick={() => setStarting(true)}>
			<PenLine className="h-4 w-4" aria-hidden="true" />
			{guides.length === 0 ? "Write a guide" : "Write another"}
		</button>
	)
	return (
		<>
			{guides.length === 0 ? (
				<div className={BAR}>
					<span className="min-w-0 flex-1">Got your own build for {event.name}?</span>
					{start}
					<SavedLink className={BUTTON} />
				</div>
			) : (
				<section className="rounded-xl border border-gray-700 bg-gray-900/40 px-3 py-2 text-sm text-gray-300" aria-label="My guides">
					<div className="flex flex-wrap items-center gap-x-2.5 gap-y-1 pb-2">
						<h3 className="text-sm font-semibold text-gray-100">My guides</h3>
						<span className="text-xs tabular-nums text-gray-400">
							{guides.length} of {cap}
						</span>
						{guides.length < cap && start}
						<SavedLink className={guides.length < cap ? BUTTON : `${BUTTON} ml-auto`} />
					</div>
					<ul>
						{guides.map((guide) => (
							<MyGuideLine key={guide.id} guide={guide} onEdit={() => onOpenDraft(guide.id)} />
						))}
					</ul>
				</section>
			)}
			{starting && (
				<StartDialog
					event={event}
					guides={guides}
					onStarted={(guideId) => {
						setStarting(false)
						onOpenDraft(guideId)
					}}
					onClose={() => setStarting(false)}
				/>
			)}
		</>
	)
}

function MyGuideLine({ guide, onEdit }: { guide: MyGuideRow; onEdit: () => void }) {
	const status = guide.post ? (guide.changed_since_posted ? "Posted, edited since" : "Posted") : "Not posted"
	return (
		<li className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-x-3 gap-y-1 border-t border-gray-700/70 py-2 sm:grid-cols-[minmax(0,1fr)_10rem_8.5rem_auto]">
			<span className="truncate font-semibold text-gray-100">{guide.title || "Untitled guide"}</span>
			<span className="order-3 sm:order-none">
				<span
					className={`inline-flex rounded-full border px-2.5 py-0.5 text-xs font-semibold ${
						guide.post ? "border-brand/50 bg-brand/10 text-brand" : "border-gray-600 text-gray-300"
					}`}
				>
					{status}
				</span>
			</span>
			<span className="order-4 text-xs text-gray-400 sm:order-none">Saved {formatDate(guide.updated_at)}</span>
			<button type="button" className={`${BUTTON} justify-self-end`} onClick={onEdit}>
				<PenLine className="h-4 w-4" aria-hidden="true" />
				Edit
			</button>
		</li>
	)
}

function StartDialog({ event, guides, onStarted, onClose }: {
	event: RaceEvent
	guides: MyGuideRow[]
	onStarted: (guideId: number) => void
	onClose: () => void
}) {
	const ref = refForRaceEvent(event)
	const queryClient = useQueryClient()
	const titleId = useId()
	const [title, setTitle] = useState("")
	// The site's guide first when it may be copied: it is what most writers
	// build from (the team, 2026-11-27).
	const fromSite = canStartFromSiteGuide(event)
	const [start, setStart] = useState<GuideStart>(fromSite ? "official" : "empty")
	const [sending, setSending] = useState(false)
	const [problem, setProblem] = useState<string | null>(null)

	const send = async () => {
		setSending(true)
		setProblem(null)
		try {
			const response = await myGuideCreate(ref, start, title.trim())
			if (response.status === 201) {
				const created = (await response.json()) as CommunityGuideDocument
				forgetMyGuides(queryClient, ref)
				onStarted(created.id)
				return
			}
			setProblem(await refusalText(response, "The guide couldn't be started. Try again in a moment."))
		} catch {
			setProblem("The guide couldn't be started. Try again in a moment.")
		} finally {
			setSending(false)
		}
	}

	const choice = (value: GuideStart, label: string, hint: string) => (
		<label className="flex cursor-pointer items-start gap-2 text-gray-100">
			<input type="radio" name="start" checked={start === value} onChange={() => setStart(value)} className="mt-1 accent-brand" />
			<span>
				{label}
				<span className="block text-xs text-gray-400">{hint}</span>
			</span>
		</label>
	)

	return (
		<GalleryModal title="Write a guide" onClose={onClose}>
			<form
				className="flex flex-col gap-4 text-sm text-gray-300"
				onSubmit={(submit) => {
					submit.preventDefault()
					void send()
				}}
			>
				<div className="flex flex-col gap-1">
					<label htmlFor={titleId}>Title</label>
					<input
						id={titleId}
						type="text"
						value={title}
						maxLength={TITLE_MAX}
						onChange={(change) => setTitle(change.target.value)}
						placeholder="Front runner line with a Blaze blocker"
						aria-describedby={`${titleId}-hint`}
						className={FIELD}
					/>
					<span id={`${titleId}-hint`} className="text-xs text-gray-500">You can change it later. It shows on the list once you post.</span>
				</div>
				<fieldset className="flex flex-col gap-2">
					<legend className="mb-1">Start from</legend>
					{fromSite && choice("official", "The site's guide", "A copy of this event's guide to build on.")}
					{choice("empty", "Nothing", "Every section empty.")}
					{guides.map((guide) =>
						choice(guide.id, `My guide: ${guide.title || "Untitled guide"}`, "A copy of one you already wrote for this event.")
					)}
				</fieldset>
				{problem && (
					<p className="rounded-lg border border-highlight/50 bg-highlight/10 p-3 text-gray-100" role="alert">
						{problem}
					</p>
				)}
				<div className="flex justify-end gap-2">
					<button type="button" onClick={onClose} className={SECONDARY_BUTTON}>
						Cancel
					</button>
					<button type="submit" disabled={sending} className={PRIMARY_BUTTON}>
						{sending && <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />}
						Start writing
					</button>
				</div>
			</form>
		</GalleryModal>
	)
}
