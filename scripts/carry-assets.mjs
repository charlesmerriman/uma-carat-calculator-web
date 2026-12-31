/**
 * Keeps the previous releases' hashed files in dist/assets for a while.
 *
 * WHY THIS EXISTS
 *
 * The host's edge keeps a page for up to a day (`s-maxage=86400`), and each build
 * names its bundle by its content, so a release removes every file the last one's
 * pages ask for. On 2026-12-30 a visitor got the home page with no styles and no
 * code after a release: most likely their edge location still held the old page,
 * and its files were gone. A tab left open meets the same gap when it loads a lazy
 * chunk. So the build asks the LIVE site what it serves and copies in whatever
 * this build doesn't have.
 *
 * HOW IT KNOWS THE NAMES
 *
 * Every build publishes /asset-history.json: its own files, and the ones it
 * carried with the time each was replaced. The next build reads it. A live site
 * without one (the first run, a rollback) is crawled instead: the names in its home
 * page, then the names inside those scripts and stylesheets.
 *
 * THE CATCH-ALL
 *
 * The host answers a missing file with 200 and the empty HTML shell, never a 404.
 * So nothing here trusts a status: a file is kept only when its content type fits
 * its name (isAssetResponse), or a page would be saved as a script.
 *
 * NEVER A REASON TO FAIL A BUILD, unlike everything in prerender.mjs. A live site
 * that is down, slow or odd means a warning and fewer carried files, because the
 * release being built may be the one that fixes it.
 */
import { mkdirSync, readdirSync, writeFileSync } from "node:fs"
import { join } from "node:path"

export const HISTORY_FILE = "asset-history.json"

/**
 * Days a file stays after the release that replaced it. The edge needs one; the
 * rest is for tabs left open. Days rather than a number of releases, because two
 * releases can be an hour apart.
 */
export const KEEP_DAYS = 7

/**
 * The most files carried at once, newest first, so a week of many releases can't grow
 * dist without end. A release replaces about 110 now that each page is its own file
 * (vite.chunks.ts), and the busiest week so far had 14 releases.
 */
const MAX_FILES = 1500

/** Each answers in about 0.15 s, so the most there can be still fit in TOTAL_MS. */
const PARALLEL = 10
const REQUEST_MS = 10_000
/** For the whole carry. What hasn't arrived by then is left out. */
const TOTAL_MS = 60_000

const DAY_MS = 24 * 60 * 60 * 1000

/** A bare file name. The names come off the network and become paths, so no slash and no leading dot. */
export function isAssetName(name) {
	return typeof name === "string" && /^[\w-][\w.-]*\.\w+$/.test(name)
}

/** Whether an answer really is the file asked for, and not the catch-all's HTML. */
export function isAssetResponse(name, contentType) {
	const type = (contentType ?? "").toLowerCase()
	if (type === "" || type.includes("text/html")) return false
	if (/\.m?js$/.test(name)) return type.includes("javascript")
	if (name.endsWith(".css")) return type.includes("text/css")
	return true
}

/**
 * The hashed files a page, script or stylesheet names: "/assets/x-<hash>.js" in
 * HTML and CSS, "assets/x-<hash>.js" in Vite's preload list, "./x-<hash>.js" in an
 * import. The eight-character hash keeps ordinary strings out.
 */
export function assetNamesIn(text) {
	const found = text.matchAll(/(?:assets\/|["'`(]\.\/)([\w.-]+-[\w-]{8}\.\w+)/g)
	return [...new Set([...found].map((match) => match[1]))].filter(isAssetName)
}

/** The live site's list as { files, carried }, or null for anything that isn't one (the shell's HTML included). */
export function parseHistory(text) {
	let body
	try {
		body = JSON.parse(text)
	} catch {
		return null
	}
	if (!Array.isArray(body?.files)) return null
	const files = body.files.filter(isAssetName)
	if (files.length === 0) return null
	const carried = (Array.isArray(body.carried) ? body.carried : []).filter(
		(entry) => isAssetName(entry?.file) && !Number.isNaN(Date.parse(entry.replaced)),
	)
	return { files, carried }
}

/**
 * What to carry: every file the live site has and this build doesn't, newest
 * first. A file from the live release itself is replaced by this build, now; one it
 * was already carrying keeps its date, and is dropped KEEP_DAYS after it.
 */
export function planCarry(live, own, now) {
	const mine = new Set(own)
	const replaced = new Map()
	for (const file of live.files) replaced.set(file, now.toISOString())
	for (const entry of live.carried) if (!replaced.has(entry.file)) replaced.set(entry.file, entry.replaced)
	return [...replaced]
		.map(([file, at]) => ({ file, replaced: at }))
		.filter(({ file, replaced: at }) => !mine.has(file) && now - Date.parse(at) < KEEP_DAYS * DAY_MS)
		.sort((a, b) => Date.parse(b.replaced) - Date.parse(a.replaced))
		.slice(0, MAX_FILES)
}

/** Runs `job` over `items`, a few at a time. */
async function inParallel(items, job) {
	const queue = [...items]
	const worker = async () => {
		while (queue.length > 0) await job(queue.shift())
	}
	await Promise.all(Array.from({ length: PARALLEL }, worker))
}

/** The live site, read past its edge: the edge caches by full address, so a new query always reaches the origin. */
function liveSite(origin, now, fetchImpl) {
	const deadline = AbortSignal.timeout(TOTAL_MS)
	const get = async (path, triesLeft = 1) => {
		try {
			const response = await fetchImpl(`${origin}${path}?carry=${now.getTime()}`, {
				signal: AbortSignal.any([deadline, AbortSignal.timeout(REQUEST_MS)]),
			})
			if (!response.ok) throw new Error(`${path} answered ${response.status}`)
			return response
		} catch (error) {
			if (triesLeft === 0 || deadline.aborted) throw error
			return get(path, triesLeft - 1)
		}
	}
	const asset = async (name) => {
		const response = await get(`/assets/${name}`)
		if (!isAssetResponse(name, response.headers.get("content-type"))) throw new Error(`${name} is not there`)
		return Buffer.from(await response.arrayBuffer())
	}
	return { get, asset }
}

/** Every file the live site's home page leads to, for a live build that publishes no list. */
async function crawl(site) {
	const seen = new Set()
	let next = assetNamesIn(await (await site.get("/")).text())
	while (next.length > 0) {
		for (const name of next) seen.add(name)
		const named = new Set()
		await inParallel(next.filter((name) => /\.(m?js|css)$/.test(name)), async (name) => {
			try {
				for (const inner of assetNamesIn((await site.asset(name)).toString("utf8"))) named.add(inner)
			} catch {
				// Counted when the carry itself asks for it again.
			}
		})
		next = [...named].filter((name) => !seen.has(name))
	}
	if (seen.size === 0) throw new Error("its home page names no files")
	return { files: [...seen], carried: [] }
}

/**
 * Publishes this build's list and copies the live site's older files in beside it.
 * Resolves whatever happens; `fetchImpl`, `now` and `log` are there for the tests.
 */
export async function carryAssets({ dist, origin, fetchImpl = fetch, now = new Date(), log = console }) {
	const started = Date.now()
	try {
		const folder = join(dist, "assets")
		mkdirSync(folder, { recursive: true })
		// Read before anything is copied in, so the list is only ever this build's own.
		const own = readdirSync(folder).filter(isAssetName).sort()
		const publish = (carried) =>
			writeFileSync(join(dist, HISTORY_FILE), JSON.stringify({ built: now.toISOString(), files: own, carried }))
		// Now as well as at the end: the next build needs it even if the live site can't be read.
		publish([])

		const site = liveSite(origin, now, fetchImpl)
		const live = parseHistory(await (await site.get(`/${HISTORY_FILE}`)).text())
		if (!live) log.log(`carry-assets: ${origin} publishes no ${HISTORY_FILE}; reading the names from its pages`)
		const plan = planCarry(live ?? (await crawl(site)), own, now)

		const saved = new Set()
		const problems = []
		let bytes = 0
		await inParallel(plan, async ({ file }) => {
			try {
				const body = await site.asset(file)
				writeFileSync(join(folder, file), body, { flag: "wx" })
				saved.add(file)
				bytes += body.length
			} catch (error) {
				problems.push(error.message)
			}
		})
		publish(plan.filter(({ file }) => saved.has(file)))

		const seconds = ((Date.now() - started) / 1000).toFixed(1)
		log.log(
			`carry-assets: ${saved.size} older files from ${origin} (${(bytes / 1e6).toFixed(1)} MB) beside this build's ${own.length}, in ${seconds} s`,
		)
		if (problems.length > 0) log.warn(`carry-assets: ${problems.length} older files left out; the first: ${problems[0]}`)
	} catch (error) {
		log.warn(`carry-assets: skipped, the build carries on: ${error.cause?.message ?? error.message}`)
	}
}
