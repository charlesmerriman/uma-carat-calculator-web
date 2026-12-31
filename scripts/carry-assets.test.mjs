// @vitest-environment node
//
// The carry of older releases' files (carry-assets.mjs): the rules as plain
// functions, then the whole step over a temporary dist/ and a made-up live site.
import { existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from "node:fs"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"
import {
	HISTORY_FILE,
	KEEP_DAYS,
	assetNamesIn,
	carryAssets,
	isAssetName,
	isAssetResponse,
	parseHistory,
	planCarry,
} from "./carry-assets.mjs"

const NOW = new Date("2026-12-31T12:00:00.000Z")
const daysAgo = (days) => new Date(NOW - days * 24 * 60 * 60 * 1000).toISOString()

describe("isAssetName", () => {
	it.each(["index-CbrhdgcN.js", "collection.worker-B9GLnevj.js", "a-_x-y6.css"])("takes %s", (name) => {
		expect(isAssetName(name)).toBe(true)
	})
	it.each(["../index.html", "a/b.js", ".env", "a\\b.js", "", null, 7])("refuses %s", (name) => {
		expect(isAssetName(name)).toBe(false)
	})
})

describe("isAssetResponse", () => {
	it("refuses the catch-all's HTML under every kind of name", () => {
		for (const name of ["a.js", "a.css", "a.woff2", "a.svg"]) expect(isAssetResponse(name, "text/html; charset=utf-8")).toBe(false)
	})
	it("wants a script to be a script and a stylesheet a stylesheet", () => {
		expect(isAssetResponse("a.js", "text/javascript; charset=utf-8")).toBe(true)
		expect(isAssetResponse("a.js", "text/plain")).toBe(false)
		expect(isAssetResponse("a.css", "text/css")).toBe(true)
		expect(isAssetResponse("a.css", "text/javascript")).toBe(false)
		expect(isAssetResponse("a.woff2", "font/woff2")).toBe(true)
		expect(isAssetResponse("a.woff2", null)).toBe(false)
	})
})

describe("assetNamesIn", () => {
	it("reads HTML, stylesheets, imports, the preload list and workers", () => {
		expect(assetNamesIn('<script src="/assets/index-CbrhdgcN.js"></script><link href="/assets/index-DWgbsg5a.css">')).toEqual([
			"index-CbrhdgcN.js",
			"index-DWgbsg5a.css",
		])
		expect(assetNamesIn("src:url(/assets/nunito-latin-wght-normal-BzFMHfZw.woff2)format('woff2')")).toEqual([
			"nunito-latin-wght-normal-BzFMHfZw.woff2",
		])
		expect(assetNamesIn('import{a}from"./index-DS7Woj18.js";import(`./es-9q-vN3Sd.js`)')).toEqual(["index-DS7Woj18.js", "es-9q-vN3Sd.js"])
		expect(assetNamesIn('["assets/AdminDialog-B7gN3cbP.css"],new URL("/assets/collection.worker-B9GLnevj.js",u)')).toEqual([
			"AdminDialog-B7gN3cbP.css",
			"collection.worker-B9GLnevj.js",
		])
	})
	it("names each file once and leaves other addresses alone", () => {
		expect(assetNamesIn('"./a-12345678.js" "./a-12345678.js" "/site-card.png" "./notes.js"')).toEqual(["a-12345678.js"])
	})
})

describe("parseHistory", () => {
	it("is null for the shell's HTML and for JSON that isn't a list", () => {
		for (const text of ["<!doctype html><div id=root></div>", "null", "[]", '{"files":"a.js"}', '{"files":[]}']) {
			expect(parseHistory(text)).toBeNull()
		}
	})
	it("drops names that aren't file names and carried files with no real date", () => {
		const text = JSON.stringify({
			files: ["a-12345678.js", "../spa.html"],
			carried: [{ file: "b-12345678.js", replaced: daysAgo(1) }, { file: "c-12345678.js", replaced: "soon" }, null],
		})
		expect(parseHistory(text)).toEqual({ files: ["a-12345678.js"], carried: [{ file: "b-12345678.js", replaced: daysAgo(1) }] })
	})
})

describe("planCarry", () => {
	it("dates the live release's files now, keeps older dates, and lists the newest first", () => {
		const live = { files: ["same.js", "gone.js"], carried: [{ file: "older.js", replaced: daysAgo(2) }] }
		expect(planCarry(live, ["same.js", "new.js"], NOW)).toEqual([
			{ file: "gone.js", replaced: NOW.toISOString() },
			{ file: "older.js", replaced: daysAgo(2) },
		])
	})
	it(`lets a file go ${KEEP_DAYS} days after it was replaced`, () => {
		const carried = [{ file: "in.js", replaced: daysAgo(KEEP_DAYS - 0.1) }, { file: "out.js", replaced: daysAgo(KEEP_DAYS) }]
		expect(planCarry({ files: [], carried }, [], NOW).map(({ file }) => file)).toEqual(["in.js"])
	})
	it("doesn't carry an older file this build has again", () => {
		expect(planCarry({ files: [], carried: [{ file: "back.js", replaced: daysAgo(1) }] }, ["back.js"], NOW)).toEqual([])
	})
	it("stops at a set number of files", () => {
		const files = Array.from({ length: 1600 }, (_, at) => `f${at}.js`)
		expect(planCarry({ files, carried: [] }, [], NOW)).toHaveLength(1500)
	})
})

describe("carryAssets", () => {
	let dist
	const log = { log: vi.fn(), warn: vi.fn() }

	beforeEach(() => {
		dist = mkdtempSync(join(tmpdir(), "carry-"))
		mkdirSync(join(dist, "assets"))
		writeFileSync(join(dist, "assets", "index-NEWNEWNE.js"), "new")
		vi.clearAllMocks()
	})
	afterEach(() => rmSync(dist, { recursive: true, force: true }))

	const TYPES = { js: "text/javascript", css: "text/css", json: "application/json", html: "text/html" }
	/** A live site with these files; anything else gets the shell with a 200, as the real host answers. */
	const liveSite = (files) =>
		vi.fn(async (url) => {
			const { pathname } = new URL(url)
			const body = files[pathname]
			const type = pathname === "/" || body === undefined ? "html" : pathname.split(".").pop()
			return new Response(body ?? "<!doctype html><div id=root></div>", { headers: { "content-type": TYPES[type] } })
		})
	const run = (fetchImpl) => carryAssets({ dist, origin: "https://live.test", fetchImpl, now: NOW, log })
	const history = () => JSON.parse(readFileSync(join(dist, HISTORY_FILE), "utf8"))
	const assets = () => readdirSync(join(dist, "assets")).sort()

	it("copies in what the live list names, and publishes both lists for the next build", async () => {
		const live = { files: ["index-OLDOLDOL.js"], carried: [{ file: "lazy-OLDEROLD.js", replaced: daysAgo(3) }, { file: "lazy-ANCIENTT.js", replaced: daysAgo(30) }] }
		const fetchImpl = liveSite({
			[`/${HISTORY_FILE}`]: JSON.stringify(live),
			"/assets/index-OLDOLDOL.js": "old",
			"/assets/lazy-OLDEROLD.js": "older",
			"/assets/lazy-ANCIENTT.js": "ancient",
		})
		await run(fetchImpl)
		expect(assets()).toEqual(["index-NEWNEWNE.js", "index-OLDOLDOL.js", "lazy-OLDEROLD.js"])
		expect(readFileSync(join(dist, "assets", "index-OLDOLDOL.js"), "utf8")).toBe("old")
		expect(history()).toEqual({
			built: NOW.toISOString(),
			files: ["index-NEWNEWNE.js"],
			carried: [
				{ file: "index-OLDOLDOL.js", replaced: NOW.toISOString() },
				{ file: "lazy-OLDEROLD.js", replaced: daysAgo(3) },
			],
		})
		// Every request goes past the edge.
		for (const [url] of fetchImpl.mock.calls) expect(new URL(url).search).toBe(`?carry=${NOW.getTime()}`)
	})

	it("follows the names from the home page when the list answers with the shell", async () => {
		await run(
			liveSite({
				"/": '<script src="/assets/index-OLDOLDOL.js"></script><link href="/assets/index-OLDSTYLE.css">',
				"/assets/index-OLDOLDOL.js": 'import("./lazy-LAZYLAZY.js");const later="./gone-GONEGONE.js"',
				"/assets/index-OLDSTYLE.css": "body{}",
				"/assets/lazy-LAZYLAZY.js": 'import"./index-OLDOLDOL.js"',
			}),
		)
		expect(assets()).toEqual(["index-NEWNEWNE.js", "index-OLDOLDOL.js", "index-OLDSTYLE.css", "lazy-LAZYLAZY.js"])
		// The shell came back for this one, so it is neither saved nor listed.
		expect(history().carried.map(({ file }) => file)).not.toContain("gone-GONEGONE.js")
		expect(log.warn).toHaveBeenCalledOnce()
	})

	it("never overwrites this build's own file", async () => {
		await run(liveSite({ [`/${HISTORY_FILE}`]: '{"files":["index-NEWNEWNE.js"]}', "/assets/index-NEWNEWNE.js": "live" }))
		expect(readFileSync(join(dist, "assets", "index-NEWNEWNE.js"), "utf8")).toBe("new")
	})

	it.each([
		["is down", async () => { throw new TypeError("fetch failed") }],
		["answers 503", async () => new Response("", { status: 503 })],
		["answers the shell for everything", liveSite({})],
	])("only warns when the live site %s, and still publishes its own list", async (_, fetchImpl) => {
		await expect(run(fetchImpl)).resolves.toBeUndefined()
		expect(log.warn).toHaveBeenCalledOnce()
		expect(assets()).toEqual(["index-NEWNEWNE.js"])
		expect(history()).toEqual({ built: NOW.toISOString(), files: ["index-NEWNEWNE.js"], carried: [] })
	})

	it("only warns when dist can't be written", async () => {
		await expect(carryAssets({ dist: join(dist, "assets", "index-NEWNEWNE.js"), origin: "https://live.test", fetchImpl: liveSite({}), now: NOW, log })).resolves.toBeUndefined()
		expect(log.warn).toHaveBeenCalledOnce()
		expect(existsSync(join(dist, HISTORY_FILE))).toBe(false)
	})
})
