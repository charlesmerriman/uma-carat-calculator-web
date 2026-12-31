// @vitest-environment node
//
// Unit tests for the string half of prerendering (prerender-html.mjs). No dist/, no
// render: every case is a template string in and a document string out, which is the
// whole reason the rules live in a module with no file system in it.
import { existsSync, readFileSync } from "node:fs"
import { describe, expect, it } from "vitest"
import {
	assertContent,
	assertTemplate,
	buildDetailPage,
	buildPage,
	buildSitemap,
	encyclopediaJobs,
	escapeHtml,
	injectPageData,
	withoutOtherNames,
	injectContent,
	injectPageFiles,
	injectRoot,
	normaliseRoute,
	outputPathsFor,
	resolveContentSource,
	rewriteHeadTags,
	stripComments,
	validateRendered,
} from "./prerender-html.mjs"

const SITE = { siteName: "Site", siteOrigin: "https://example.test" }

/** The shape of dist/index.html, reduced to the tags the prerender touches. */
const TEMPLATE = `<!doctype html>
<html lang="en">
  <head>
    <!-- a comment -->
    <meta charset="UTF-8" />
    <title>Site</title>
    <meta name="description" content="Default description." />
    <meta property="og:title" content="Site" />
    <meta property="og:description" content="Default description." />
    <meta property="og:url" content="https://example.test/" />
    <meta name="twitter:title" content="Site" />
    <meta name="twitter:description" content="Default description." />
    <script type="module" crossorigin src="/assets/index-abc123.js"></script>
  </head>
  <body>
    <div id="root"></div>
  </body>
</html>
`

const meta = (overrides = {}) => ({
	title: "About | Site",
	description: 'What it is & who makes it — "unofficial".',
	canonical: "https://example.test/about",
	noindex: false,
	...overrides,
})

const rendered = (overrides = {}) => ({
	html: "<div><nav>nav</nav><main>What it does</main><footer>foot</footer></div>",
	meta: meta(),
	...overrides,
})

describe("escapeHtml / normaliseRoute", () => {
	it("escapes the five characters that matter in attributes and text", () => {
		expect(escapeHtml(`a & b < c > "d" 'e'`)).toBe("a &amp; b &lt; c &gt; &quot;d&quot; &#39;e&#39;")
	})

	it.each([
		["/", "/"],
		["/about", "/about"],
		["/about/", "/about"],
		["/app/timeline//", "/app/timeline"],
	])("normalises %s to %s", (input, expected) => {
		expect(normaliseRoute(input)).toBe(expected)
	})
})

describe("stripComments", () => {
	it("removes comments and the line break after them", () => {
		expect(stripComments("a\n<!-- gone\nmulti -->\nb")).toBe("a\nb")
	})
})

describe("assertTemplate", () => {
	it("accepts the reference template", () => {
		expect(() => assertTemplate(TEMPLATE)).not.toThrow()
	})

	it.each([
		["a missing root", TEMPLATE.replace('<div id="root"></div>', ""), /exactly one <div id="root">/],
		["a non-empty root", TEMPLATE.replace('<div id="root"></div>', '<div id="root">x</div>'), /exactly one <div id="root">/],
		["two titles", TEMPLATE.replace("<title>Site</title>", "<title>Site</title><title>Again</title>"), /exactly one <title>/],
		["a missing social tag", TEMPLATE.replace(/<meta property="og:url"[^>]*>/, ""), /og:url/],
		["a pre-existing canonical", TEMPLATE.replace("</head>", '<link rel="canonical" href="x" /></head>'), /canonical/],
	])("rejects %s", (_label, template, message) => {
		expect(() => assertTemplate(template)).toThrow(message)
	})
})

describe("injectRoot", () => {
	it("places the markup inside #root and marks the route it was built for", () => {
		const out = injectRoot(TEMPLATE, "/about/", "<p>hi</p>")
		expect(out).toContain('<div id="root" data-prerendered="/about"><p>hi</p></div>')
		expect(out).not.toContain('<div id="root"></div>')
	})

	it("does not interpret $ sequences in the rendered markup", () => {
		expect(injectRoot(TEMPLATE, "/", "<p>$& $1 $$</p>")).toContain("<p>$& $1 $$</p>")
	})
})

describe("rewriteHeadTags", () => {
	const out = rewriteHeadTags(TEMPLATE, meta())

	it("rewrites the title on every tag that carries one", () => {
		expect(out).toContain("<title>About | Site</title>")
		expect(out).toContain('<meta property="og:title" content="About | Site" />')
		expect(out).toContain('<meta name="twitter:title" content="About | Site" />')
	})

	it("rewrites the description, escaped for an attribute", () => {
		const escaped = "What it is &amp; who makes it — &quot;unofficial&quot;."
		expect(out).toContain(`<meta name="description" content="${escaped}" />`)
		expect(out).toContain(`<meta property="og:description" content="${escaped}" />`)
		expect(out).toContain(`<meta name="twitter:description" content="${escaped}" />`)
	})

	it("points og:url and a new canonical link at the route", () => {
		expect(out).toContain('<meta property="og:url" content="https://example.test/about" />')
		expect(out).toContain('<link rel="canonical" href="https://example.test/about" />')
		expect(out.match(/rel="canonical"/g)).toHaveLength(1)
	})

	it("never writes a robots tag", () => {
		expect(out).not.toContain('name="robots"')
	})
})

describe("outputPathsFor", () => {
	it.each([
		["/", "dir", ["index.html"]],
		["/", "flat", ["index.html"]],
		["/about", "dir", ["about/index.html"]],
		["/about/", "dir", ["about/index.html"]],
		["/about", "flat", ["about.html"]],
		["/app/timeline", "both", ["app/timeline/index.html", "app/timeline.html"]],
	])("%s in %s layout → %j", (route, layout, expected) => {
		expect(outputPathsFor(route, layout)).toEqual(expected)
	})

	it("rejects an unknown layout", () => {
		expect(() => outputPathsFor("/about", "nested")).toThrow(/PRERENDER_LAYOUT/)
	})
})

describe("validateRendered", () => {
	it("passes a complete render", () => {
		expect(() => validateRendered("/about", rendered(), SITE)).not.toThrow()
	})

	it("allows the homepage to use the bare site name", () => {
		const home = rendered({ meta: meta({ title: "Site", canonical: "https://example.test/" }) })
		expect(() => validateRendered("/", home, SITE)).not.toThrow()
	})

	it.each([
		["an empty render", rendered({ html: "  " }), /rendered nothing/],
		["a render without a footer", rendered({ html: "<main>only</main>" }), /footer/],
		["a missing title", rendered({ meta: meta({ title: "" }) }), /no title/],
		["the bare site name off the homepage", rendered({ meta: meta({ title: "Site" }) }), /bare site name/],
		["a canonical for another route", rendered({ meta: meta({ canonical: "https://example.test/faq" }) }), /canonical/],
		["a noindex page", rendered({ meta: meta({ noindex: true }) }), /noindex/],
	])("rejects %s", (_label, input, message) => {
		expect(() => validateRendered("/about", input, SITE)).toThrow(message)
	})
})

describe("buildPage", () => {
	it("produces a document with the markup and the route's head in one pass", () => {
		const page = buildPage(TEMPLATE, "/about", rendered(), SITE)
		expect(page).toContain('data-prerendered="/about"')
		expect(page).toContain("<main>What it does</main>")
		expect(page).toContain("<title>About | Site</title>")
		expect(page).toContain('href="https://example.test/about"')
		// The bundle reference from the client build survives untouched.
		expect(page).toContain('src="/assets/index-abc123.js"')
	})
})

describe("injectPageFiles", () => {
	const html = '<head>\n<link rel="modulepreload" crossorigin href="/assets/a.js">\n<link rel="stylesheet" href="/assets/i.css">\n</head>'

	it("asks for the page's files after the entry's own, in order", () => {
		const out = injectPageFiles(html, ["assets/AppArea-1.js", "assets/Timeline-2.js"])
		const asked = [...out.matchAll(/rel="modulepreload" crossorigin href="([^"]+)"/g)].map((match) => match[1])
		expect(asked).toEqual(["/assets/a.js", "/assets/AppArea-1.js", "/assets/Timeline-2.js"])
		expect(out.indexOf("Timeline-2")).toBeLessThan(out.indexOf("stylesheet"))
	})

	it("changes nothing for a page with no files of its own, and refuses a template it can't place them in", () => {
		expect(injectPageFiles(html, [])).toBe(html)
		expect(() => injectPageFiles("<head></head>", ["assets/x.js"])).toThrow(/modulepreload/)
	})
})

describe("injectContent", () => {
	it("embeds the content as a JSON data block before </body>", () => {
		const html = injectContent(TEMPLATE, { pages: [{ slug: "about" }] })
		expect(html).toContain('<script id="site-content" type="application/json">{"pages":[{"slug":"about"}]}</script>\n  </body>')
		expect(html.match(/<\/body>/g)).toHaveLength(1)
	})

	it("cannot be broken out of by a </script> or a comment opener in the content", () => {
		const html = injectContent(TEMPLATE, { body: 'x</script><!--<img src=x>' })
		const block = html.match(/<script id="site-content"[^>]*>([^]*?)<\/script>/)[1]
		expect(block).not.toContain("</script")
		expect(block).not.toContain("<!--")
		expect(JSON.parse(block)).toEqual({ body: 'x</script><!--<img src=x>' })
	})
})

describe("assertTemplate, for the content block", () => {
	it("refuses a template that already carries the block, or has no body end", () => {
		expect(() => assertTemplate(injectContent(TEMPLATE, {}))).toThrow(/site-content/)
		expect(() => assertTemplate(TEMPLATE.replace("</body>", ""))).toThrow(/<\/body>/)
	})
})

describe("buildPage, with content", () => {
	it("embeds the render's content, and an empty block when it read none", () => {
		const withFaq = rendered({ meta: meta({ canonical: "https://example.test/faq" }), content: { faq: [] } })
		expect(buildPage(TEMPLATE, "/faq", withFaq, SITE)).toContain('type="application/json">{"faq":[]}</script>')
		expect(buildPage(TEMPLATE, "/about", rendered(), SITE)).toContain('type="application/json">{}</script>')
	})
})

describe("resolveContentSource", () => {
	it("defaults to the API the bundle was built against", () => {
		expect(resolveContentSource({}, "https://example.test/api/")).toEqual({
			kind: "api",
			url: "https://example.test/api/site-content",
		})
	})

	it("reads the committed snapshot when asked", () => {
		expect(resolveContentSource({ PRERENDER_CONTENT: "snapshot" }, undefined)).toEqual({
			kind: "snapshot",
			path: "src/content/snapshot.json",
		})
	})

	it("refuses an API build with no API URL, and an unknown mode", () => {
		expect(() => resolveContentSource({}, "")).toThrow(/VITE_API_URL/)
		expect(() => resolveContentSource({ PRERENDER_CONTENT: "cache" }, "x")).toThrow(/unknown PRERENDER_CONTENT/)
	})
})

describe("assertContent", () => {
	it("accepts pages and a FAQ, and refuses anything less", () => {
		expect(() => assertContent({ pages: [{}], faq: [{}] }, "src")).not.toThrow()
		expect(() => assertContent(null, "src")).toThrow(/not an object/)
		expect(() => assertContent({ pages: [{}] }, "src")).toThrow(/"pages" and "faq"/)
		expect(() => assertContent({ pages: [], faq: [{}] }, "src")).toThrow(/no pages/)
		expect(() => assertContent({ pages: [{}], faq: [] }, "src")).toThrow(/no FAQ/)
	})
})

describe("the Encyclopedia's detail pages", () => {
	const href = (kind, id) => `/app/${kind}s/${id}`
	const apiPath = (kind, id) => `/${kind}/${id}`
	const PAGE = { name: "Ines Fujin", other_names: ["GameTora's"], skills: [{ name: "x", other_names: ["y"] }], note: "</script><b>" }
	const detail = (overrides = {}) =>
		rendered({
			html: "<div><nav>nav</nav><h1 class=\"enc-hero__name\">Ines Fujin</h1><footer>foot</footer></div>",
			meta: meta({ title: "Ines Fujin | Site", canonical: "https://example.test/app/umas/103101" }),
			...overrides,
		})

	it("turns the index into one job per page, with the app's own paths", () => {
		const jobs = encyclopediaJobs({ umas: [103101], cards: [30011, 30012], skills: [200013] }, { href, apiPath })
		expect(jobs).toEqual([
			{ kind: "uma", gameId: 103101, route: "/app/umas/103101", apiPath: "/uma/103101" },
			{ kind: "card", gameId: 30011, route: "/app/cards/30011", apiPath: "/card/30011" },
			{ kind: "card", gameId: 30012, route: "/app/cards/30012", apiPath: "/card/30012" },
			{ kind: "skill", gameId: 200013, route: "/app/skills/200013", apiPath: "/skill/200013" },
		])
	})

	it("refuses an index that would quietly write no pages, or a bad id", () => {
		expect(() => encyclopediaJobs(null, { href, apiPath })).toThrow(/not an object/)
		expect(() => encyclopediaJobs({ umas: [1], cards: [], skills: [1] }, { href, apiPath })).toThrow(/no "cards"/)
		expect(() => encyclopediaJobs({ umas: [1], cards: [1] }, { href, apiPath })).toThrow(/no "skills"/)
		expect(() => encyclopediaJobs({ umas: ["1"], cards: [1], skills: [1] }, { href, apiPath })).toThrow(/bad uma id/)
	})

	it("embeds the payload without GameTora's names, at any depth, and can't be closed early", () => {
		const html = injectPageData(TEMPLATE, PAGE)
		const block = html.match(/<script id="page-data" type="application\/json">(.*)<\/script>/)[1]
		expect(block).not.toContain("</script>")
		expect(JSON.parse(block)).toEqual({ name: "Ines Fujin", skills: [{ name: "x" }], note: "</script><b>" })
		expect(html).not.toContain("GameTora")
		expect(withoutOtherNames([{ other_names: [] }, 1, null])).toEqual([{}, 1, null])
	})

	it("builds a page document with its tags, its marker and its payload", () => {
		const html = buildDetailPage(TEMPLATE, "/app/umas/103101", detail(), PAGE, SITE)
		expect(html).toContain('data-prerendered="/app/umas/103101"')
		expect(html).toContain("<title>Ines Fujin | Site</title>")
		expect(html).toContain('<link rel="canonical" href="https://example.test/app/umas/103101" />')
		expect(html).toContain('<script id="page-data"')
		expect(html).not.toContain('name="robots"')
	})

	it("refuses a page's loading state, a missing page, a generic title or a noindex", () => {
		const build = (rendered, data = PAGE) => () => buildDetailPage(TEMPLATE, "/app/umas/103101", rendered, data, SITE)
		expect(build(detail({ html: "<div><div role=\"status\"></div><footer>f</footer></div>" }))).toThrow(/no <h1>/)
		expect(build(detail(), null)).toThrow(/no payload/)
		expect(build(detail({ meta: meta({ title: "Uma | Site", canonical: "https://example.test/app/umas/103101" }) }))).toThrow(/does not name the page/)
		expect(build(detail({ meta: meta({ title: "Ines Fujin | Site", canonical: "https://example.test/app/umas/103101", noindex: true }) }))).toThrow(/noindex/)
	})

	it("writes a sitemap of exactly the URLs given, escaped", () => {
		const xml = buildSitemap(["https://example.test/app/umas/1", "https://example.test/a&b"])
		expect(xml).toMatch(/^<\?xml version="1.0" encoding="UTF-8"\?>/)
		expect(xml.match(/<loc>/g)).toHaveLength(2)
		expect(xml).toContain("<loc>https://example.test/app/umas/1</loc>")
		expect(xml).toContain("<loc>https://example.test/a&amp;b</loc>")
	})
})

// The one case here that reads files: index.html names the link-preview card by hand,
// every built page inherits those tags, and a wrong size or a missing file shows only
// in someone's Discord.
describe("the site's link-preview card", () => {
	const page = readFileSync(new URL("../index.html", import.meta.url), "utf8")
	const content = (name) => page.match(new RegExp(`<meta (?:name|property)="${name}" content="([^"]*)"`))?.[1]
	const publicFile = (file) => new URL(`../public/${file}`, import.meta.url)

	it("is a real picture of the size the tags give", () => {
		const address = content("og:image")
		expect(content("twitter:image")).toBe(address)
		expect(content("twitter:card")).toBe("summary_large_image")
		// A PNG's width and height are the two numbers at bytes 16 and 20.
		const png = readFileSync(publicFile(new URL(address).pathname.slice(1)))
		expect(String(png.readUInt32BE(16))).toBe(content("og:image:width"))
		expect(String(png.readUInt32BE(20))).toBe(content("og:image:height"))
	})

	it("leaves the old square card in place for links already posted", () => {
		expect(existsSync(publicFile("social-card.png"))).toBe(true)
	})
})
