/**
 * The course map's Layers menu (owner, 2026-11-02, "The layer menu"): how the
 * map is drawn (`view`, CourseViewChoices; here since 2026-12-22, to clear
 * the map's row), then a list of checkboxes, every layer off by default, the
 * ticks remembered on the device (services/courseMapStore.ts). Every later
 * layer that passes its gate (notes/course-map-later.md) joins this menu;
 * nothing else adds a toggle to the block. It is on the map's row and on the
 * bar stuck to the top, each with its own view.
 *
 * It stays open while the reader picks, so they see the map change; a click
 * outside, Escape or the button closes it.
 *
 * Today one layer, "My veterans' skills": the team's linked veterans' skills
 * that fire at a place in this race, all of them or only the guide's, with a
 * tick for each veteran and each of her skills that can fire here (owner,
 * 2026-11-03: all of them at once was illegible on the track), and "Skills set
 * off by other skills".
 */
import { useEffect, useId, useRef, useState, type ReactNode } from "react"
import { useReducedMotion } from "framer-motion"
import { Layers } from "lucide-react"
import { Link, useInRouterContext } from "react-router-dom"
import { useSignInPrompt } from "../../hooks/useSignInPrompt"
import { setCourseLayers, setVeteranShown, setVeteranSkillShown, useCourseLayers } from "../../services/courseMapStore"

/** One veteran in the menu: her tick, and a tick per skill of hers that can fire here. */
export interface VeteranMenuRow {
	veteranId: number
	name: string
	/** Her avatar (FramedUma). */
	head: ReactNode
	/** Her colour on the map (one per team spot), shown as a swatch beside her name. */
	colour?: string
	shown: boolean
	skills: { skillId: number; name: string; shown: boolean }[]
}

/**
 * A guest's line under the veterans' layer, with "Sign in" a link that comes
 * back to this page afterwards (useSignInPrompt's `returnTo`, read through
 * safeReturnPath). Most of the guide's readers are signed out, so the row
 * offers the way in; it was a greyed line with nothing to press. Outside a
 * router (a component test) the words show without the link.
 */
function SignInLine() {
	if (!useInRouterContext()) return <>Sign in to show your team's veterans.</>
	return <SignInLink />
}

function SignInLink() {
	const { signInState } = useSignInPrompt()
	return (
		<>
			<Link to="/login" state={signInState} className="font-semibold text-brand underline-offset-2 hover:underline">
				Sign in
			</Link>{" "}
			to show your team's veterans.
		</>
	)
}

// The menu's gap from the screen's foot, and the height it can always grow to
// (Track adds two rows to it). On a short laptop the map's row starts near
// that foot, so opening the menu scrolls the page until this much fits.
const SCREEN_GAP_PX = 16
const LEAST_HEIGHT_PX = 320

export default function CourseLayersMenu({ view, signedIn, veteransNote, veterans = [] }: {
	/** The view switches at the menu's top (CourseViewChoices). */
	view?: ReactNode
	signedIn: boolean
	/** Why the veterans layer draws nothing, when it doesn't ("Link a veteran..."). */
	veteransNote: string | null
	/** The team's veterans, once the layer is on and they've loaded. */
	veterans?: VeteranMenuRow[]
}) {
	const [open, setOpen] = useState(false)
	// The room under the button, read when it opens: on the stuck bar the menu
	// can't be scrolled into view, so what doesn't fit scrolls inside it.
	const [room, setRoom] = useState(LEAST_HEIGHT_PX)
	const layers = useCourseLayers()
	const panelId = useId()
	const root = useRef<HTMLDivElement>(null)
	const button = useRef<HTMLButtonElement>(null)
	const panel = useRef<HTMLDivElement>(null)
	const reduceMotion = useReducedMotion()

	// Only as it opens: once the reader is picking, nothing may move the menu.
	// A no-op with the room already there, and on the stuck bar, which is fixed.
	useEffect(() => {
		const box = panel.current
		if (!open || !box) return
		box.style.scrollMarginBottom = `${Math.max(0, LEAST_HEIGHT_PX - box.offsetHeight) + SCREEN_GAP_PX}px`
		box.scrollIntoView?.({ block: "nearest", behavior: reduceMotion ? "auto" : "smooth" })
	}, [open, reduceMotion])

	// A click outside or Escape closes it.
	useEffect(() => {
		if (!open) return
		const close = (event: MouseEvent | KeyboardEvent) => {
			if (!(event instanceof KeyboardEvent)) {
				if (!root.current?.contains(event.target as Node)) setOpen(false)
			} else if (event.key === "Escape") {
				// A keyboard reader inside the menu goes back to its button, not to the page's top.
				if (root.current?.contains(document.activeElement)) button.current?.focus()
				setOpen(false)
			}
		}
		document.addEventListener("mousedown", close)
		document.addEventListener("keydown", close)
		return () => {
			document.removeEventListener("mousedown", close)
			document.removeEventListener("keydown", close)
		}
	}, [open])

	return (
		<div ref={root} className="relative">
			<button
				ref={button}
				type="button"
				onClick={(event) => {
					setRoom(Math.max(LEAST_HEIGHT_PX, window.innerHeight - event.currentTarget.getBoundingClientRect().bottom - SCREEN_GAP_PX))
					setOpen(!open)
				}}
				aria-expanded={open}
				aria-controls={panelId}
				className="flex items-center gap-1.5 rounded-lg border border-gray-600 px-2.5 py-1 text-xs font-semibold text-gray-200 transition hover:bg-gray-700/60"
			>
				<Layers className="h-3.5 w-3.5" aria-hidden="true" />
				Layers
			</button>
			{open && (
				<div ref={panel} id={panelId} style={{ maxHeight: room }} className="absolute right-0 z-30 mt-1 w-80 overflow-y-auto rounded-lg border border-gray-700 bg-gray-800 p-3 text-sm shadow-lg">
					{view && <div className="mb-3 border-b border-gray-700 pb-3">{view}</div>}
					<label className="flex items-start gap-2">
						<input
							type="checkbox"
							className="mt-0.5"
							checked={signedIn && layers.veterans}
							disabled={!signedIn}
							onChange={(event) => setCourseLayers({ veterans: event.target.checked })}
						/>
						<span>
							<span className="font-semibold text-gray-100">My veterans' skills</span>
							{!signedIn && <span className="block text-xs text-gray-400"><SignInLine /></span>}
						</span>
					</label>
					{signedIn && layers.veterans && (
						<div role="radiogroup" aria-label="Which skills" className="mt-2 space-y-1 pl-6 text-xs text-gray-200">
							<label className="flex items-center gap-2">
								<input type="radio" name={`${panelId}-scope`} checked={layers.scope === "all"} onChange={() => setCourseLayers({ scope: "all" })} />
								All that fire at a place
							</label>
							<label className="flex items-center gap-2">
								<input type="radio" name={`${panelId}-scope`} checked={layers.scope === "guide"} onChange={() => setCourseLayers({ scope: "guide" })} />
								Only the guide's
							</label>
							{veteransNote && <p className="pt-1 text-gray-400">{veteransNote}</p>}
						</div>
					)}
					{signedIn && layers.veterans && veterans.length > 0 && (
						<ul className="mt-3 space-y-2 border-t border-gray-700 pt-2" aria-label="Veterans">
							{veterans.map((veteran) => (
								<li key={veteran.veteranId}>
									<label className="flex items-center gap-2 text-xs font-semibold text-gray-100">
										<input
											type="checkbox"
											checked={veteran.shown}
											onChange={(event) => setVeteranShown(veteran.veteranId, event.target.checked)}
										/>
										{veteran.head}
										<span className="min-w-0 flex-1 truncate">{veteran.name}</span>
										{veteran.colour && <i className="h-2.5 w-2.5 shrink-0 rounded-[3px]" style={{ background: veteran.colour }} data-swatch="" aria-hidden="true" />}
									</label>
									{veteran.shown && (
										veteran.skills.length > 0 ? (
											<ul className="mt-1 space-y-0.5 pl-6" aria-label={`${veteran.name}'s skills`}>
												{veteran.skills.map((skill) => (
													<li key={skill.skillId}>
														<label className="flex items-center gap-2 text-xs text-gray-300">
															<input
																type="checkbox"
																checked={skill.shown}
																onChange={(event) => setVeteranSkillShown(veteran.veteranId, skill.skillId, event.target.checked)}
															/>
															{skill.name}
														</label>
													</li>
												))}
											</ul>
										) : (
											<p className="mt-1 pl-6 text-xs text-gray-400">None of her skills fire at a place here.</p>
										)
									)}
								</li>
							))}
						</ul>
					)}
					{signedIn && layers.veterans && (
						// Off by default like every layer (owner, 2026-11-03: "toggleable
						// in the view"); it draws them where her own skills set them off,
						// like Christmas Oguri's unique after three heals.
						<label className="mt-3 flex items-center gap-2">
							<input
								type="checkbox"
								checked={layers.chains}
								onChange={(event) => setCourseLayers({ chains: event.target.checked })}
							/>
							<span className="font-semibold text-gray-100">Skills set off by other skills</span>
						</label>
					)}
				</div>
			)}
		</div>
	)
}
