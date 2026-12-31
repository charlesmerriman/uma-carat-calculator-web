// @vitest-environment node
//
// index.html's inline script that reloads a page once when its own stylesheet or
// entry script is gone. Run here against a small stand-in for the browser; which
// events real browsers fire is written beside the script.
import { describe, expect, it } from "vitest"
import html from "../../index.html?raw"

const script = [...html.matchAll(/<script>([\s\S]*?)<\/script>/g)].map((match) => match[1]).find((text) => text.includes("_fresh=")) ?? ""

const ORIGIN = "https://site.test"
type Listener = (event: { type: string; target: unknown }) => void

const entry = { tagName: "SCRIPT", src: `${ORIGIN}/assets/index-OLD.js` }
const sheet = (rules = 1) => ({ tagName: "LINK", rel: "stylesheet", href: `${ORIGIN}/assets/index-OLD.css`, sheet: { cssRules: { length: rules } } })

/** One tab: `open` runs the script on an address, as a fresh document in the same tab would. */
function makeTab({ storage = true, onLine = true } = {}) {
	const notes = new Map<string, string>()
	const guard = () => { if (!storage) throw new Error("blocked") }
	const sessionStorage = {
		getItem: (key: string) => { guard(); return notes.get(key) ?? null },
		setItem: (key: string, value: string) => { guard(); notes.set(key, value) },
		removeItem: (key: string) => { guard(); notes.delete(key) },
	}
	return function open(address: string, parsed: unknown[] = [entry]) {
		const url = new URL(address, ORIGIN)
		const reloads: string[] = []
		const listeners: Record<string, Listener[]> = {}
		const location = {
			origin: url.origin, pathname: url.pathname, search: url.search, hash: url.hash,
			replace: (to: string) => { reloads.push(to) },
		}
		const history = {
			state: null,
			replaceState: (_state: unknown, _title: string, to: string) => {
				const next = new URL(to)
				Object.assign(location, { pathname: next.pathname, search: next.search, hash: next.hash })
			},
		}
		const document = {
			addEventListener: (type: string, listener: Listener) => { (listeners[type] ??= []).push(listener) },
			querySelectorAll: () => parsed,
		}
		new Function("document", "location", "history", "sessionStorage", "navigator", script)(document, location, history, sessionStorage, { onLine })
		const fire = (type: string, target: unknown = null) => listeners[type]?.forEach((listener) => listener({ type, target }))
		return { fire, reloads, shown: () => location.pathname + location.search + location.hash }
	}
}

describe("the stale page script in index.html", () => {
	it("runs before Analytics and Raptive, which read the address", () => {
		expect(script).not.toBe("")
		expect(html.indexOf(script)).toBeLessThan(html.indexOf("googletagmanager.com/gtag/js"))
		expect(html.indexOf(script)).toBeLessThan(html.indexOf("<!-- Raptive Head Tag Manual -->"))
	})

	it("reloads for a missing entry script, keeping the address and adding the throwaway query", () => {
		const page = makeTab()("/app/pvp?event=cm-21&view=team#top")
		page.fire("error", entry)
		expect(page.reloads).toHaveLength(1)
		expect(page.reloads[0]).toMatch(/^https:\/\/site\.test\/app\/pvp\?event=cm-21&view=team&_fresh=[a-z0-9]+#top$/)
	})

	it("reloads for a stylesheet that fails, or loads empty as Chrome reports it", () => {
		const failed = makeTab()("/")
		failed.fire("error", sheet())
		expect(failed.reloads).toHaveLength(1)
		const empty = makeTab()("/")
		empty.fire("load", sheet(0))
		expect(empty.reloads).toHaveLength(1)
	})

	it("reloads for one of the page's own code files, which the document asks for ahead of the app", () => {
		const page = makeTab()("/app/timeline")
		const link = { tagName: "LINK", rel: "modulepreload", href: `${ORIGIN}/assets/Timeline-OLD.js` }
		page.fire("load", link)
		expect(page.reloads).toEqual([])
		page.fire("error", link)
		expect(page.reloads).toHaveLength(1)
	})

	it("reloads once when both files are gone", () => {
		const page = makeTab()("/")
		page.fire("error", entry)
		page.fire("error", sheet())
		expect(page.reloads).toHaveLength(1)
	})

	it("leaves a healthy page, other sites' files and script errors alone", () => {
		const page = makeTab()("/")
		page.fire("load", sheet())
		page.fire("load", entry)
		page.fire("error", { tagName: "SCRIPT", src: "https://ads.example/assets/ads.js" })
		page.fire("error", { tagName: "IMG", src: `${ORIGIN}/assets/a.png` })
		expect(page.reloads).toEqual([])
	})

	it("ignores a file the app added later, and still counts the page's own", () => {
		const own = sheet()
		const page = makeTab()("/", [entry, own])
		page.fire("readystatechange")
		page.fire("error", { ...sheet(), href: `${ORIGIN}/assets/LazyPage-OLD.css` })
		expect(page.reloads).toEqual([])
		page.fire("error", own)
		expect(page.reloads).toHaveLength(1)
	})

	it("takes the query off the address again, and only that one", () => {
		expect(makeTab()("/?a=1&_fresh=abc&b=%20x#h").shown()).toBe("/?a=1&b=%20x#h")
		expect(makeTab()("/?_fresh=abc").shown()).toBe("/")
		expect(makeTab()("/?a_fresh=1").shown()).toBe("/?a_fresh=1")
	})

	it.each([true, false])("stops after one reload when the files stay gone (sessionStorage works: %s)", (storage) => {
		const open = makeTab({ storage })
		const first = open("/about")
		first.fire("error", entry)
		const second = open(first.reloads[0])
		second.fire("error", entry)
		expect(second.reloads).toEqual([])
	})

	it("stops after one reload when something strips the query", () => {
		const open = makeTab()
		open("/about").fire("error", entry)
		const second = open("/about")
		second.fire("error", entry)
		expect(second.reloads).toEqual([])
	})

	it("tries again on a later refresh, since the edge may still hold the old page", () => {
		const open = makeTab()
		const first = open("/")
		first.fire("error", entry)
		open(first.reloads[0])
		const refreshed = open("/")
		refreshed.fire("error", entry)
		expect(refreshed.reloads).toHaveLength(1)
	})

	it("does nothing while offline", () => {
		const page = makeTab({ onLine: false })("/")
		page.fire("error", entry)
		expect(page.reloads).toEqual([])
	})

	it("doesn't replay a sign-in code for a stylesheet, but does when the app never ran", () => {
		const page = makeTab()("/auth/callback?code=c&state=s")
		page.fire("error", sheet())
		expect(page.reloads).toEqual([])
		page.fire("error", entry)
		expect(page.reloads).toHaveLength(1)
	})
})
