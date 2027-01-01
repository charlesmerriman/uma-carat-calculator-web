/**
 * A Community plans post, under its heading on its own page (PlanPostPage). Top to bottom: About this plan,
 * what the author held and their income when they posted those, every banner row (the share card's
 * PlanRows, with "Add to my plan" on each, and their selectors and packs under
 * each campaign's line when they shared them), Copy to my plans / Copy link /
 * Report (on your own post: Edit, its level, PostLevelControl, its sticker
 * and Take down),
 * then the comments.
 *
 * A view is counted when this draws, which is once the full post (GET
 * /gallery/posts/<id>) has loaded: never for a row scrolling by, and never
 * for a post that is gone.
 *
 * "ADD TO MY PLAN" IS STAGING (decision 14). It puts that one banner, with the
 * author's pulls (or steps), in the Calculator's staging area through the
 * Timeline's own path (useStageBanner); the player confirms it there. It is
 * not a copy: nothing writes a plan, and the post's copy count doesn't move.
 * A banner that has ended has no button.
 *
 * "COPY TO MY PLANS" is CalculatorProvider.copyPostedPlan. Signed in, a new
 * plan named here and opened in the calculator; at the plan cap, MakeRoom.
 * A guest (once the page opens to everyone) replaces the device's rows, so
 * the card asks first when the device holds a plan.
 */

import { useEffect, useId, useMemo, useState, type FormEvent } from "react"
import { useNavigate } from "react-router-dom"
import { Copy, Flag, Link2, Pencil, Trash2 } from "lucide-react"
import { toast } from "sonner"
import { useCalculatorData } from "../../services/CalculatorContext"
import { useAccount } from "../../services/AuthContext"
import { galleryShareUrl, galleryView } from "../../services/galleryFetchCalls"
import { failureText, postThread, useTakeDownPost } from "../../services/galleryQueries"
import { useLimit } from "../../hooks/useLimit"
import { useLinkedComment } from "../../hooks/useCommentArrival"
import { useStageBanner } from "../../hooks/useStageBanner"
import { useStageFlight } from "../../motion/useStageFlight"
import { useSignInPrompt } from "../../hooks/useSignInPrompt"
import { PLAN_NAME_MAX_LENGTH } from "../../types"
import type { UserPlannedBanner } from "../../types"
import type { PlanPost } from "../../types/gallery"
import type { PlannedBannerTarget } from "../../utils/bannerHelpers"
import { planTotalsLine, plural } from "../../utils/planTotals"
import { posterName } from "../../utils/galleryText"
import { postedCampaigns } from "../../utils/postedCampaigns"
import { fetchPlannerMotion, openCopied } from "../carat-calculator/plannerMotion"
import { MakeRoom, PlanRows } from "../shared-plan/PlanRows"
import { GalleryComments } from "../pvp/gallery/GalleryComments"
import { ReportDialog } from "../pvp/gallery/ReportDialog"
import { PostedIncome } from "./PostedIncome"
import { PostedResources } from "./PostedResources"
import { PostPlanDialog } from "./PostPlanDialog"
import { PostLevelControl } from "./PostLevelControl"
import { SaveButton } from "../pvp/gallery/GalleryBits"
import { StickerControl } from "./PlanSticker"

type Target = Exclude<PlannedBannerTarget, { type: "Empty" }>

const SECTION = "rounded-xl border border-gray-700 bg-gray-800/50 p-3 sm:p-4"

export function PlanPostBody({ post, onTakenDown }: { post: PlanPost; onTakenDown: () => void }) {
	const aboutId = useId()
	const linked = useLinkedComment()

	// One view per opening (the server ignores your own and counts each viewer once a day).
	const publicId = post.public_id
	useEffect(() => galleryView(publicId), [publicId])

	const { pull_count: pulls, step_count: steps, scout_count: scouts, row_count: rowCount } = post.plan
	return (
		<div className="flex min-w-0 flex-col gap-4">
			{post.hidden && (
				<p className="rounded-lg border border-highlight/50 bg-highlight/10 p-3 text-sm text-gray-100">
					Hidden while we review it. Only you can see it.
				</p>
			)}

			{/* The author's own words. Plain text with its line breaks; nothing
			    in it becomes a link. */}
			{post.strategy && (
				<section aria-labelledby={aboutId} className={SECTION}>
					<h2 id={aboutId} className="section-heading">
						About This Plan
					</h2>
					<p className="mt-1.5 whitespace-pre-line break-words text-base leading-relaxed text-gray-200">{post.strategy}</p>
				</section>
			)}

			{post.resources && <PostedResources resources={post.resources} />}

			{post.income && <PostedIncome income={post.income} authorName={posterName(post.poster)} />}

			<section className={SECTION} aria-label="Banners">
				<p className="text-base text-gray-300">
					{plural(rowCount, "banner", "banners")} · {planTotalsLine(pulls, steps, scouts)}
				</p>
				<StagedRows post={post} />
			</section>

			<Actions post={post} onTakenDown={onTakenDown} />

			{/* Capped: comments are smaller text, and a full page line of it is hard to read. The box and its button end where the comments do. */}
			<div className="max-w-[77.875rem]">
				<GalleryComments source={postThread(post.public_id)} linked={linked} placeholder="Leave some feedback on this plan" />
			</div>
		</div>
	)
}

/** The banner rows, each with "Add to my plan". */
function StagedRows({ post }: { post: PlanPost }) {
	const { status, stage } = useStageBanner()
	const fly = useStageFlight()
	const { anniversaryEventData, stepUpBannerData } = useCalculatorData()
	const campaigns = useMemo(() => postedCampaigns(post, anniversaryEventData, stepUpBannerData), [post, anniversaryEventData, stepUpBannerData])
	const [now] = useState(() => new Date())

	const action = (row: UserPlannedBanner, target: Target) => {
		const where = status(row, target.timeline.end_date, now)
		if (where === "ended") return null
		if (where !== "available") {
			return (
				<span className="text-right text-sm font-semibold text-gray-300">{where === "planned" ? "Already in calculator" : "Already staged"}</span>
			)
		}
		// Hidden since it was posted: it still shows, and nobody new can plan it.
		if (target.type === "StepUp" && !stepUpBannerData.some((banner) => banner.id === target.banner.id)) return null
		// The author's pulls (steps on a step-up), and the banner. Nothing else
		// of theirs: the row's options are the player's to set at "Add to calculator".
		const banner =
			target.type === "Uma"
				? { banner_uma: target.banner }
				: target.type === "Support"
					? { banner_support: target.banner }
					: { banner_step_up: target.banner }
		return (
			<button
				type="button"
				onClick={(event) => {
					stage({ number_of_pulls: row.number_of_pulls, reserved_copies: 0, initialBannerType: target.type, ...banner }, target.banner.name)
					fly(event.currentTarget)
				}}
				className="btn btn-sm"
			>
				Add to my plan
			</button>
		)
	}

	return <PlanRows rows={post.rows} action={action} linkArt campaigns={campaigns} />
}

/** Copy to my plans, Copy link, and Report (or Take down, on your own). */
function Actions({ post, onTakenDown }: { post: PlanPost; onTakenDown: () => void }) {
	const { isLoggedIn } = useAccount()
	const { forgetPlanPost, plans } = useCalculatorData()
	const { prompt } = useSignInPrompt()
	const takeDown = useTakeDownPost()
	const [copyOpen, setCopyOpen] = useState(false)
	const [reporting, setReporting] = useState(false)
	const [editing, setEditing] = useState(false)
	const [confirmTakeDown, setConfirmTakeDown] = useState(false)

	const share = async () => {
		const url = galleryShareUrl(post.public_id)
		try {
			await navigator.clipboard.writeText(url)
			toast.success("Link copied.")
		} catch {
			toast(url)
		}
	}

	const remove = () =>
		takeDown.mutate(post.public_id, {
			onSuccess: () => {
				// The plan menu's "Posted" mark goes with it.
				forgetPlanPost(post.public_id)
				toast.success("Your post is down.")
				onTakenDown()
			},
			onError: (error) => toast.error(failureText(error, "Your post couldn't be taken down. Try again in a moment.")),
		})

	return (
		<div className="flex flex-col gap-3">
			<div className="btn-row">
				{post.can_edit && (
					<button type="button" onClick={() => setEditing(true)} className="btn">
						<Pencil aria-hidden="true" />
						Edit
					</button>
				)}
				<button type="button" aria-expanded={copyOpen} onClick={() => setCopyOpen((was) => !was)} className="btn">
					<Copy aria-hidden="true" />
					Copy to my plans
				</button>
				<SaveButton post={post} />
				<button type="button" onClick={() => void share()} className="btn">
					<Link2 aria-hidden="true" />
					Copy link
				</button>
				{/* The author's own level; an API older than the levels has none. */}
				{post.is_mine && post.visibility && <PostLevelControl publicId={post.public_id} level={post.visibility} />}
				{/* The author's sticker, changed here without posting again; an API
				    older than stickers sends no key, and gets no control. */}
				{post.is_mine && post.sticker !== undefined && <StickerControl publicId={post.public_id} sticker={post.sticker} />}
				{post.is_mine ? (
					confirmTakeDown ? (
						<span className="flex items-center gap-1.5 text-sm text-gray-300">
							Take it down?
							<button type="button" disabled={takeDown.isPending} onClick={remove} className="btn btn-danger">
								Take down
							</button>
							<button type="button" onClick={() => setConfirmTakeDown(false)} className="btn">
								Keep
							</button>
						</span>
					) : (
						<button type="button" onClick={() => setConfirmTakeDown(true)} className="btn">
							<Trash2 aria-hidden="true" />
							Take down
						</button>
					)
				) : (
					<button
						type="button"
						onClick={() => (isLoggedIn ? setReporting(true) : prompt("Sign in to report a plan."))}
						className="btn"
					>
						<Flag aria-hidden="true" />
						Report
					</button>
				)}
			</div>
			{copyOpen && <CopyForm post={post} />}
			{editing && (
				<PostPlanDialog
					edit={post}
					// An update changes a plan's newest post, so only that one may bring in its banners.
					plan={plans.find((plan) => plan.post_public_id === post.public_id) ?? null}
					onClose={() => setEditing(false)}
				/>
			)}
			{reporting && <ReportDialog target={{ post: post.public_id }} what="plan" onClose={() => setReporting(false)} />}
		</div>
	)
}

/**
 * The copy, both paths. Signed in: name it (the post's title, cut to the
 * name limit), and at the cap delete one first. A guest: the copy replaces
 * the device's rows (a copy brings no resources, so the guest's own stay),
 * asked once when there are rows to lose.
 */
function CopyForm({ post }: { post: PlanPost }) {
	const { plans, activePlanId, isPlanBusy, userPlannedBannerData, copyPostedPlan, deletePlan } = useCalculatorData()
	const planLimit = useLimit("plans")
	const navigate = useNavigate()
	const [name, setName] = useState(() => post.caption.slice(0, PLAN_NAME_MAX_LENGTH))
	const [confirmingReplace, setConfirmingReplace] = useState(false)
	// A guest has one unnamed plan on the device: no plan list, no active id.
	const isAccount = activePlanId !== null
	const isFull = isAccount && planLimit.isKnown && plans.length >= planLimit.limit
	const guestHasPlan = !isAccount && userPlannedBannerData.length > 0

	const submit = async (event: FormEvent) => {
		event.preventDefault()
		if (isAccount && name.trim() === "") return
		if (guestHasPlan && !confirmingReplace) {
			setConfirmingReplace(true)
			return
		}
		fetchPlannerMotion()
		if (!(await copyPostedPlan(post.public_id, isAccount ? name.trim() : undefined))) return
		openCopied()
		navigate("/app")
	}

	return (
		<form onSubmit={(event) => void submit(event)} className={SECTION}>
			{isAccount && (
				<label className="field-label flex max-w-sm flex-col gap-1.5">
					Name your copy
					<input
						type="text"
						value={name}
						onChange={(e) => setName(e.target.value)}
						maxLength={PLAN_NAME_MAX_LENGTH}
						className="field"
					/>
				</label>
			)}
			{isFull && <MakeRoom plans={plans} full={{ count: plans.length, ...planLimit }} disabled={isPlanBusy} onDelete={(planId) => void deletePlan(planId)} />}
			{confirmingReplace ? (
				<div className="mt-3">
					<p className="text-sm font-semibold text-gray-100">Replace the plan on this device?</p>
					<p className="mt-1 text-sm text-gray-400">Your banners here will be replaced.</p>
					<div className="mt-3 flex gap-2">
						<button type="submit" disabled={isPlanBusy} className="btn btn-main">
							Replace it
						</button>
						<button type="button" onClick={() => setConfirmingReplace(false)} className="btn">
							Cancel
						</button>
					</div>
				</div>
			) : (
				<div className="mt-3 flex flex-wrap items-center gap-3">
					<button type="submit" disabled={isPlanBusy || isFull || (isAccount && name.trim() === "")} className="btn btn-main">
						{isAccount ? "Copy as a new plan" : "Copy to this device"}
					</button>
					<span className="text-xs text-gray-400">
						{isAccount ? "A new plan with these banners. Your resources stay yours." : "Your resources here stay as they are."}
					</span>
				</div>
			)}
		</form>
	)
}
