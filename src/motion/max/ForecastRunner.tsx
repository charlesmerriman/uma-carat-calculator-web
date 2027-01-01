import { useContext, useEffect, useLayoutEffect, useRef, useState } from "react"
import { createPortal } from "react-dom"
import { FramedUma } from "../../components/FramedUma"
import { useOshiIds } from "../../hooks/useOshiIds"
import { AuthContext } from "../../services/AuthContext"
import { useCalculatorDataSafe } from "../../services/CalculatorContext"
import type { ForecastMarker } from "../../utils/caratForecast"
import type { PortraitLayers } from "../../types/portraitLayers"
import { createRunner, type ForecastRunnerMotion, type PointedAt } from "./runner"
import type { ForecastShape } from "../forecast"

interface RunnerUma {
	id: number
	src: string | null | undefined
	layers?: PortraitLayers | null
	small?: PortraitLayers | null
}

/** Who runs: the first favorite, or for a player without one the uma on their next banner. Null while the account is on its way. */
function useRunnerUma(markers: readonly ForecastMarker[]): RunnerUma | null {
	const auth = useContext(AuthContext)
	const planned = useCalculatorDataSafe()?.userPlannedBannerData
	const favorite = auth?.account?.oshis[0]
	if (favorite) return { id: favorite.id, src: favorite.image, layers: favorite.layers, small: favorite.layers_small }
	if (auth?.isLoggedIn && !auth.account && auth.status !== "error") return null
	const next = [...markers].sort((one, other) => one.t - other.t)
		.flatMap(({ index }) => planned?.[index]?.banner_uma?.umas ?? [])[0]
	return next ? { id: next.id, src: next.portrait ?? next.image, layers: next.portrait_layers, small: next.portrait_layers_small } : null
}

/**
 * The uma on the forecast, over Recharts' own box (runner.ts moves her). Nothing
 * for a plan with no uma to show, and nothing said to a screen reader: the chart
 * and its readout have every figure.
 */
export function ForecastRunner({ chart, shape, at, bends, markers }: {
	chart: HTMLElement
	shape: ForecastShape
	/** The day the readout is about. */
	at: PointedAt | null
	/** The chart has drawn itself in, so an edit bends its line. */
	bends: boolean
	markers: readonly ForecastMarker[]
}) {
	const uma = useRunnerUma(markers)
	const isFavorite = useOshiIds().has(uma?.id ?? -1)
	const point = useRef<HTMLDivElement>(null)
	const picture = useRef<HTMLDivElement>(null)
	const count = useRef<HTMLSpanElement>(null)
	const runner = useRef<ForecastRunnerMotion | null>(null)
	// Her picture first: an empty frame would run otherwise.
	const [drawn, setDrawn] = useState<number | null>(null)
	const id = uma?.id ?? null
	useEffect(() => {
		if (id === null) return
		let wanted = true
		const pictures = [...(picture.current?.querySelectorAll("img") ?? [])].map((image) => {
			image.loading = "eager"
			return image.decode?.()
		})
		void Promise.allSettled(pictures).then(() => {
			if (wanted) setDrawn(id)
		})
		return () => {
			wanted = false
		}
	}, [id])
	const here = id !== null && drawn !== null

	useLayoutEffect(() => {
		if (!here) return
		const made = createRunner({ chart, point: point.current!, uma: picture.current!, count: count.current! })
		runner.current = made
		return () => {
			made.stop()
			runner.current = null
		}
	}, [here, chart])
	useLayoutEffect(() => {
		runner.current?.show(shape, at, bends)
	}, [here, chart, shape, at, bends])

	if (!uma) return null
	return createPortal(
		<div ref={point} className={`forecast-runner ${here ? "" : "invisible"}`} aria-hidden="true">
			<div ref={picture} className="forecast-runner__uma">
				<FramedUma src={uma.src} layers={uma.layers} small={uma.small} oshi={isFavorite} className="w-11" />
			</div>
			<span ref={count} className="forecast-runner__count" />
		</div>,
		chart
	)
}
