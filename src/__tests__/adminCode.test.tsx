/**
 * Admin mode's authenticator code (notes/admin-mode-code-plan.md): when it is
 * asked for, what waits for it, and what happens to typed work around it.
 *
 * The server here is a small stand-in for the API's gate: every /site-admin/
 * call without a good X-Admin-Unlock is refused before anything else, and
 * `/unlock` hands one out for the right digits. The real pieces run on top of
 * it: the menu's switch, AdminMount with its dialog, and the editor.
 */
import { act, fireEvent, render, screen, waitFor, within } from "@testing-library/react"
import { QueryClient, QueryClientProvider } from "@tanstack/react-query"
import { MemoryRouter } from "react-router-dom"
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest"
import { AdminMount } from "../components/admin/AdminMount"
import { closeAdminEditor, openAdminEditor } from "../components/admin/adminSelection"
import { SiteMenu } from "../components/navbar/SiteMenu"
import { ADMIN_MODE_KEY, clearAdminFlags, resetAdminModeStoreForTests, setAdminMode, setAdminView } from "../services/adminModeStore"
import { ADMIN_UNLOCK_KEY, resetAdminUnlockForTests, setAdminUnlock } from "../services/adminUnlock"
import { clearAuthToken, setAuthToken } from "../services/authToken"
import { siteAdminFetch } from "../services/siteAdminFetchCalls"
import { uploadImage } from "../services/siteAdminQueries"
import { ThemeProvider } from "../services/ThemeProvider"
import type { Account, AccountStatus, SiteAdmin } from "../types/account"
import BANNER from "./fixtures/siteAdmin/record_bannertimeline.json"
import SCHEMA from "./fixtures/siteAdmin/schema.json"

const auth = vi.hoisted(() => ({
	isLoggedIn: true,
	status: "ready" as AccountStatus,
	account: null as Account | null,
	isSupporter: false,
	refresh: vi.fn(),
	signOut: vi.fn(),
}))
vi.mock("../services/AuthContext", () => ({ useAccount: () => auth }))
vi.mock("../services/CalculatorContext", () => ({ useCalculatorDataSafe: () => null }))

function account(code: SiteAdmin["code"]): Account {
	return {
		username: "user_a3f9c1", display_name: "", show_supporter_badge: true, avatar_url: null, oshis: [], oshi_slots: 0,
		oshi_variants: false, early_access: false, linked_providers: [], supporter: { is_supporter: false },
		site_admin: { on: true, sections: ["today", "content"], code, unlock: "none" },
	}
}

const RIGHT = "123456"
/** The API's gate, and what reached the routes behind it. */
const server = {
	asks: true,
	good: new Set<string>(),
	setup: false,
	waitSeconds: 0,
	calls: [] as { key: string; unlock: string | undefined }[],
	saved: [] as unknown[],
	issued: 0,
}

const fetchMock = vi.fn()
const answer = (status: number, body: unknown) => ({ ok: status < 400, status, json: async () => body }) as unknown as Response

async function serve(url: string, init: RequestInit = {}): Promise<Response> {
	const path = new URL(url, "http://api.test").pathname.replace(/^.*\/site-admin\//, "")
	const method = init.method ?? "GET"
	const unlock = (init.headers as Record<string, string>)["X-Admin-Unlock"]
	server.calls.push({ key: `${method} ${path}`, unlock })
	if (path === "unlock") {
		if (server.setup) return answer(403, { code: "setup_required", error: "Set up your authenticator first." })
		if (server.waitSeconds) return answer(429, { code: "wait", error: "Wait.", retry_after: server.waitSeconds })
		if ((JSON.parse(init.body as string) as { code: string }).code !== RIGHT) {
			return answer(400, { code: "wrong_code", error: "That code didn't work. Try the next one the app shows." })
		}
		const issued = `proof-${++server.issued}`
		server.good.add(issued)
		return answer(200, { unlock: issued, expires_at: "2027-01-09T00:00:00Z" })
	}
	if (server.asks && !(unlock && server.good.has(unlock))) return answer(403, { code: "code_required", error: "Enter your authenticator code." })
	if (path === "schema") return answer(200, SCHEMA)
	if (path === `bannertimeline/${BANNER.id}`) {
		if (method === "PATCH") server.saved.push(JSON.parse(init.body as string))
		return answer(200, BANNER)
	}
	if (path === "images") {
		server.saved.push(init.body)
		return answer(201, { key: "umas/a.png", url: "/a.png" })
	}
	return answer(404, { error: "Not found." })
}

function renderAdmin(extra?: React.ReactNode, path = "/app") {
	const client = new QueryClient({ defaultOptions: { queries: { retry: false } } })
	render(
		<ThemeProvider>
			<QueryClientProvider client={client}>
				<MemoryRouter initialEntries={[path]}>
					{extra}
					<AdminMount />
				</MemoryRouter>
			</QueryClientProvider>
		</ThemeProvider>,
	)
	return client
}

const dialog = () => screen.findByRole("dialog", { name: "Authenticator Code" })
const noDialog = () => expect(screen.queryByRole("dialog", { name: "Authenticator Code" })).toBeNull()

async function type(code: string) {
	const box = within(await dialog())
	fireEvent.change(box.getByLabelText("Authenticator code"), { target: { value: code } })
	fireEvent.click(box.getByRole("button", { name: "Continue" }))
}

const callsTo = (key: string) => server.calls.filter((call) => call.key === key)

// AdminMount loads these two lazily, and the first load can take longer than a
// waitFor on a busy machine. Loaded here, every test finds them ready.
beforeAll(async () => {
	await Promise.all([import("../components/admin/AdminChrome"), import("../components/admin/AdminCodeDialog")])
}, 60_000)

beforeEach(() => {
	// jsdom has <dialog> but not showModal.
	HTMLDialogElement.prototype.showModal = function () {
		this.setAttribute("open", "")
	}
	HTMLDialogElement.prototype.close = function () {
		this.removeAttribute("open")
	}
	Object.assign(server, { asks: true, good: new Set(), setup: false, waitSeconds: 0, calls: [], saved: [], issued: 0 })
	fetchMock.mockReset().mockImplementation(serve)
	vi.stubGlobal("fetch", fetchMock)
	localStorage.clear()
	resetAdminUnlockForTests()
	resetAdminModeStoreForTests()
	clearAdminFlags()
	auth.account = account("on")
})

afterEach(() => {
	act(() => void closeAdminEditor(true))
	vi.unstubAllGlobals()
})

describe("switching Admin mode on", () => {
	const flip = () => {
		if (!screen.queryByRole("navigation", { name: "Account" })) fireEvent.click(screen.getByRole("button", { name: "Account menu" }))
		fireEvent.click(screen.getByRole("checkbox", { name: "Admin Mode" }))
	}
	const isOn = () => localStorage.getItem(ADMIN_MODE_KEY) === "true"

	it("stays off until a code is right", async () => {
		renderAdmin(<SiteMenu />)
		flip()
		await type("000000")
		expect(await screen.findByRole("alert")).toHaveTextContent("That code didn't work.")
		expect(isOn()).toBe(false)
		await type("123 456")
		await waitFor(() => expect(isOn()).toBe(true))
		noDialog()
		expect(localStorage.getItem(ADMIN_UNLOCK_KEY)).toBe("proof-1")
	})

	it("stays off after Cancel, and asks again the next time", async () => {
		renderAdmin(<SiteMenu />)
		flip()
		fireEvent.click(within(await dialog()).getByRole("button", { name: "Cancel" }))
		await waitFor(noDialog)
		expect(isOn()).toBe(false)
		flip()
		await dialog()
	})

	it.each([["off" as const], [undefined]])("asks nothing when the API says %s, and sends no header", async (code) => {
		// undefined is the API before the code existed.
		auth.account = account(code)
		server.asks = false
		renderAdmin(<SiteMenu />)
		flip()
		await waitFor(() => expect(isOn()).toBe(true))
		await waitFor(() => expect(callsTo("GET schema")).toHaveLength(1))
		noDialog()
		expect(server.calls.every((call) => call.unlock === undefined)).toBe(true)
		expect(callsTo("POST unlock")).toHaveLength(0)
	})

	it("forgets the code when switched off", async () => {
		act(() => setAdminUnlock("proof-0"))
		act(() => setAdminMode(true))
		act(() => setAdminMode(false))
		expect(localStorage.getItem(ADMIN_UNLOCK_KEY)).toBeNull()
	})

	it("sends someone with no authenticator to the Django admin, and takes a code once they have one", async () => {
		auth.account = account("setup")
		renderAdmin(<SiteMenu />)
		flip()
		const box = within(await screen.findByRole("dialog", { name: "Set Up Your Authenticator First" }))
		expect(box.getByRole("link", { name: "Open the Django admin" })).toHaveAttribute("href", expect.stringContaining("/admin/"))
		fireEvent.click(box.getByRole("button", { name: "Enter a code" }))
		await type(RIGHT)
		await waitFor(() => expect(isOn()).toBe(true))
	})

	it("says how long to wait after too many wrong codes", async () => {
		server.waitSeconds = 16
		renderAdmin(<SiteMenu />)
		flip()
		await type(RIGHT)
		expect(await screen.findByRole("alert")).toHaveTextContent("Too many wrong codes. Try again in 16 seconds.")
		expect(screen.getByRole("button", { name: "Continue" })).toBeDisabled()
	})
})

describe("a save when the code has run out", () => {
	async function openWithEdit() {
		server.good.add("old")
		act(() => setAdminUnlock("old"))
		act(() => setAdminMode(true))
		act(() => setAdminView(true))
		renderAdmin()
		await waitFor(() => expect(callsTo("GET schema").length).toBeGreaterThan(0))
		act(() => openAdminEditor("bannertimeline", String(BANNER.id)))
		fireEvent.change(await screen.findByLabelText(/^Name/), { target: { value: "Renamed" } })
		server.good.clear()
		fireEvent.click(screen.getByRole("button", { name: /^Save/ }))
	}

	it("waits for the code, then goes through once with what was typed", async () => {
		await openWithEdit()
		await type(RIGHT)
		await waitFor(() => expect(server.saved).toHaveLength(1))
		expect(server.saved[0]).toMatchObject({ fields: { name: "Renamed" } })
		await waitFor(noDialog)
		expect(server.saved).toHaveLength(1)
	})

	it("keeps the typed words on Cancel, says so, and can be saved again", async () => {
		await openWithEdit()
		fireEvent.click(within(await dialog()).getByRole("button", { name: "Cancel" }))
		expect(await screen.findByText("Not saved. It needs your code.")).toBeInTheDocument()
		expect(screen.getByLabelText(/^Name/)).toHaveValue("Renamed")
		expect(server.saved).toHaveLength(0)
		fireEvent.click(screen.getByRole("button", { name: /^Save/ }))
		await type(RIGHT)
		await waitFor(() => expect(server.saved).toHaveLength(1))
	})
})

describe("calls refused together", () => {
	it("open one dialog and all go on after it", async () => {
		renderAdmin()
		const both = Promise.all([
			siteAdminFetch(`bannertimeline/${BANNER.id}`, { method: "PATCH", body: {} }),
			siteAdminFetch(`bannertimeline/${BANNER.id}`, { method: "PATCH", body: {} }),
		])
		await type(RIGHT)
		await both
		expect(callsTo("POST unlock")).toHaveLength(1)
		expect(server.saved).toHaveLength(2)
	})

	it("use a code another tab typed, without asking", async () => {
		renderAdmin()
		server.good.add("other-tab")
		fetchMock.mockImplementationOnce(async (url: string, init: RequestInit) => {
			const refused = await serve(url, init)
			localStorage.setItem(ADMIN_UNLOCK_KEY, "other-tab")
			return refused
		})
		await siteAdminFetch(`bannertimeline/${BANNER.id}`, { method: "PATCH", body: {} })
		noDialog()
		expect(server.calls.map((call) => call.unlock)).toEqual([undefined, "other-tab"])
	})

	it("go on when another tab types one while the dialog is up", async () => {
		renderAdmin()
		const save = siteAdminFetch(`bannertimeline/${BANNER.id}`, { method: "PATCH", body: {} })
		await dialog()
		server.good.add("other-tab")
		localStorage.setItem(ADMIN_UNLOCK_KEY, "other-tab")
		act(() => void window.dispatchEvent(new StorageEvent("storage", { key: ADMIN_UNLOCK_KEY, newValue: "other-tab" })))
		await save
		await waitFor(noDialog)
	})

	it("stop at one retry when the server refuses a fresh code too", async () => {
		renderAdmin()
		const save = siteAdminFetch(`bannertimeline/${BANNER.id}`, { method: "PATCH", body: {} })
		const refused = expect(save).rejects.toThrow("Not saved. It needs your code.")
		await dialog()
		act(() => setAdminUnlock("nobody-knows-this-one"))
		await refused
		expect(callsTo(`PATCH bannertimeline/${BANNER.id}`)).toHaveLength(2)
		await waitFor(noDialog)
	})

	it("leave the queue when they are aborted", async () => {
		renderAdmin()
		const stop = new AbortController()
		const read = siteAdminFetch("schema", { ask: "always", signal: stop.signal })
		const left = expect(read).rejects.toBeDefined()
		await dialog()
		act(() => stop.abort())
		await left
	})

	it("send an upload again with the same file", async () => {
		renderAdmin()
		const file = new File(["x"], "a.png", { type: "image/png" })
		const upload = uploadImage("umas/", file)
		await type(RIGHT)
		expect(await upload).toEqual({ key: "umas/a.png", url: "/a.png" })
		expect((server.saved[0] as FormData).get("file")).toBeInstanceOf(File)
	})
})

describe("a read", () => {
	it("asks nobody outside Admin view", async () => {
		act(() => setAdminMode(true))
		renderAdmin()
		await waitFor(() => expect(callsTo("GET schema")).toHaveLength(1))
		await expect(siteAdminFetch("schema")).rejects.toThrow("Enter your authenticator code.")
		noDialog()
	})

	it("asks once in Admin view; after Cancel the bar's button asks, and only what was refused is read again", async () => {
		act(() => setAdminMode(true))
		act(() => setAdminView(true))
		renderAdmin()
		fireEvent.click(within(await dialog()).getByRole("button", { name: "Cancel" }))
		const enter = await screen.findByRole("button", { name: "Enter code" })
		await expect(siteAdminFetch("schema")).rejects.toThrow("Enter your authenticator code.")
		noDialog()
		fireEvent.click(enter)
		const before = callsTo("GET schema").length
		await type(RIGHT)
		await waitFor(() => expect(callsTo("GET schema").length).toBeGreaterThan(before))
		await waitFor(() => expect(screen.queryByRole("button", { name: "Enter code" })).toBeNull())
	})

	it("that runs while someone types never asks", async () => {
		act(() => setAdminMode(true))
		act(() => setAdminView(true))
		await expect(siteAdminFetch("x/1/impact", { method: "POST", body: {}, ask: "never" })).rejects.toThrow()
		renderAdmin()
		expect(auth.refresh).not.toHaveBeenCalled()
	})
})

describe("the sign-in", () => {
	it("takes the code with it: signing out, and signing in as someone else", () => {
		setAuthToken("first")
		setAdminUnlock("proof-0")
		clearAuthToken()
		expect(localStorage.getItem(ADMIN_UNLOCK_KEY)).toBeNull()
		setAuthToken("first")
		setAdminUnlock("proof-0")
		setAuthToken("second")
		expect(localStorage.getItem(ADMIN_UNLOCK_KEY)).toBeNull()
		setAdminUnlock("proof-0")
		clearAdminFlags()
		expect(localStorage.getItem(ADMIN_UNLOCK_KEY)).toBeNull()
	})
})
