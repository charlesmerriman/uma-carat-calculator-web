/**
 * Which file each module is built into (vite.config.ts).
 *
 * WHY THE BUILD NEEDS TELLING
 *
 * Each page is a file of its own (src/views/pages.ts), so a visit downloads its
 * page and not the whole site. Left alone, Rollup then gives every different SET
 * of pages that shares something its own file: 250 files, most of them a few
 * lines, and over 100 requests to open the Calculator. So the shared parts are
 * gathered:
 *
 *   framework, floating   packages nearly every page needs. They change only when
 *            a package is updated, so a returning reader keeps them through a
 *            release
 *   index    what every address needs, what the text pages share with /app, and
 *            every icon (about 200 bytes each, and most pages want a few)
 *   shared   what at least SHARED_BY of the pages under /app use, and small things
 *            WANTED_BY files use: one each would cost more than the bytes
 *
 * The rest is Rollup's to split: something big that a few pages share, like the
 * course map. Put in `shared`, everyone would download it.
 *
 * NO FILE MAY NEED ANOTHER THAT NEEDS IT BACK: which of two such files runs first
 * is luck, and the wrong order is a blank site. So a module is only ever gathered
 * together with everything of ours it imports, or into a file those are already
 * in; and `experimentalMinChunkSize`, Rollup's own way to fold small files, is
 * left off, because it made two such loops here (2026-12-30). The build fails on
 * one (pageFiles, below).
 */
import type { ManualChunkMeta, OutputChunk, OutputOptions } from "rollup"
import type { Plugin } from "vite"

const SHARED_BY = 7
/** How much source, with all it brings along, still counts as small. */
const SMALL = 6_000
/** Fewer files than this wanting a small thing, and it stays with them. */
const WANTED_BY = 3

const ENTRY = /\/index\.html$/
const PAGES = /\/src\/views\/pages\.ts$/
/** The pages outside /app that a first visit often lands on. */
const FRONT = /\/src\/components\/(home\/HomePage\.tsx|info\/infoPages\.ts|legal\/legalPages\.ts)$/
/** In pages.ts too, and not pages a player goes between. */
const NOT_COUNTED = /\/src\/components\/(account|admin)\/|\/(TeamDrawer|RankingsDock|HoverCardLayer)\.tsx$/

/** A page's own stylesheet comes with the page. */
const STYLES = /\.css$/
const PACKAGE = /\/node_modules\//
const FRAMEWORK = /\/node_modules\/(react|react-dom|scheduler|react-router|react-router-dom|sonner|@tanstack\/(react-query|query-core))\//
const FLOATING = /\/node_modules\/(@floating-ui|tabbable)\//
const LUCIDE = /\/node_modules\/lucide-react\//
/** The faces main.tsx imports: in the one stylesheet, where a page's first paint finds them. */
const FONT = /\/node_modules\/@fontsource-variable\//

function packageGroup(id: string): string | undefined {
	if (FRAMEWORK.test(id)) return "framework"
	if (FLOATING.test(id)) return "floating"
	if (LUCIDE.test(id) || FONT.test(id)) return "index"
	return undefined
}

function group({ getModuleIds, getModuleInfo }: ManualChunkMeta): Map<string, string> {
	const importsOf = (id: string) => getModuleInfo(id)?.importedIds ?? []
	/** `start` and everything of ours it brings along. Not the packages': their front files name all they have, used or not. */
	const withImports = (start: string): Set<string> => {
		const seen = new Set<string>()
		const queue = [start]
		for (let id = queue.pop(); id !== undefined; id = queue.pop()) {
			if (seen.has(id) || PACKAGE.test(id)) continue
			seen.add(id)
			queue.push(...importsOf(id))
		}
		return seen
	}

	const ids = [...getModuleIds()]
	const groups = new Map<string, string>()
	const entry = ids.find((id) => ENTRY.test(id))
	const table = ids.find((id) => PAGES.test(id))
	// A worker's build has neither: leave it be.
	if (!entry || !table) return groups

	for (const id of ids) {
		const name = packageGroup(id)
		if (name) groups.set(id, name)
	}
	for (const id of withImports(entry)) groups.set(id, "index")

	const pages = getModuleInfo(table)?.dynamicallyImportedIds ?? []
	const front = new Set(pages.filter((id) => FRONT.test(id)).flatMap((id) => [...withImports(id)]))
	const gather = (id: string) => {
		if (!groups.has(id)) groups.set(id, front.has(id) ? "index" : "shared")
	}

	const pagesUsing = new Map<string, number>()
	for (const page of pages.filter((id) => !FRONT.test(id) && !NOT_COUNTED.test(id))) {
		for (const id of withImports(page)) pagesUsing.set(id, (pagesUsing.get(id) ?? 0) + 1)
	}
	for (const [id, count] of pagesUsing) if (count >= SHARED_BY) gather(id)

	// The small things several files want, of any kind but the staff's.
	const loadedAlone = new Set(ids.flatMap((id) => (PACKAGE.test(id) ? [] : (getModuleInfo(id)?.dynamicallyImportedIds ?? []))))
	const filesUsing = new Map<string, number>()
	for (const start of loadedAlone) {
		if (start.includes("/components/admin/")) continue
		for (const id of withImports(start)) filesUsing.set(id, (filesUsing.get(id) ?? 0) + 1)
	}
	for (const [id, count] of filesUsing) {
		if (count < WANTED_BY || groups.has(id) || loadedAlone.has(id)) continue
		const along = [...withImports(id)].filter((each) => !groups.has(each))
		const bringsPackage = along.some((each) => importsOf(each).some((to) => PACKAGE.test(to) && !groups.has(to)))
		const size = along.reduce((sum, each) => sum + (getModuleInfo(each)?.code?.length ?? 0), 0)
		if (!bringsPackage && !along.some((each) => STYLES.test(each)) && size <= SMALL) along.forEach(gather)
	}
	return groups
}

let groups: Map<string, string> | null = null

export const chunks: OutputOptions = {
	manualChunks: (id, meta) => (groups ??= group(meta)).get(id),
	// Or a gathered file takes in all of every package it touches, used or not.
	onlyExplicitManualChunks: true,
}

/** The list below. scripts/prerender.mjs reads it by this name, and deletes it. */
const PAGE_FILES = "page-files.json"

/**
 * Writes down which built files each page needs beyond the entry's own, so its
 * document can ask for them at once: { "src/…/Timeline.tsx": ["assets/…js", …] }.
 */
export function pageFiles(): Plugin {
	return {
		name: "page-files",
		apply: (_config, { isSsrBuild }) => !isSsrBuild,
		generateBundle(_options, bundle) {
			const files = new Map(Object.values(bundle).filter((file): file is OutputChunk => file.type === "chunk").map((file) => [file.fileName, file]))
			const needs = (name: string, above: readonly string[] = []): string[] => {
				if (above.includes(name)) this.error(`these files need each other: ${[...above, name].join(" > ")} (vite.chunks.ts)`)
				const imports = (files.get(name)?.imports ?? []).filter((id) => files.has(id))
				return [...new Set([name, ...imports.flatMap((id) => needs(id, [...above, name]))])]
			}
			const root = `${process.cwd()}/`
			const table = [...this.getModuleIds()].find((id) => PAGES.test(id))
			const pages = (table && this.getModuleInfo(table)?.dynamicallyImportedIds) || []
			const entry = [...files.values()].find((file) => file.isEntry)
			const already = new Set(entry ? needs(entry.fileName) : [])
			const list = pages.map((page) => {
				const file = [...files.values()].find((each) => each.moduleIds.includes(page))
				if (!file) return this.error(`no built file holds ${page}`)
				return [page.replace(root, ""), needs(file.fileName).filter((name) => !already.has(name))]
			})
			for (const name of files.keys()) needs(name)
			this.emitFile({ type: "asset", fileName: PAGE_FILES, source: JSON.stringify(Object.fromEntries(list)) })
		},
	}
}
