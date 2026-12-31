/** A site-relative href: "/faq", "/faq#anchor". Not "//host" and not "#anchor". */
export function isInternalHref(href: string): boolean {
	return href.startsWith("/") && !href.startsWith("//")
}
