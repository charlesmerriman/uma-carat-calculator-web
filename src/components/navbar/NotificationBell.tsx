import { useEffect, useLayoutEffect, useRef, useState, type ReactNode } from "react"
import { keepRowJumping } from "../../hooks/useNavbarReveal"
import { Link } from "react-router-dom"
import { ArrowUpRight, Bell, BookOpen, PlayCircle, ScrollText, Trophy } from "lucide-react"
import { OguriLoading } from "../OguriLoading"
import { useAccount } from "../../services/AuthContext"
import { useMarkRead, useNotificationList, useUnreadCount } from "../../services/notificationQueries"
import { Avatar } from "../account/Avatar"
import { formatDate } from "../../utils/dateFormat"
import { formatTimeAgo } from "../../utils/relativeDate"
import { posterName } from "../../utils/galleryText"
import { whereText } from "../../utils/notificationText"
import { EmptyBox } from "../EmptyBox"
import { NAV_ICON_BUTTON } from "./navStyles"
import { useRing } from "./useRing"
import type { BannerNotification, CommentNotification, NotificationItem } from "../../types/notifications"
import { growMenu } from "../../utils/growFrom"

/**
 * The bell: a button beside the menu with the unread count, and a panel that
 * floats under it (owner, 2026-11-30; notes/comment-notifications-plan.md).
 * Signed in only.
 *
 * DRAWN ONLY ONCE THE ACCOUNT HAS LOADED. `isLoggedIn` is known at once, but
 * the first count comes with GET /account, and the prerender has no account
 * at all, so a prerendered page never draws a bell and nothing here reads the
 * clock or the window during a build.
 *
 * Opening the panel fetches the list (which still marks what's new) and then
 * marks everything read, so the badge goes to zero. Closes the way the menu
 * does: outside click, Escape, or following a row.
 */
export const NotificationBell = () => {
	const { isLoggedIn, account } = useAccount()
	const handle = isLoggedIn && account ? account.username : null
	const [open, setOpen] = useState(false)
	const containerRef = useRef<HTMLDivElement>(null)
	const triggerRef = useRef<HTMLButtonElement>(null)
	const count = useUnreadCount(handle, account?.unread_notifications)
	const unread = count.data ?? 0
	useRing(triggerRef, handle === null ? 0 : unread)
	const list = useNotificationList(handle, open)
	const markRead = useMarkRead(handle)
	const { mutate: markAllRead } = markRead

	// Mark read once the list for THIS opening has arrived, so it still shows
	// which items were new. The last opening's list is kept and drawn meanwhile:
	// marking on that one read the new items before they were ever fetched.
	const listUpdatedAt = list.dataUpdatedAt
	const [updatedAtOpening, setUpdatedAtOpening] = useState(0)
	useEffect(() => {
		if (open && list.isSuccess && listUpdatedAt > updatedAtOpening) markAllRead()
	}, [open, list.isSuccess, listUpdatedAt, updatedAtOpening, markAllRead])
	const toggle = () => {
		if (!open) setUpdatedAtOpening(listUpdatedAt)
		// Answered: a bell still ringing stops.
		delete triggerRef.current?.dataset.rings
		setOpen(!open)
	}

	useEffect(() => {
		if (!open) return
		const handlePointerDown = (event: PointerEvent) => {
			if (containerRef.current && !containerRef.current.contains(event.target as Node)) setOpen(false)
		}
		const handleKeyDown = (event: KeyboardEvent) => {
			if (event.key === "Escape") {
				setOpen(false)
				triggerRef.current?.focus()
			}
		}
		document.addEventListener("pointerdown", handlePointerDown)
		document.addEventListener("keydown", handleKeyDown)
		return () => {
			document.removeEventListener("pointerdown", handlePointerDown)
			document.removeEventListener("keydown", handleKeyDown)
		}
	}, [open])

	// Its panel is placed from the window while it is inside the navbar's box, and a box on the move would take it along.
	useLayoutEffect(() => (open ? keepRowJumping() : undefined), [open])

	if (handle === null) return null

	const label = unread > 0 ? `Notifications, ${unread} new` : "Notifications"

	return (
		<div ref={containerRef} className="relative">
			<button
				ref={triggerRef}
				type="button"
				onClick={toggle}
				aria-label={label}
				aria-haspopup="dialog"
				aria-expanded={open}
				title="Notifications"
				className={`${NAV_ICON_BUTTON} relative ${open ? "border-brand/70 text-brand" : ""}`}
			>
				<Bell className="h-4 w-4" aria-hidden="true" />
				{unread > 0 && (
					<span
						aria-hidden="true"
						className="bell-count absolute -right-1.5 -top-1.5 flex h-4 min-w-4 items-center justify-center rounded-full bg-brand px-1 text-[10px] font-bold leading-none text-gray-900"
					>
						{unread > 9 ? "9+" : unread}
					</span>
				)}
			</button>
			{open && (
				<div
					ref={growMenu}
					role="dialog"
					aria-label="Notifications"
					// Fixed to the window's right edge on a phone, where the bell sits
					// mid-row and a panel anchored to it would run off the left side.
					className="popup fixed inset-x-2 top-14 z-50 flex max-h-[min(32rem,calc(100dvh-5rem))] flex-col sm:absolute sm:inset-x-auto sm:right-0 sm:top-full sm:mt-2 sm:w-96"
				>
					<div className="popup__head justify-between">
						<h2 className="popup__title">Notifications</h2>
						<Link to="/account#notifications" onClick={() => setOpen(false)} className="text-xs text-gray-400 hover:text-gray-100 hover:underline">
							Settings
						</Link>
					</div>
					<div className="min-h-0 flex-1 overflow-y-auto">
						{list.isPending ? (
							// As tall as "Nothing yet." is, so an empty window doesn't shrink.
							<OguriLoading in="panel" className="min-h-28">Loading your notifications…</OguriLoading>
						) : list.isError ? (
							<p className="px-4 py-6 text-sm text-gray-400">{list.error.message}</p>
						) : list.data.items.length === 0 ? (
							<EmptyBox className="m-3">Nothing yet.</EmptyBox>
						) : (
							<ul className="divide-y divide-gray-700/70">
								{list.data.items.map((item) => (
									<li key={item.id}>
										<NotificationRow item={item} onFollow={() => setOpen(false)} />
									</li>
								))}
							</ul>
						)}
					</div>
				</div>
			)}
		</div>
	)
}

/** One row: a link to whatever it's about, new ones on a tinted ground. */
function NotificationRow({ item, onFollow }: { item: NotificationItem; onFollow: () => void }) {
	const className = `flex gap-3 px-4 py-3 transition hover:bg-gray-700/60 ${item.read ? "" : "bg-brand/10"}`
	// Henry's new video is the one row that leaves the site: a plain link to
	// YouTube in a new tab (the router's <Link> is for in-app paths). Decided
	// by the kind, never by sniffing the link's shape.
	if (item.kind === "new_video") {
		return (
			<a
				href={item.link}
				target="_blank"
				rel="noopener noreferrer"
				onClick={onFollow}
				data-unread={item.read ? undefined : ""}
				className={className}
			>
				<RowBody item={item} />
				{/* The off-site arrow the home page's video header uses. */}
				<ArrowUpRight className="ml-auto h-4 w-4 shrink-0 self-center text-gray-400" aria-hidden="true" />
			</a>
		)
	}
	return (
		<Link to={item.link} onClick={onFollow} data-unread={item.read ? undefined : ""} className={className}>
			<RowBody item={item} />
		</Link>
	)
}

function RowBody({ item }: { item: NotificationItem }) {
	switch (item.kind) {
		case "comments":
			return <CommentRow item={item} />
		case "banner_confirmed":
		case "banner_started":
		case "banner_ending":
			return <BannerRow item={item} />
		case "changelog":
			return (
				<IconRow icon={<ScrollText className="h-4 w-4" />} when={item.created_at}>
					The changelog has been updated{item.version ? ` (${item.version})` : ""}.
				</IconRow>
			)
		case "pvp_registration":
			return (
				<IconRow icon={<Trophy className="h-4 w-4" />} when={item.created_at}>
					Registration for <strong className="font-semibold text-gray-100">{item.event}</strong> is open.
				</IconRow>
			)
		case "pvp_guide":
			return (
				<IconRow icon={<BookOpen className="h-4 w-4" />} when={item.created_at}>
					The <strong className="font-semibold text-gray-100">{item.event}</strong> guide is up.
				</IconRow>
			)
		case "new_video":
			// YouTube's red, like the home page's video chip: it points off-site.
			// Text only, no thumbnail (a thumbnail would be every reader's
			// browser asking Google for a picture).
			return (
				<IconRow icon={<PlayCircle className="h-4 w-4 text-red-500" />} when={item.created_at}>
					Henry Handsome Derby posted a new video: <strong className="font-semibold text-gray-100">{item.title}</strong>
				</IconRow>
			)
	}
}

/** "3 hours ago", with the full date on hover. */
function When({ at }: { at: string }) {
	return (
		<time dateTime={at} title={formatDate(at)} className="mt-1 block text-xs text-gray-500">
			{formatTimeAgo(at)}
		</time>
	)
}

function IconRow({ icon, when, children }: { icon: ReactNode; when: string; children: ReactNode }) {
	return (
		<>
			<span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-md border border-gray-600 text-brand">
				{icon}
			</span>
			<span className="min-w-0 text-sm text-gray-300">
				{children}
				<When at={when} />
			</span>
		</>
	)
}

function CommentRow({ item }: { item: CommentNotification }) {
	const verb = item.reason === "reply" ? "replied to you on" : "commented on"
	return (
		<>
			{/* self-start: the row is a flex line, and a stretched frame grew to
			    the row's full height (a tall card where a square belongs). */}
			<Avatar src={item.who.portrait} layers={item.who.portrait_layers} small={item.who.portrait_layers_small} size="md" className="self-start" />
			<span className="min-w-0 text-sm text-gray-300">
				<strong className="font-semibold text-gray-100">{posterName(item.who)}</strong> {verb} {whereText(item.where)}
				<span className="mt-0.5 line-clamp-2 block text-gray-400">{item.snippet}</span>
				<When at={item.created_at} />
			</span>
		</>
	)
}

const BANNER_HEADLINES: Record<BannerNotification["kind"], string> = {
	banner_confirmed: "Global dates confirmed",
	banner_started: "Now live",
	banner_ending: "On your plan, ends within a day",
}

/** The detailed row (owner: "the timeline banner event can be more detailed"):
 * the banner's art, who's on it and its Global dates. */
function BannerRow({ item }: { item: BannerNotification }) {
	const { banner } = item
	// Confirmed: the whole run. Live or ending: when it ends, which is what
	// matters by then.
	const dates =
		item.kind === "banner_confirmed"
			? banner.starts_at && `${formatDate(banner.starts_at)} to ${formatDate(banner.ends_at)}`
			: banner.ends_at && `Ends ${formatDate(banner.ends_at)}`
	return (
		<span className="min-w-0 flex-1">
			<span className="block text-xs font-semibold text-brand">{BANNER_HEADLINES[item.kind]}</span>
			<span className="mt-1 flex gap-3">
				{banner.image ? (
					<img src={banner.image} alt="" loading="lazy" className="h-14 w-24 shrink-0 rounded-md object-cover" />
				) : null}
				<span className="min-w-0 text-sm">
					<span className="line-clamp-2 font-semibold text-gray-100">{banner.title}</span>
					{dates && <span className="mt-0.5 block text-xs text-gray-400">{dates}</span>}
					<When at={item.created_at} />
				</span>
			</span>
		</span>
	)
}
