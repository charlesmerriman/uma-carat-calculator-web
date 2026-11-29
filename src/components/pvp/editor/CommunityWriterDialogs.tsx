/**
 * The writer's dialogs (community guides, notes/community-guides-plan.md):
 * posting, starting over, taking the post down and deleting the guide. Each
 * is a GalleryModal, so a refusal shows inside the box (toasts sit below a
 * modal dialog), and each confirms before anything leaves the page.
 */

import { useId, useState } from "react"
import { Link } from "react-router-dom"
import { Loader2 } from "lucide-react"
import { GalleryModal } from "../gallery/GalleryModal"
import { DANGER_BUTTON, PRIMARY_BUTTON, SECONDARY_BUTTON } from "../gallery/galleryStyles"
import type { MyGuideRow } from "../../../types/guideDocument"

/** A refusal shown in a dialog, by the action that answers it. */
type Send = () => Promise<string | null>

function useSend(send: Send, onDone: () => void) {
	const [sending, setSending] = useState(false)
	const [problem, setProblem] = useState<string | null>(null)
	const run = async () => {
		setSending(true)
		setProblem(null)
		const refused = await send()
		setSending(false)
		if (refused) setProblem(refused)
		else onDone()
	}
	return { sending, problem, run }
}

function Problem({ text, id }: { text: string | null; id?: string }) {
	if (!text) return null
	return (
		<p id={id} className="rounded-lg border border-highlight/50 bg-highlight/10 p-3 text-gray-100" role="alert">
			{text}
		</p>
	)
}

/**
 * "Post my guide" / "Update my post": the moment a writer agrees to show
 * their name beside the guide, the gallery's own agreement (the API refuses a
 * post without `confirm_public_identity: true`). A display name comes first,
 * as for a team.
 */
export function PostGuideDialog({ displayName, title, posted, onPost, onClose }: {
	/** The account's display name, "" when unset. */
	displayName: string
	title: string
	/** Already posted: this updates the post. */
	posted: boolean
	/** Saves, then posts; a refusal's text, or null once it is up. */
	onPost: Send
	onClose: () => void
}) {
	const [agreed, setAgreed] = useState(false)
	const { sending, problem, run } = useSend(onPost, onClose)
	const problemId = useId()
	return (
		<GalleryModal title={posted ? "Update your post" : "Post your guide"} onClose={onClose}>
			{!displayName ? (
				<div className="flex flex-col gap-4 text-sm text-gray-300">
					<p>A post shows your display name, and you haven't set one yet.</p>
					<div className="flex justify-end gap-2">
						<button type="button" onClick={onClose} className={SECONDARY_BUTTON}>
							Not now
						</button>
						<Link to="/account" className={PRIMARY_BUTTON}>
							Set a display name
						</Link>
					</div>
				</div>
			) : (
				<form
					className="flex flex-col gap-4 text-sm text-gray-300"
					onSubmit={(submit) => {
						submit.preventDefault()
						void run()
					}}
				>
					{!title.trim() && <Problem text="Give your guide a title first. It's the box at the top of the editor." />}
					{posted ? (
						<p>
							Your post takes this version of the guide. The link, votes and comments stay, and the post reads
							"edited".
						</p>
					) : (
						<p>
							Everyone who reads the community guides will see this guide with your display name,{" "}
							<span className="font-semibold text-gray-100">{displayName}</span>, your favorite uma picture and,
							if you support us on Patreon, your tier. You can take it down any time, and keep editing your copy
							after it's up.
						</p>
					)}
					{!posted && (
						<label className="flex cursor-pointer items-start gap-2 text-gray-100">
							<input type="checkbox" checked={agreed} onChange={(change) => setAgreed(change.target.checked)} className="mt-1 accent-brand" />
							Show my name and picture with this guide
						</label>
					)}
					<Problem text={problem} id={problemId} />
					<div className="flex justify-end gap-2">
						<button type="button" onClick={onClose} className={SECONDARY_BUTTON}>
							Cancel
						</button>
						<button type="submit" disabled={sending || !title.trim() || (!posted && !agreed)} className={PRIMARY_BUTTON}>
							{sending && <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />}
							{posted ? "Update my post" : "Post my guide"}
						</button>
					</div>
				</form>
			)}
		</GalleryModal>
	)
}

/** Start over from the site's guide or another of mine: the document is replaced (undo can't bring it back). */
export function StartOverDialog({ hasSiteGuide, guides, onStart, onClose }: {
	hasSiteGuide: boolean
	/** The writer's OTHER guides for the event. */
	guides: MyGuideRow[]
	onStart: (start: "official" | number) => Promise<string | null>
	onClose: () => void
}) {
	const [start, setStart] = useState<"official" | number | null>(hasSiteGuide ? "official" : (guides[0]?.id ?? null))
	const { sending, problem, run } = useSend(() => (start === null ? Promise.resolve(null) : onStart(start)), onClose)
	const choice = (value: "official" | number, label: string) => (
		<label key={String(value)} className="flex cursor-pointer items-center gap-2 text-gray-100">
			<input type="radio" name="start-over" checked={start === value} onChange={() => setStart(value)} className="accent-brand" />
			{label}
		</label>
	)
	return (
		<GalleryModal title="Start over" onClose={onClose}>
			<form
				className="flex flex-col gap-4 text-sm text-gray-300"
				onSubmit={(submit) => {
					submit.preventDefault()
					void run()
				}}
			>
				<p>Everything in this guide is replaced by a copy of the one you pick. Your title stays, and so does your post until you update it.</p>
				<fieldset className="flex flex-col gap-2">
					<legend className="mb-1">Copy from</legend>
					{hasSiteGuide && choice("official", "The site's guide")}
					{guides.map((guide) => choice(guide.id, `My guide: ${guide.title || "Untitled guide"}`))}
				</fieldset>
				<Problem text={problem} />
				<div className="flex justify-end gap-2">
					<button type="button" onClick={onClose} className={SECONDARY_BUTTON}>
						Cancel
					</button>
					<button type="submit" disabled={sending || start === null} className={DANGER_BUTTON}>
						Replace my guide
					</button>
				</div>
			</form>
		</GalleryModal>
	)
}

/** Take my post down, or delete the guide: one question, one red button. */
export function ConfirmDialog({ title, body, confirm, onConfirm, onClose }: {
	title: string
	body: string
	confirm: string
	onConfirm: Send
	onClose: () => void
}) {
	const { sending, problem, run } = useSend(onConfirm, onClose)
	return (
		<GalleryModal title={title} onClose={onClose}>
			<div className="flex flex-col gap-4 text-sm text-gray-300">
				<p>{body}</p>
				<Problem text={problem} />
				<div className="flex justify-end gap-2">
					<button type="button" onClick={onClose} className={SECONDARY_BUTTON}>
						Keep it
					</button>
					<button type="button" disabled={sending} onClick={() => void run()} className={DANGER_BUTTON}>
						{confirm}
					</button>
				</div>
			</div>
		</GalleryModal>
	)
}
