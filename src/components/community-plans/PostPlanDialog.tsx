/**
 * "Share or post this plan": the moment a person decides who sees a plan
 * (notes/pull-plan-database-plan.md, PR 4; canvas r4-08). The PublishDialog
 * pattern, on GalleryModal, refusals shown inline.
 *
 * ONE ACTION, THREE LEVELS (notes/pull-plan-database-plan-3.md, 2026-12-01).
 * Sharing by link and posting to the Library are the same post at different
 * levels: Only me (a draft), Anyone with the link, In the Library. The choice
 * comes first, as bare labels; one line under it says what shows with the
 * plan, and only when the name does (owner: say a state once). A plan with
 * no post starts on "Anyone with the link", what people share most; a posted
 * plan starts on its post's level. The level is sent on every save, updates
 * included, because the server keeps a post's level only when none is named.
 *
 * WHAT IT ASKS, AND WHAT IT NEVER ASSUMES
 * ---------------------------------------
 *   Who can see it   the level, above
 *   Title            required for the Library only (an untitled post reads
 *                    "Pull plan, N banners"); the row's headline
 *   About this plan  optional, only on the opened post
 *   Yearly spend     optional, a number the author types, never worked out
 *                    from their purchases (utils/spendRange.ts)
 *   Sweat, Strategy  optional picks, the list's filters; every label from the
 *                    feed's `filters` block
 *   Range            shown, never asked: the server works it out from the
 *                    plan's last counted banner
 *   Include my selectors and packs / my notes / my income / my current
 *                    resources   An UPDATE starts with a box ticked for each part
 *                    the post shows today, and no other (owner, 2026-12-27:
 *                    unticked, an update took them off without a word). A NEW
 *                    post, "Post it as a new plan" included, starts with none:
 *                    showing them is the author's choice, never carried over from
 *                    a share link or another post. The first and the last are
 *                    there only when there is something to show, by the API's own
 *                    rules, and only on an API that knows them. With the first
 *                    ticked the notes box covers those campaigns' notes too, and
 *                    its label says so
 *   The agree box    their name, picture and tier show beside it; not for
 *                    "Only me", which shows nothing to anyone
 *
 * A link-only plan that is already posted shows its link with Copy link
 * above the buttons; a NEW one offers Copy link in the toast after saving.
 *
 * Updating keeps the link, the comments and the votes, and starts from the
 * post's current words (loaded first), so an update can't wipe a long
 * description. A posted plan also offers "Take it down".
 *
 * SEVERAL POSTS PER PLAN (owner, 2026-11-24). A posted plan asks first:
 * update that post (the default, and what the plan menu's "Posted" mark
 * points at), or post the plan again as a new one (`as_new`), which starts
 * from the same words so only what differs needs typing. "The post" here is
 * always the plan's NEWEST (`post_public_id`); an older one is taken down
 * from the account page's list.
 *
 * EDITING A POST FROM THE LIBRARY (`edit`: the Edit button on your own open
 * post, PlanPostBody; players' ask, 2026-12-27). The same form, for that one
 * post. Saving changes its words, picks and level and leaves the banners and
 * notes as they were posted (editPlanPost, a PATCH), so a typo can be fixed
 * without posting today's plan, and a post whose plan was deleted can still be
 * edited. "Bring in the latest banners" turns the save into the same update as
 * above, with its boxes. It is there only while `plan`, the plan whose newest
 * post this is, exists: that is the post the update would change.
 *
 * An update starts from today's plan, so what isn't ticked leaves the post:
 * untick a part the post shows and "On your post now" appears beside it.
 *
 * THE TICKS COME FROM A READ MADE FOR THIS OPENING, never from a cached copy of
 * the post: one from before another device took the income off would tick it, and
 * put it back in public. A read that failed ticks nothing.
 *
 * The send is CalculatorProvider.postPlan, which saves any pending edit
 * first: the post is a copy of the saved rows. A refused note names its
 * banner or campaign and shows beside the notes box. No display name yet: the same way
 * to set one the team dialog offers.
 */

import { useId, useState, type ChangeEvent } from "react"
import { Link, useNavigate } from "react-router-dom"
import { Loader2 } from "lucide-react"
import { toast } from "sonner"
import { useQueryClient } from "@tanstack/react-query"
import { useCalculatorData } from "../../services/CalculatorContext"
import { useAccount } from "../../services/AuthContext"
import { editPlanPost, failureText, rememberPublished, usePlanFeed, usePlanPost, useTakeDownPost } from "../../services/galleryQueries"
import {
	GALLERY_CAPTION_MAX,
	GALLERY_FEED_STEP,
	GALLERY_STRATEGY_MAX,
	NO_PLAN_FILTERS,
	type PlanFilterChoices,
	type PlanPost,
	type PlanStrategy,
	type PlanSticker,
	type PlanSweat,
	type PlanVisibility,
} from "../../types/gallery"
import type { Plan } from "../../types"
import { galleryShareUrl } from "../../services/galleryFetchCalls"
import { planPostHref } from "../../utils/galleryPost"
import { PLAN_LEVELS, showsName } from "../../utils/planPostLevel"
import { plural } from "../../utils/planTotals"
import { parseApiDate } from "../../utils/dateFormat"
import { planRange } from "../../utils/planRange"
import { postedCampaigns } from "../../utils/postedCampaigns"
import { heldItems } from "../../utils/postedResources"
import { typedSpend } from "../../utils/spendRange"
import { GalleryModal } from "../pvp/gallery/GalleryModal"
import { DANGER_BUTTON, FIELD, PRIMARY_BUTTON, SECONDARY_BUTTON } from "../pvp/gallery/galleryStyles"
import { SpendInput } from "./SpendInput"

const HEADING = "text-[11px] font-bold uppercase tracking-[0.08em] text-gray-400"

/** A new post's button says what it does at each level. */
const SUBMIT: Record<PlanVisibility, string> = {
	private: "Save draft",
	link: "Share by link",
	public: "Post to the Library",
}

type PostPlanDialogProps = { onClose: () => void } & (
	| { plan: Plan; edit?: undefined }
	/** Edit this post. `plan` is the plan whose newest post it is, or null: an older post, or its plan is gone. */
	| { plan: Plan | null; edit: PlanPost }
)

export function PostPlanDialog({ plan, edit, onClose }: PostPlanDialogProps) {
	const { account } = useAccount()
	const displayName = account?.display_name ?? ""
	const postId = edit ? edit.public_id : (plan.post_public_id ?? null)
	const existing = usePlanPost(postId, { fresh: true })
	// The same request the page's default list makes, so it is usually cached.
	const feed = usePlanFeed({ sort: "top", window: "week", filters: NO_PLAN_FILTERS, limit: GALLERY_FEED_STEP })
	const updating = postId !== null
	// Fetched for this opening, and once in, in: a later refetch must not take
	// the form away. A post that doesn't load (taken down meanwhile) just means
	// blank boxes.
	const loading = (updating && !existing.isFetchedAfterMount) || feed.isPending

	// Whether the API knows about posted selectors, and posted resources: every
	// row it sends says so. An older one would drop the tick without a word.
	const knows = (flag: "has_purchases" | "has_resources") => feed.data?.results.every((row) => row.plan[flag] !== undefined) ?? false

	return (
		<GalleryModal title={edit ? "Edit your post" : "Share or post this plan"} onClose={onClose}>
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
					Loading…
				</div>
			) : feed.isError || !feed.data ? (
				<p className="text-sm text-gray-300" role="alert">
					{failureText(feed.error, "The Pull Plan Library didn't load. Try again in a moment.")}
				</p>
			) : (
				<PostForm
					plan={plan}
					displayName={displayName}
					choices={feed.data.filters}
					purchasesKnown={knows("has_purchases")}
					resourcesKnown={knows("has_resources")}
					initial={existing.data ?? edit}
					onPost={existing.isError ? undefined : existing.data?.plan}
					editing={edit !== undefined}
					onClose={onClose}
				/>
			)}
		</GalleryModal>
	)
}

type PlanSummary = PlanPost["plan"]

/** The "Also show" boxes ticked for what `post` shows; none without one. Only a plain true counts: an older API leaves keys out. */
const boxesFor = (post: PlanSummary | undefined) => ({
	notes: post?.has_notes === true,
	income: post?.has_income === true,
	purchases: post?.has_purchases === true,
	resources: post?.has_resources === true,
})

/** Beside an unticked box whose part the post shows today: this update takes it off. */
function OnPostNow() {
	return <span className="ml-2 inline-block whitespace-nowrap rounded-full border border-gray-600 px-2 py-0.5 text-xs text-gray-300">On your post now</span>
}

function PostForm({ plan, displayName, choices, purchasesKnown, resourcesKnown, initial, onPost, editing, onClose }: {
	/** Null only when editing a post no plan can update. */
	plan: Plan | null
	displayName: string
	choices: PlanFilterChoices
	purchasesKnown: boolean
	resourcesKnown: boolean
	/** The post being updated: its words and picks fill the form. */
	initial: PlanPost | undefined
	/** What that post shows, as read for this opening: the boxes an update starts with. */
	onPost: PlanSummary | undefined
	/** Editing `initial` itself, from the Library. */
	editing: boolean
	onClose: () => void
}) {
	const {
		postPlan,
		forgetPlanPost,
		notePlanPostLevel,
		isPlanBusy,
		activePlanId,
		userPlannedBannerData,
		scenarioData,
		anniversaryEventData,
		stepUpBannerData,
		userPlannedPurchaseData,
		userStepUpSelectionData,
		userCampaignNoteData,
		userStatsData,
	} = useCalculatorData()
	const queryClient = useQueryClient()
	const navigate = useNavigate()
	const takeDown = useTakeDownPost()
	// An untitled post's `caption` is the readers' "Pull plan, N banners":
	// the author's box starts empty instead.
	const [caption, setCaption] = useState(initial?.untitled ? "" : (initial?.caption ?? ""))
	// An API from before the levels sends no `post_visibility` key at all (the
	// new one sends null for an unposted plan). Against it, every post is a
	// Library post whatever is picked, so the choice isn't offered: a "link"
	// would land in the Library under a "your link is ready" toast. Matters
	// until the api ships, e.g. a dev:live server on develop's web.
	const levelsKnown = editing || plan?.post_visibility !== undefined
	const postedLevel = editing ? initial?.visibility : plan?.post_visibility
	const [level, setLevel] = useState<PlanVisibility>(
		!levelsKnown ? "public" : editing || plan?.post_public_id != null ? (postedLevel ?? "public") : "link"
	)
	const [about, setAbout] = useState(initial?.strategy ?? "")
	const [spend, setSpend] = useState(initial?.yearly_spend != null ? String(initial.yearly_spend) : "")
	// An API older than the amounts would drop one without a word: no box.
	const spendKnown = choices.spend_stops !== undefined
	const [sweat, setSweat] = useState<PlanSweat | "">(initial?.sweat ?? "")
	const [sticker, setSticker] = useState<PlanSticker | "">(initial?.sticker ?? "")
	const [strategies, setStrategies] = useState<PlanStrategy[]>(initial?.strategies ?? [])
	// Every opening on a post is an update of it, until "Post it as a new plan": see the header.
	const [include, setInclude] = useState(() => boxesFor(onPost))
	const box = (part: keyof typeof include) => ({
		type: "checkbox",
		checked: include[part],
		onChange: (change: ChangeEvent<HTMLInputElement>) => setInclude({ ...include, [part]: change.target.checked }),
	})
	const [agreed, setAgreed] = useState(false)
	const [sending, setSending] = useState(false)
	const [confirmTakeDown, setConfirmTakeDown] = useState(false)
	const [error, setError] = useState<{ text: string; field: string | null } | null>(null)
	const errorId = useId()
	const [now] = useState(() => new Date())
	// The API's rule (plan_gallery.posted_purchases): something planned, or cards
	// picked for a step-up, in a campaign that hasn't ended. The purchases on
	// screen are the open plan's.
	const planOpen = plan !== null && plan.id === activePlanId
	const campaigns =
		purchasesKnown && planOpen
			? [
					...postedCampaigns(
						{ purchases: userPlannedPurchaseData, step_up_picks: userStepUpSelectionData, campaign_notes: userCampaignNoteData },
						anniversaryEventData,
						stepUpBannerData
					).values(),
				].filter(({ event }) => !event.end_date || (parseApiDate(event.end_date)?.getTime() ?? Infinity) > now.getTime())
			: []
	// An edit can be of a plan that isn't open, whose selectors aren't loaded:
	// the box is offered, and the API adds nothing when there is nothing.
	const closedPlan = editing && plan !== null && !planOpen
	const hasPurchases = campaigns.length > 0 || (closedPlan && purchasesKnown)
	// The API's rule again (plan_gallery.posted_balances): something above zero.
	// The numbers on screen are the open plan's.
	const hasResources = resourcesKnown && ((planOpen && heldItems(userStatsData).length > 0) || closedPlan)
	const notesCoverCampaigns = include.purchases && (closedPlan || campaigns.some(({ note }) => note !== ""))
	const posted = !editing && plan?.post_public_id != null
	// A posted plan may be posted again as a new post (header); until the
	// person picks that, the dialog updates the plan's newest post.
	const [asNew, setAsNew] = useState(false)
	const updating = posted && !asNew
	// An edit posts the plan again only when asked to.
	const [latest, setLatest] = useState(false)
	const posting = !editing || latest
	const shown = editing || updating ? initial?.plan : undefined
	// What the post's range will be, worked out from the rows on screen when
	// they are this plan's (the dialog posts the open plan); else the post's own.
	const range = planOpen ? planRange(userPlannedBannerData, scenarioData ?? [])?.name : closedPlan ? undefined : initial?.range?.label
	// Link and Library show the name, so they need the agree box. An edit that
	// posts nothing needs it only when the name starts showing (the API's rule).
	const namesShown = showsName(level) && (posting || postedLevel === "private")
	const needsTitle = level === "public"
	// What an untitled post will read as, when the rows are the ones on screen.
	const untitledAs = editing ? (initial?.untitled ? initial.caption : "Pull plan") : planOpen ? `Pull plan, ${plural(userPlannedBannerData.length, "banner", "banners")}` : "Pull plan"
	// The link exists only for a plan already posted at that level.
	const existingLink = updating && level === "link" && plan?.post_visibility === "link" ? plan.post_public_id : null

	// Built at click time: galleryShareUrl reads the page's own address.
	const copyLink = async (publicId: string) => {
		try {
			await navigator.clipboard.writeText(galleryShareUrl(publicId))
			toast.success("Link copied.")
		} catch {
			toast(galleryShareUrl(publicId))
		}
	}

	/** Marks the box a refusal named, and points it at the message. */
	const faultProps = (field: string) =>
		error?.field === field ? { "aria-invalid": true, "aria-describedby": errorId } : {}

	const send = async () => {
		setSending(true)
		setError(null)
		// What both ways of saving send.
		const words = {
			caption: caption.trim(),
			strategy: about.trim(),
			...(spendKnown ? { yearly_spend: typedSpend(spend) } : {}),
			sweat,
			sticker,
			strategies,
			confirm_public_identity: namesShown && agreed,
			visibility: level,
		}
		const result =
			posting && plan
				? await postPlan(plan.id, {
						...words,
						include_notes: include.notes,
						include_income: include.income,
						include_purchases: hasPurchases && include.purchases,
						include_resources: hasResources && include.resources,
						as_new: posted && asNew,
					})
				: await editPlanPost(initial?.public_id ?? "", words)
		setSending(false)
		if (!result.ok) {
			setError({ text: result.text, field: result.field })
			return
		}
		rememberPublished(queryClient, result.post)
		// postPlan marks the plan menu itself.
		if (editing) notePlanPostLevel(result.post.public_id, level)
		onClose()
		// After the close, so it is not hidden under the dialog.
		const publicId = result.post.public_id
		if (editing || updating) toast.success("Your post is updated.")
		else if (level === "private") toast.success("Saved. Only you can see it.")
		else if (level === "link") toast.success("Your link is ready.", { action: { label: "Copy link", onClick: () => void copyLink(publicId) } })
		else toast.success("Your plan is in the Pull Plan Library.", { action: { label: "Open", onClick: () => navigate(planPostHref(publicId)) } })
	}

	const remove = () => {
		const publicId = plan?.post_public_id
		if (!publicId) return
		takeDown.mutate(publicId, {
			onSuccess: () => {
				forgetPlanPost(publicId)
				onClose()
				toast.success("Your post is down.")
			},
			onError: (failure) => setError({ text: failureText(failure, "Your post couldn't be taken down. Try again in a moment."), field: null }),
		})
	}

	const toggleStrategy = (style: PlanStrategy, on: boolean) =>
		setStrategies(choices.strategies.map((choice) => choice.value).filter((value) => (value === style ? on : strategies.includes(value))))

	// The error, placed beside the field it is about when the API named one.
	const errorBox = (
		<p id={errorId} className="rounded-lg border border-highlight/50 bg-highlight/10 p-3 text-gray-100" role="alert">
			{error?.text}
		</p>
	)
	const errorAt = (field: string | null) => error && (error.field ?? null) === field && errorBox
	const errorElsewhere = error && !["caption", "strategy", "yearly_spend", "notes"].includes(error.field ?? "") && errorBox

	return (
		<form
			className="flex flex-col gap-4 text-sm text-gray-300"
			onSubmit={(submit) => {
				submit.preventDefault()
				void send()
			}}
		>
			{levelsKnown && (
			<fieldset className="flex flex-col gap-2 rounded-lg border border-gray-600 bg-gray-900/60 p-3">
				<legend className="mb-1 font-semibold text-gray-100">Who can see it</legend>
				{PLAN_LEVELS.map((choice) => (
					<label key={choice.value} className="flex cursor-pointer items-center gap-2 text-gray-100">
						<input
							type="radio"
							name="post-level"
							checked={level === choice.value}
							onChange={() => setLevel(choice.value)}
							className="accent-brand"
						/>
						{choice.label}
					</label>
				))}
			</fieldset>
			)}
			{namesShown && (
				<p>
					It shows with your display name, <span className="font-semibold text-gray-100">{displayName}</span>, your favorite uma
					picture and, if you support us on Patreon, your tier.
				</p>
			)}
			{posted && (
				<fieldset className="flex flex-col gap-2 rounded-lg border border-gray-600 bg-gray-900/60 p-3">
					<legend className="sr-only">This plan is already posted</legend>
					<label className="flex cursor-pointer items-start gap-2 text-gray-100">
						<input
							type="radio"
							name="post-mode"
							checked={!asNew}
							onChange={() => {
								setAsNew(false)
								setInclude(boxesFor(onPost))
							}}
							className="mt-0.5 accent-brand"
						/>
						<span>
							Update my post
							<span className="block text-xs text-gray-400">
								Your post gets the plan as it is now. The link, comments and votes stay.
							</span>
						</span>
					</label>
					<label className="flex cursor-pointer items-start gap-2 text-gray-100">
						<input
							type="radio"
							name="post-mode"
							checked={asNew}
							onChange={() => {
								setAsNew(true)
								setInclude(boxesFor(undefined))
								setConfirmTakeDown(false)
							}}
							className="mt-0.5 accent-brand"
						/>
						<span>
							Post it as a new plan
							<span className="block text-xs text-gray-400">
								Your first post stays up as it is. A new post starts with no votes or comments.
							</span>
						</span>
					</label>
				</fieldset>
			)}

			<label className="flex flex-col gap-1">
				{needsTitle ? "Title" : "Title (optional)"}
				<input
					type="text"
					value={caption}
					maxLength={GALLERY_CAPTION_MAX}
					onChange={(change) => setCaption(change.target.value)}
					placeholder={needsTitle ? "F2P road to the anniversary" : untitledAs}
					className={`${FIELD} aria-invalid:border-highlight`}
					{...faultProps("caption")}
				/>
				<span className="text-xs text-gray-500">
					{caption.length}/{GALLERY_CAPTION_MAX}. The headline in the list. No links.
				</span>
			</label>
			{errorAt("caption")}

			<label className="flex flex-col gap-1">
				About this plan (optional)
				<textarea
					value={about}
					maxLength={GALLERY_STRATEGY_MAX}
					rows={4}
					onChange={(change) => setAbout(change.target.value)}
					placeholder="What you're saving for, what you skip and why"
					className={`${FIELD} resize-y aria-invalid:border-highlight`}
					{...faultProps("strategy")}
				/>
				<span className="text-xs text-gray-500">
					{about.length}/{GALLERY_STRATEGY_MAX}. Shows when someone opens your plan. No links.
				</span>
			</label>
			{errorAt("strategy")}

			<div className="grid gap-3">
				{/* What the post is for; the labels come from the feed's filters,
				    and an API older than stickers sends none, so no field. */}
				{choices.stickers && (
					<label className="flex flex-col gap-1">
						Sticker (optional)
						<select value={sticker} onChange={(change) => setSticker(change.target.value as PlanSticker | "")} className={FIELD}>
							<option value="">None</option>
							{choices.stickers.map((choice) => (
								<option key={choice.value} value={choice.value}>
									{choice.label}
								</option>
							))}
						</select>
					</label>
				)}
				{spendKnown && (
					<label className="flex flex-col gap-1">
						Yearly spend in USD (optional)
						<SpendInput value={spend} onChange={setSpend} describedBy={error?.field === "yearly_spend" ? errorId : undefined} />
					</label>
				)}
				{errorAt("yearly_spend")}
				<label className="flex flex-col gap-1">
					Sweat level (optional)
					<select value={sweat} onChange={(change) => setSweat(change.target.value as PlanSweat | "")} className={FIELD}>
						<option value="">Not saying</option>
						{choices.sweat.map((level) => (
							<option key={level.value} value={level.value}>
								{level.label}
							</option>
						))}
					</select>
				</label>
			</div>

			<fieldset className="flex flex-col gap-1.5">
				<legend className="mb-1">Strategy (optional)</legend>
				<div className="flex flex-wrap gap-x-4 gap-y-1.5">
					{choices.strategies.map((style) => (
						<label key={style.value} className="flex cursor-pointer items-center gap-2 text-gray-200">
							<input
								type="checkbox"
								checked={strategies.includes(style.value)}
								onChange={(change) => toggleStrategy(style.value, change.target.checked)}
								className="h-4 w-4 accent-brand"
							/>
							{style.label}
						</label>
					))}
				</div>
			</fieldset>

			{editing && plan && (
				<label className="flex cursor-pointer items-start gap-2 text-gray-100">
					<input type="checkbox" checked={latest} onChange={(change) => setLatest(change.target.checked)} className="mt-0.5 accent-brand" />
					Bring in the latest banners from {plan.name}
				</label>
			)}
			{posting && (
			<>
			<p className="text-xs text-gray-400">
				{range ? `Runs up to ${range}. ` : ""}
				The range filter is worked out from your plan's last banner each time you post.
			</p>

			<div className="flex flex-col gap-3 rounded-lg border border-gray-700 bg-gray-900/40 p-3">
				<p className={HEADING}>Also show</p>
				{hasPurchases && (
					<label className="flex cursor-pointer items-start gap-2 text-gray-100">
						<input {...box("purchases")} className="mt-0.5 accent-brand" />
						<span>
							Include my selectors and packs
							{shown?.has_purchases && !include.purchases && <OnPostNow />}
						</span>
					</label>
				)}
				<label className="flex cursor-pointer items-start gap-2 text-gray-100">
					<input {...box("notes")} className="mt-0.5 accent-brand" {...faultProps("notes")} />
					<span>
						{notesCoverCampaigns ? (
							<>
								Include my notes on banners and campaigns
								{shown?.has_notes && !include.notes && <OnPostNow />}
							</>
						) : (
							<>
								Include my notes
								{shown?.has_notes && !include.notes && <OnPostNow />}
								<span className="block text-xs text-gray-400">The note shows on each banner.</span>
							</>
						)}
					</span>
				</label>
				{errorAt("notes")}
				<label className="flex cursor-pointer items-start gap-2 text-gray-100">
					<input {...box("income")} className="mt-0.5 accent-brand" />
					<span>
						Include my income
						{shown?.has_income && !include.income && <OnPostNow />}
						<span className="block text-xs text-gray-400">
							Your ranks, your income settings and what they earn a month.
						</span>
					</span>
				</label>
				{hasResources && (
					<label className="flex cursor-pointer items-start gap-2 text-gray-100">
						<input {...box("resources")} className="mt-0.5 accent-brand" />
						<span>
							Include my current resources
							{shown?.has_resources && !include.resources && <OnPostNow />}
							<span className="block text-xs text-gray-400">Your carats, tickets, shards and crystals.</span>
						</span>
					</label>
				)}
			</div>
			</>
			)}

			{namesShown && (
				<>
					<label className="flex cursor-pointer items-start gap-2 text-gray-100">
						<input type="checkbox" checked={agreed} onChange={(change) => setAgreed(change.target.checked)} className="mt-0.5 accent-brand" />
						Show my name, picture and tier with this plan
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
				</>
			)}
			{existingLink && (
				<div className="flex flex-col gap-1">
					Your link
					<div className="flex items-center gap-2">
						<input
							type="text"
							readOnly
							aria-label="Your link"
							// Safe in render: this dialog only mounts after a click,
							// never in a build-time render (the share face's way).
							value={galleryShareUrl(existingLink)}
							onFocus={(focus) => focus.target.select()}
							className={`${FIELD} min-w-0 flex-1`}
						/>
						<button type="button" onClick={() => void copyLink(existingLink)} className={PRIMARY_BUTTON}>
							Copy link
						</button>
					</div>
				</div>
			)}
			{errorElsewhere}

			<div className="flex flex-wrap items-center justify-end gap-2">
				{updating &&
					(confirmTakeDown ? (
						<span className="mr-auto flex items-center gap-1.5 text-gray-300">
							Take it down?
							<button type="button" disabled={takeDown.isPending} onClick={remove} className={DANGER_BUTTON}>
								Take down
							</button>
							<button type="button" onClick={() => setConfirmTakeDown(false)} className={SECONDARY_BUTTON}>
								Keep
							</button>
						</span>
					) : (
						<button type="button" onClick={() => setConfirmTakeDown(true)} className={`${SECONDARY_BUTTON} mr-auto`}>
							Take it down
						</button>
					))}
				<button type="button" onClick={onClose} className={SECONDARY_BUTTON}>
					Cancel
				</button>
				<button
					type="submit"
					disabled={(namesShown && !agreed) || sending || isPlanBusy || (needsTitle && caption.trim() === "")}
					className={PRIMARY_BUTTON}
				>
					{sending && <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />}
					{editing ? "Save" : updating ? "Update post" : SUBMIT[level]}
				</button>
			</div>
		</form>
	)
}
