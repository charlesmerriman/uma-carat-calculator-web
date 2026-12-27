/**
 * Every public route that is prerendered to static HTML at build time.
 *
 * `npm run build` renders each of these through src/entry-server.tsx and writes the
 * result to dist/<route>/index.html with that route's own <title>, description,
 * canonical and social tags baked in (scripts/prerender.mjs). Anything NOT listed here
 * is served the empty shell, dist/spa.html, and rendered entirely on the client.
 *
 * Adding a public route means adding it here AND to public/sitemap.xml — a test holds
 * the two lists equal — and calling `useDocumentMeta` as the page's first statement,
 * because the build fails on a route that reports no title. Add it to the API's
 * `visits.KNOWN_ROUTES` too (backend repo), or visits that start on it are counted
 * as "other" on the analytics page.
 *
 * /login and /auth/callback are deliberately absent: they are noindex plumbing, and
 * the callback is a page the browser is REDIRECTED to with a one-time code in the
 * query string, not a document anyone should be able to fetch pre-rendered.
 *
 * Kept free of React imports so the build script and node-environment tests can
 * import it without pulling in the app.
 */
export const PRERENDER_ROUTES = [
	"/",
	"/about",
	"/faq",
	"/terms",
	"/privacy-policy",
	"/changelog",
	"/feedback",
	"/app",
	"/app/timeline",
	"/app/selectors",
	// The Pull Plan Library, open to everyone since 2026-11-30. The feed loads
	// in the browser; the prerender carries the page's frame and head tags.
	"/app/plans",
	"/app/legend-races",
	"/app/pvp",
	// The Team Trials planner, open to everyone (a guest's lineup is kept on
	// their device). Behind the loading gate, so the prerender carries the
	// page's frame and head tags.
	"/app/team-trials",
	// Open to everyone since 2026-12-02; the lists load in the browser, the
	// prerender carries the page's frame and head tags.
	"/app/rankings",
	// The Encyclopedia's three lists. Its uma, card and skill pages are not
	// here: there are about 3,000, listed by the API, not by hand.
	"/app/umas",
	"/app/cards",
	"/app/skills",
	// Support cards side by side. The comparison draws in the browser; the
	// prerender carries the page's frame and head tags.
	"/app/compare",
] as const
