/**
 * "Post to gallery": the moment a person agrees to show their name, picture
 * and supporter tier beside a team. The dialog says exactly what will show,
 * and the box must be ticked: the API refuses a post without
 * `confirm_public_identity: true` (backend gallery.publish_team).
 *
 * A display name is required. Without one the dialog sends them to the
 * account page to set it, rather than posting a nameless team.
 *
 * Two texts, both optional: the caption (one line, on the feed's row) and
 * the strategy (up to 2,000 characters, only on the open post).
 *
 * Posting again for the same event replaces the earlier post: same link,
 * same comments, same votes (backend gallery.publish_team). The dialog says so
 * when it applies. Re-posting the team that is already up starts from its current
 * words, waiting for them to load, so updating the cards can't wipe a long
 * strategy by accident.
 *
 * After a Champions Meeting's Finals, a third box shows the player's win on the
 * post, when the team posted is the one that won it (utils/galleryWin.ts). It
 * starts ticked only when their post for the event already shows a win, since
 * CM Runs are private until the player says otherwise. A box of its own does the
 * same for win rates, from the first race logged with the team posted.
 *
 * "Show parents" is there when an uma on the team has any. It starts the way the
 * event's post has it, so unticked on a first one: a parent may be borrowed, and her
 * sparks are close to a fingerprint (notes/pvp-parents-plan.md). The request says
 * yes or no; what a post says about them is the server's (backend gallery_parents.py).
 *
 * A refusal (a blocked word in the caption, say) shows inside the dialog,
 * next to what caused it: toasts sit below a modal dialog (GalleryModal).
 * When the API names the box (`field`), that box is marked too.
 * The post goes into the gallery's cache, and the feeds are refetched
 * (rememberPublished), so the Gallery tab shows it without a reload.
 */

import { useId, useState } from "react"
import { Link } from "react-router-dom"
import { Loader2 } from "lucide-react"
import { toast } from "sonner"
import { useQueryClient } from "@tanstack/react-query"
import { GalleryModal } from "./GalleryModal"
import { FIELD, PRIMARY_BUTTON, SECONDARY_BUTTON } from "./galleryStyles"
import { pvpTeamPublish, refusal } from "../../../services/galleryFetchCalls"
import { rememberPublished, useGalleryPost, useMyTeamPost } from "../../../services/galleryQueries"
import { useFinalsWin } from "../../../hooks/useFinalsWin"
import { offersWinRates, shownWin, winPlace } from "../../../utils/galleryWin"
import { sameUmasAndStyles } from "../../../utils/pvpRuns"
import { refForRaceEvent } from "../../../utils/pvpEvent"
import { splitOutfit } from "../../../utils/umaName"
import { GALLERY_CAPTION_MAX, GALLERY_STRATEGY_MAX, type GalleryPost } from "../../../types/gallery"
import type { RaceEvent } from "../../../types"
import type { CatalogueUma, PvpTeamMember } from "../../../types/pvpTeam"

const FAILED = "Your team couldn't be posted. Try again in a moment."

interface PublishProps {
	teamId: number
	event: RaceEvent
	/** The team as it will be posted. */
	members: PvpTeamMember[]
	umasById: Map<number, Pick<CatalogueUma, "name">>
	/** Whether any of them has a parent to show (utils/pvpTeams.ts hasParents). */
	parents: boolean
	/** The account's display name, "" when unset. */
	displayName: string
	/** This event already has the person's post: posting replaces it. */
	replacing: boolean
	onPosted: (post: GalleryPost) => void
	onClose: () => void
}

export function PublishDialog({ ownPost = null, ...props }: PublishProps & {
	/** This team's own post, when it is the one that's up: the form starts from its words. */
	ownPost?: string | null
}) {
	const { displayName, replacing, onClose, event, parents } = props
	const existing = useGalleryPost(ownPost)
	const ref = refForRaceEvent(event)
	// The event's post whichever team it came from, for what it may show. If
	// your posts don't load, this team's own post still says (below).
	const standing = useMyTeamPost(ref, displayName !== "" && (ref.kind === "cm" || parents))
	// A disabled query also reads as pending, hence the ownPost check. A post
	// that doesn't load (taken down meanwhile) just means blank boxes.
	const loading = (ownPost !== null && existing.isPending) || standing.isPending

	return (
		<GalleryModal title={replacing ? "Update your post" : "Post this team to the gallery"} onClose={onClose}>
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
			) : loading ? (
				<div className="flex items-center justify-center gap-2 p-6 text-sm text-gray-400" role="status">
					<Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
					Loading your post…
				</div>
			) : (
				<PublishForm {...props} initial={existing.data} standing={standing.post ?? existing.data ?? null} />
			)}
		</GalleryModal>
	)
}

function PublishForm({ teamId, event, members, umasById, parents, displayName, replacing, onPosted, onClose, initial, standing }: PublishProps & {
	/** The post being updated, when it is this team's: its words fill the boxes. */
	initial: GalleryPost | undefined
	/** The event's post that is up, whichever team it came from. */
	standing: GalleryPost | null
}) {
	const [caption, setCaption] = useState(initial?.caption ?? "")
	const [strategy, setStrategy] = useState(initial?.strategy ?? "")
	const [agreed, setAgreed] = useState(false)
	// The win this team could show. While the runs are loading, or didn't load,
	// the one already on the post stands in, so an update can't drop it unasked.
	const finals = useFinalsWin(event, true)
	const logged = finals.known ? finals.win : shownWin(standing)
	const win = logged && sameUmasAndStyles(members, logged.lineup) ? logged : null
	const [winTick, setWinTick] = useState<boolean | null>(null)
	const showWin = win !== null && (winTick ?? Boolean(standing?.win))
	const ratesOffered = offersWinRates(members, finals.runs, standing)
	const [ratesTick, setRatesTick] = useState<boolean | null>(null)
	const showRates = ratesOffered && (ratesTick ?? Boolean(standing?.win_rates))
	const [parentsTick, setParentsTick] = useState(standing?.team.some((member) => member.parents?.length) ?? false)
	const [sending, setSending] = useState(false)
	const [error, setError] = useState<{ text: string; field: string | null } | null>(null)
	const errorId = useId()
	const queryClient = useQueryClient()

	/** Marks the box a refusal named, and points it at the message. */
	const faultProps = (field: string) =>
		error?.field === field ? { "aria-invalid": true, "aria-describedby": errorId } : {}

	const send = async () => {
		setSending(true)
		setError(null)
		try {
			const response = await pvpTeamPublish(teamId, caption.trim(), strategy.trim(), {
				show_win: showWin,
				show_win_rates: showRates,
				show_parents: parents && parentsTick,
			})
			if (response.ok) {
				const post = (await response.json()) as GalleryPost
				rememberPublished(queryClient, post)
				onPosted(post)
				onClose()
				// After the close, so it is not hidden under the dialog.
				toast.success(replacing ? "Your post is updated." : "Your team is in the gallery.")
				return
			}
			setError(await refusal(response, FAILED))
		} catch {
			setError({ text: FAILED, field: null })
		} finally {
			setSending(false)
		}
	}

	return (
		<form
			className="flex flex-col gap-4 text-sm text-gray-300"
			onSubmit={(submit) => {
				submit.preventDefault()
				void send()
			}}
		>
			<p>
				Everyone who opens the gallery will see this team with your display name,{" "}
				<span className="font-semibold text-gray-100">{displayName}</span>, your favorite uma picture and,
				if you support us on Patreon, your tier. Your name opens your profile card, with your favorites
				and other teams. You can take it down any time.
			</p>
			{replacing && (
				<p className="rounded-lg border border-gray-600 bg-gray-900/60 p-3">
					You already have a post for this event, and this replaces it. The link, comments and votes stay.
				</p>
			)}
			<label className="flex flex-col gap-1">
				Caption (optional)
				<input
					type="text"
					value={caption}
					maxLength={GALLERY_CAPTION_MAX}
					onChange={(change) => setCaption(change.target.value)}
					placeholder="Runaway blocker and two pace"
					className={`${FIELD} aria-invalid:border-highlight`}
					{...faultProps("caption")}
				/>
				<span className="text-xs text-gray-500">
					{caption.length}/{GALLERY_CAPTION_MAX}. Shows in the gallery list. No links.
				</span>
			</label>
			<label className="flex flex-col gap-1">
				Strategy (optional)
				<textarea
					value={strategy}
					maxLength={GALLERY_STRATEGY_MAX}
					rows={6}
					onChange={(change) => setStrategy(change.target.value)}
					placeholder="Why these three, what each deck is for, how it did in your rounds"
					className={`${FIELD} resize-y aria-invalid:border-highlight`}
					{...faultProps("strategy")}
				/>
				<span className="text-xs text-gray-500">
					{strategy.length}/{GALLERY_STRATEGY_MAX}. Shows when someone opens your team. No links.
				</span>
			</label>
			{win && (
				<label className="flex cursor-pointer items-start gap-2 text-gray-100">
					<input
						type="checkbox"
						checked={showWin}
						onChange={(change) => setWinTick(change.target.checked)}
						className="mt-0.5 accent-brand"
					/>
					Show that {splitOutfit(umasById.get(win.uma)?.name ?? "Unknown uma").base} won {winPlace(win.group)}
				</label>
			)}
			{ratesOffered && (
				<label className="flex cursor-pointer items-start gap-2 text-gray-100">
					<input
						type="checkbox"
						checked={showRates}
						onChange={(change) => setRatesTick(change.target.checked)}
						className="mt-0.5 accent-brand"
					/>
					Show win rates
				</label>
			)}
			{parents && (
				<label className="flex cursor-pointer items-start gap-2 text-gray-100" title="Your umas' parents and grandparents, with their sparks">
					<input
						type="checkbox"
						checked={parentsTick}
						onChange={(change) => setParentsTick(change.target.checked)}
						className="mt-0.5 accent-brand"
					/>
					Show parents
				</label>
			)}
			<label className="flex cursor-pointer items-start gap-2 text-gray-100">
				<input
					type="checkbox"
					checked={agreed}
					onChange={(change) => setAgreed(change.target.checked)}
					className="mt-0.5 accent-brand"
				/>
				Show my name, picture and tier with this team
			</label>
			<p className="text-xs text-gray-500">
				You can hide your tier on your{" "}
				<Link to="/account" className="text-brand hover:text-brand/75">
					account page
				</Link>
				. Please keep to the{" "}
				<Link to="/terms" className="text-brand hover:text-brand/75">
					posting rules
				</Link>
				.
			</p>
			{error && (
				<p id={errorId} className="rounded-lg border border-highlight/50 bg-highlight/10 p-3 text-gray-100" role="alert">
					{error.text}
				</p>
			)}
			<div className="flex justify-end gap-2">
				<button type="button" onClick={onClose} className={SECONDARY_BUTTON}>
					Cancel
				</button>
				<button type="submit" disabled={!agreed || sending} className={PRIMARY_BUTTON}>
					{sending && <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />}
					{replacing ? "Update post" : "Post team"}
				</button>
			</div>
		</form>
	)
}
