/**
 * Figures on the page (notes/admin-overhaul-plan.md, PR 7), drawn while Admin
 * view and the bar's Figures switch are both on:
 *
 *   a dot    on each record the page draws that a needs-attention check
 *            names (the same items as the bar's list, pageAttention.ts). Its
 *            title says which checks; a click opens the record.
 *   a pill   "Planned by 214" under each uma banner and support banner: the
 *            Django admin's own Planned by column, asked for the banners on
 *            the page (GET /site-admin/banneruma?id__in=...). A step-up has
 *            no such column, so it has no pill.
 *
 * THEY ARE THE ADMIN'S OWN ELEMENTS, NEVER THE PAGE'S. One fixed layer on
 * <body>, placed from each target's box like the click layer's labels
 * (AdminLayer.tsx): no markup in a Timeline card, so nothing a player sees
 * moves and the page's geometry is the same with the figures on.
 *
 * Nothing is asked for until the switch is on, and only for the banners the
 * page draws (CHUNK at a time: the list route pages at the Django admin's own
 * size), each id once. A request that fails draws no pill. Turning the switch
 * off and on asks again, so a count is never older than the switch.
 *
 * A COMPUTER'S, NOT A PHONE'S: the phone's strip holds five items and has no
 * room for the switch, so below 640px the layer draws nothing.
 */

import { useEffect, useRef, useState, useSyncExternalStore } from "react"
import { createPortal } from "react-dom"
import { useQueryClient } from "@tanstack/react-query"
import { Users } from "lucide-react"
import { fetchPlannedBy, siteAdminKeys } from "../../services/siteAdminQueries"
import { pageTargetElements, selectRecordOnPage } from "./adminTargets"
import { usePageAttention } from "./pageAttention"

/** The tables whose Django admin list has a Planned by column. */
const PLANNED = ["banneruma", "bannersupport"] as const
/** Ids a request: under the list route's page size, and a short address. */
const CHUNK = 50
const WIDE_SCREEN = "(min-width: 640px)"

function subscribeWide(listener: () => void): () => void {
	const query = window.matchMedia?.(WIDE_SCREEN)
	query?.addEventListener("change", listener)
	return () => query?.removeEventListener("change", listener)
}
const isWide = () => window.matchMedia?.(WIDE_SCREEN).matches ?? true

/** "214 users" as the column words it: the number alone, or the cell's own words if it has none. */
function plannedWords(cell: string): string {
	const count = /^\d[\d,]*/.exec(cell)?.[0]
	return count ? `Planned by ${count}` : cell
}

/**
 * Whether `target` is what the page shows at (x, y). A record scrolled under
 * something pinned (the navbar, the Timeline's filter row, the admin bar, the
 * editor) is still in the document with a box on screen, and its figure would
 * float over whatever covers it. The figures themselves are skipped: a dot
 * must not hide the record it sits on.
 */
function onShow(target: HTMLElement, x: number, y: number): boolean {
	// A browser without the call (a test's) hides nothing.
	if (typeof document.elementsFromPoint !== "function") return true
	const top = document.elementsFromPoint(x, y).find((element) => !element.closest(".admin-figures"))
	return Boolean(top && (target.contains(top) || top.contains(target)))
}

interface Dot { key: string; resource: string; id: string; label: string; top: number; left: number; small: boolean }
/** A target shorter than this is a name in a line of text: its dot is the small one. */
const SMALL_TARGET = 48
interface Pill { key: string; words: string; top: number; left: number }

const Figures = () => {
	const attention = usePageAttention()
	// Bumped to place the figures again; the value itself is never read.
	const [, setPlaced] = useState(0)
	useEffect(() => {
		let frame = 0
		let timer = 0
		const place = () => {
			cancelAnimationFrame(frame)
			frame = requestAnimationFrame(() => setPlaced((count) => count + 1))
		}
		// A click can change the page's layout with no scroll (a filter, a fold):
		// read it again once the page has redrawn.
		const later = () => {
			window.clearTimeout(timer)
			timer = window.setTimeout(place, 200)
		}
		// Capture: an inner scroller's scroll does not bubble.
		document.addEventListener("scroll", place, { capture: true, passive: true })
		document.addEventListener("click", later, true)
		window.addEventListener("resize", place)
		return () => {
			cancelAnimationFrame(frame)
			window.clearTimeout(timer)
			document.removeEventListener("scroll", place, { capture: true })
			document.removeEventListener("click", later, true)
			window.removeEventListener("resize", place)
		}
	}, [])

	// The banners on the page now. Each count is kept by id (`known`), so when
	// the page draws more banners only the new ones are asked for and the pills
	// already up stay up. An id is asked for once: a request that fails draws no
	// pill and is not retried on every scroll.
	const queryClient = useQueryClient()
	const [known, setKnown] = useState<Record<string, string>>({})
	const asked = useRef(new Set<string>())
	const targets = PLANNED.map((resource) => ({ resource, elements: pageTargetElements(resource) }))
	const wanted = targets.flatMap(({ resource, elements }) => [...elements.keys()].map((id) => `${resource}:${id}`)).join(",")
	useEffect(() => {
		for (const resource of PLANNED) {
			const fresh = wanted.split(",").filter((key) => key.startsWith(`${resource}:`) && !asked.current.has(key)).map((key) => key.slice(resource.length + 1))
			for (let at = 0; at < fresh.length; at += CHUNK) {
				const ids = fresh.slice(at, at + CHUNK)
				ids.forEach((id) => asked.current.add(`${resource}:${id}`))
				void queryClient
					.fetchQuery({
						queryKey: [...siteAdminKeys.resource(resource), "planned-by", ids.join(",")],
						queryFn: ({ signal }) => fetchPlannedBy(resource, ids, signal),
						staleTime: 60 * 1000,
						retry: false,
					})
					.then((answer) => setKnown((was) => ({ ...was, ...Object.fromEntries(Object.entries(answer).map(([id, cell]) => [`${resource}:${id}`, cell])) })))
					.catch(() => {
						// No pill for these; see above.
					})
			}
		}
	}, [wanted, queryClient])

	const inView = (box: DOMRect) => box.width > 0 && box.bottom > 0 && box.top < window.innerHeight

	const pills: Pill[] = []
	for (const { resource, elements } of targets) {
		for (const [id, element] of elements) {
			const cell = known[`${resource}:${id}`]
			const box = element.getBoundingClientRect()
			// On the box's bottom edge, at its left: under the banner it counts.
			if (cell && inView(box) && onShow(element, box.left + 24, box.bottom - 18)) {
				pills.push({ key: `${resource}:${id}`, words: plannedWords(cell), top: box.bottom - 11, left: box.left + 14 })
			}
		}
	}

	// One dot a record, however many checks name it; its title lists them.
	const dots = new Map<string, Dot>()
	for (const group of attention.groups) {
		const elements = pageTargetElements(group.check.resource)
		for (const item of group.items) {
			const key = `${group.check.resource}:${item.id}`
			const known = dots.get(key)
			if (known) {
				known.label = `${known.label}. ${group.check.title}`
				continue
			}
			const element = elements.get(String(item.id))
			const box = element?.getBoundingClientRect()
			const small = Boolean(box && box.height < SMALL_TARGET)
			// On the box's top right corner; the test point is inside the record, clear of the dot itself.
			if (element && box && inView(box) && onShow(element, box.right - (small ? 9 : 16), box.top + (small ? 9 : 16))) {
				dots.set(key, {
					key, resource: group.check.resource, id: String(item.id), label: group.check.title, small,
					top: box.top - (small ? 6 : 9), left: box.right - (small ? 6 : 11),
				})
			}
		}
	}

	return createPortal(
		<div data-admin-chrome="" className="admin-figures">
			{pills.map((pill) => (
				<span key={pill.key} className="admin-figure-pill" style={{ top: pill.top, left: pill.left }}>
					<Users aria-hidden="true" />
					{pill.words}
				</span>
			))}
			{[...dots.values()].map((dot) => (
				<button
					key={dot.key}
					type="button"
					className={`admin-figure-dot ${dot.small ? "admin-figure-dot--small" : ""}`}
					style={{ top: dot.top, left: dot.left }}
					title={dot.label}
					aria-label={`Needs attention: ${dot.label}`}
					onClick={() => selectRecordOnPage(dot.resource, dot.id)}
				>
					!
				</button>
			))}
		</div>,
		document.body,
	)
}

export const FiguresLayer = () => {
	const wide = useSyncExternalStore(subscribeWide, isWide, () => false)
	return wide ? <Figures /> : null
}
