/**
 * NotificationBell: the badge starts from the account, a guest gets no bell,
 * opening it lists the items (new ones marked) and then marks them read, each
 * kind draws its own row, and each row links to what it's about
 * (notes/comment-notifications-plan.md).
 */
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react"
import { QueryClient, QueryClientProvider } from "@tanstack/react-query"
import { MemoryRouter } from "react-router-dom"
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"
import { NotificationBell } from "../components/navbar/NotificationBell"
import { setMotionMode } from "../services/motionStore"
import { whereText } from "../utils/notificationText"
import type { Account, AccountStatus } from "../types/account"
import type { NotificationItem, NotificationList } from "../types/notifications"

const auth = vi.hoisted(() => ({
	isLoggedIn: true,
	status: "ready" as AccountStatus,
	account: null as Account | null,
	isSupporter: false,
	refresh: vi.fn(),
	signOut: vi.fn(),
}))
vi.mock("../services/AuthContext", () => ({ useAccount: () => auth }))

function account(overrides: Partial<Account> = {}): Account {
	return {
		username: "user_a3f9c1",
		display_name: "",
		show_supporter_badge: true,
		avatar_url: null,
		oshis: [],
		oshi_slots: 1,
		oshi_variants: false,
		early_access: false,
		linked_providers: [],
		supporter: { is_supporter: false },
		unread_notifications: 2,
		notifications_off: [],
		...overrides,
	}
}

const HOUR_AGO = new Date(Date.now() - 60 * 60 * 1000).toISOString()

const ITEMS: NotificationItem[] = [
	{
		id: "comment-1", kind: "comments", reason: "post", created_at: HOUR_AGO, read: false,
		link: "/app/pvp?event=cm-21&view=gallery&post=abc&comment=481",
		who: { display_name: "Alice", portrait: null, portrait_layers: null, tier_name: null, gallery_style: null },
		snippet: "Why Pace first?",
		where: { kind: "team", own: true, event: "CM 21", section: "" },
	},
	{
		id: "banner-7-started", kind: "banner_started", created_at: HOUR_AGO, read: false,
		link: "/app/timeline?focus=banner-7",
		banner: { id: 7, title: "Kitasan Black and Satono Diamond", names: [], image: null,
			starts_at: "2026-11-30T22:00:00Z", ends_at: "2026-12-10T22:00:00Z" },
	},
	{ id: "changelog-3", kind: "changelog", created_at: HOUR_AGO, read: true, link: "/changelog", version: "v2.28" },
	{ id: "cm-22-registration", kind: "pvp_registration", created_at: HOUR_AGO, read: true,
		link: "/app/pvp?event=cm-22", event: "CM 22" },
	{ id: "video-aaaaaaaaaaa", kind: "new_video", created_at: HOUR_AGO, read: true,
		link: "https://www.youtube.com/watch?v=aaaaaaaaaaa", title: "Pisces Cup guide" },
]

let fetchMock: ReturnType<typeof vi.fn>

function respond(url: string, init?: RequestInit) {
	if (url.endsWith("/notifications/read") && init?.method === "POST") return { unread: 0 }
	if (url.endsWith("/notifications/count")) return { unread: 2 }
	if (url.endsWith("/notifications")) return { unread: 2, items: ITEMS } satisfies NotificationList
	throw new Error(`unexpected ${url}`)
}

function renderBell() {
	const client = new QueryClient({ defaultOptions: { queries: { retry: false } } })
	return render(
		<QueryClientProvider client={client}>
			<MemoryRouter>
				<NotificationBell />
			</MemoryRouter>
		</QueryClientProvider>,
	)
}

beforeEach(() => {
	auth.isLoggedIn = true
	auth.account = account()
	fetchMock = vi.fn(async (url: string, init?: RequestInit) => ({
		ok: true,
		status: 200,
		json: async () => respond(url, init),
	}))
	vi.stubGlobal("fetch", fetchMock)
})

afterEach(() => {
	vi.restoreAllMocks()
	setMotionMode("none")
	vi.unstubAllGlobals()
})

describe("NotificationBell", () => {
	it("draws nothing for a guest or before the account loads", () => {
		auth.isLoggedIn = false
		const { container, rerender } = renderBell()
		expect(container).toBeEmptyDOMElement()
		auth.isLoggedIn = true
		auth.account = null
		rerender(
			<QueryClientProvider client={new QueryClient()}>
				<MemoryRouter>
					<NotificationBell />
				</MemoryRouter>
			</QueryClientProvider>,
		)
		expect(screen.queryByRole("button", { name: /notifications/i })).not.toBeInTheDocument()
	})

	it("starts the badge from the account, with no fetch", () => {
		renderBell()
		expect(screen.getByRole("button", { name: "Notifications, 2 new" })).toBeInTheDocument()
		expect(fetchMock).not.toHaveBeenCalled()
	})

	it("rings once for a count that is higher than the last one seen here", () => {
		localStorage.clear()
		setMotionMode("normal")
		// jsdom lays nothing out, and a bell that isn't drawn doesn't ring.
		vi.spyOn(Element.prototype, "getClientRects").mockReturnValue([{}] as unknown as DOMRectList)
		const bell = () => screen.getByRole("button", { name: /notifications/i })
		renderBell()
		expect(bell()).toHaveAttribute("data-rings", "first")
		// Its last piece has come to rest.
		fireEvent.animationEnd(bell().querySelector("path")!)
		expect(bell()).not.toHaveAttribute("data-rings")

		// The next page finds it rung already, then one more arrives.
		cleanup()
		renderBell()
		expect(bell()).not.toHaveAttribute("data-rings")
		cleanup()
		auth.account = account({ unread_notifications: 3 })
		renderBell()
		expect(bell()).toHaveAttribute("data-rings")
		fireEvent.click(bell())
		expect(bell()).not.toHaveAttribute("data-rings")

		// Read, and new ones after that: fewer than before, and it rings again.
		cleanup()
		auth.account = account({ unread_notifications: 0 })
		renderBell()
		cleanup()
		auth.account = account({ unread_notifications: 1 })
		renderBell()
		expect(bell()).toHaveAttribute("data-rings")
	})

	it("does not ring under None, or where it is out of sight", () => {
		localStorage.clear()
		renderBell()
		expect(screen.getByRole("button", { name: /notifications/i })).not.toHaveAttribute("data-rings")
		expect(localStorage.length).toBe(0)
		vi.spyOn(Element.prototype, "getClientRects").mockReturnValue([{}] as unknown as DOMRectList)
		cleanup()
		renderBell()
		expect(screen.getByRole("button", { name: /notifications/i })).not.toHaveAttribute("data-rings")
	})

	it("caps the badge at 9+", () => {
		auth.account = account({ unread_notifications: 14 })
		renderBell()
		expect(screen.getByText("9+")).toBeInTheDocument()
	})

	it("lists each kind on opening, then marks everything read", async () => {
		renderBell()
		fireEvent.click(screen.getByRole("button", { name: "Notifications, 2 new" }))
		expect(await screen.findByText("Why Pace first?")).toBeInTheDocument()
		const comment = screen.getByRole("link", { name: /Alice commented on your team for CM 21/ })
		expect(comment).toHaveAttribute("href", "/app/pvp?event=cm-21&view=gallery&post=abc&comment=481")
		expect(comment).toHaveAttribute("data-unread")
		const banner = screen.getByRole("link", { name: /Now live.*Kitasan Black and Satono Diamond/ })
		expect(banner).toHaveAttribute("href", "/app/timeline?focus=banner-7")
		expect(screen.getByRole("link", { name: /The changelog has been updated \(v2\.28\)/ })).toHaveAttribute("href", "/changelog")
		expect(screen.getByRole("link", { name: /Registration for CM 22 is open/ })).not.toHaveAttribute("data-unread")
		// Henry's video leaves the site: YouTube, in a new tab.
		const video = screen.getByRole("link", { name: /Henry Handsome Derby posted a new video: Pisces Cup guide/ })
		expect(video).toHaveAttribute("href", "https://www.youtube.com/watch?v=aaaaaaaaaaa")
		expect(video).toHaveAttribute("target", "_blank")
		expect(video).toHaveAttribute("rel", "noopener noreferrer")
		await waitFor(() =>
			expect(fetchMock).toHaveBeenCalledWith(expect.stringMatching(/\/notifications\/read$/), expect.objectContaining({ method: "POST" })),
		)
		expect(screen.getByRole("button", { name: "Notifications" })).toBeInTheDocument()
	})

	it("shows what's new on a second opening before marking it read", async () => {
		const reads = () => fetchMock.mock.calls.filter(([url]) => String(url).endsWith("/notifications/read")).length
		renderBell()
		const bell = screen.getByRole("button", { name: /notifications/i })
		fireEvent.click(bell)
		await waitFor(() => expect(reads()).toBe(1))
		fireEvent.click(bell)

		// The next list is on its way: the last one shows, and nothing is marked read on it.
		let arrive = () => {}
		const answered = new Promise<void>((resolve) => { arrive = resolve })
		fetchMock.mockImplementation(async (url: string, init?: RequestInit) => {
			if (url.endsWith("/notifications")) await answered
			return { ok: true, status: 200, json: async () => respond(url, init) }
		})
		fireEvent.click(bell)
		expect(await screen.findByText("Why Pace first?")).toBeInTheDocument()
		await new Promise((resolve) => setTimeout(resolve, 20))
		expect(reads()).toBe(1)

		arrive()
		await waitFor(() => expect(reads()).toBe(2))
	})

	it("closes on Escape and on following a row", async () => {
		renderBell()
		const bell = screen.getByRole("button", { name: /notifications/i })
		fireEvent.click(bell)
		expect(await screen.findByRole("dialog", { name: "Notifications" })).toBeInTheDocument()
		fireEvent.keyDown(document, { key: "Escape" })
		expect(screen.queryByRole("dialog")).not.toBeInTheDocument()
		fireEvent.click(bell)
		fireEvent.click(await screen.findByRole("link", { name: /Registration for CM 22/ }))
		expect(screen.queryByRole("dialog")).not.toBeInTheDocument()
	})

	it("says so when there is nothing", async () => {
		fetchMock.mockImplementation(async (url: string, init?: RequestInit) => ({
			ok: true, status: 200,
			json: async () => (url.endsWith("/notifications") ? { unread: 0, items: [] } : respond(url, init)),
		}))
		renderBell()
		fireEvent.click(screen.getByRole("button", { name: /notifications/i }))
		expect(await screen.findByText("Nothing yet.")).toBeInTheDocument()
	})
})

describe("whereText", () => {
	it("words every place a comment can be", () => {
		expect(whereText({ kind: "team", own: false, event: "CM 21", section: "" })).toBe("a team for CM 21")
		expect(whereText({ kind: "plan", own: true, event: null, section: "" })).toBe("your plan")
		expect(whereText({ kind: "guide", own: true, event: "LoH 1", section: "" })).toBe("your guide for LoH 1")
		expect(whereText({ kind: "official_guide", own: false, event: "CM 21", section: "pace" })).toBe("the CM 21 guide, Pace")
		expect(whereText({ kind: "official_guide", own: false, event: "CM 21", section: "" })).toBe("the CM 21 guide")
	})
})
