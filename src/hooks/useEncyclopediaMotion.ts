import { useEffect, useLayoutEffect } from "react"
import { useLocation, useNavigationType } from "react-router-dom"
import { motionMode, useNormalMotion } from "../services/motionStore"
import { useLetGoOfFocus } from "./useLetGoOfFocus"

/**
 * The animations' code once it is here. An arrival is one moment: a hook that
 * fetched it on the way in would start one after its page was seen without it. So
 * a list fetches it, and a page that opens before it is here opens as it always has.
 */
let here: typeof import("../motion/library/pages") | null = null
const loadPages = () => import("../motion/library/pages").then((loaded) => (here = loaded))
const motion = () => (motionMode() !== "none" ? here : null)

/**
 * Runs something of theirs unless Animations are on None; it returns how to stop.
 * Not useMotionCode: that one keeps the code as state, and a whole page would be
 * drawn a second time as it opens, for something its drawing doesn't use.
 */
function useWhileFull(run: (loaded: NonNullable<typeof here>) => (() => void) | undefined, id = 0): void {
	const full = useNormalMotion()
	useEffect(() => {
		if (!full) return
		let left = false
		let stop: (() => void) | undefined
		loadPages().then((loaded) => {
			if (!left) stop = run(loaded)
		}, () => {})
		return () => {
			left = true
			stop?.()
		}
		// `run` is written in place: it is another one only for another uma.
		// eslint-disable-next-line react-hooks/exhaustive-deps
	}, [full, id])
}

/**
 * Unless Animations are on None, a tile's picture flies into its page's header, and home
 * again (motion/library/tileFlight.ts). In every mode the page answers sooner for
 * having no focus in what goes.
 */
function useTileFlight(): void {
	useLetGoOfFocus()
	useWhileFull((loaded) => loaded.watch())
	useLayoutEffect(() => () => motion()?.liftOff(), [])
}

/** On a list's grid, which is drawn a moment after its page when the catalogue is asked for again. */
export function useTilesDrawn(): void {
	useTileFlight()
	useLayoutEffect(() => motion()?.landOnList(), [])
}

const heroOnPage = () => document.querySelector<HTMLElement>(".enc-page > .enc-hero")

/** On a detail page, as its header is drawn. */
export function useHeroArrival(id: number): void {
	useTileFlight()
	useLayoutEffect(() => {
		motion()?.landOnPage()
	}, [id])
}

/**
 * An uma's page. With no tile to fly from she comes up into her frame, once a
 * session for each uma and only on the way in through a link: a page opened by its
 * address or by Back has her in place. A press makes her duck (motion/library/heroRise.ts).
 */
export function useUmaArrival(id: number): void {
	useTileFlight()
	const { pathname } = useLocation()
	const opened = useNavigationType()
	useLayoutEffect(() => {
		const hero = heroOnPage()
		if (!motion()?.landOnPage() && hero && opened === "PUSH") motion()?.riseOnce(hero, pathname)
		// Once for each uma: a rewritten address on the same page is no arrival.
		// eslint-disable-next-line react-hooks/exhaustive-deps
	}, [id])
	useWhileFull((loaded) => {
		const hero = heroOnPage()
		return hero ? loaded.duckOnPress(hero) : undefined
	}, id)
}
