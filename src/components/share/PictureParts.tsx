import type { ReactNode } from "react"
import { formatDate } from "../../utils/dateFormat"
import { Wordmark } from "../Wordmark"

/**
 * The parts every share picture has in common (pull plan, PvP team, CM and LoH
 * results, selectors, Team Trials lineup): the headline, the site's name beside
 * it, and the last row. One copy, so five pictures read as one site.
 */

/** The picture's headline. `under`: it sits under a small label (a kicker) and needs a little air. */
export function PictureHeadline({ under = false, children }: { under?: boolean; children: ReactNode }) {
	return (
		<h2 className={`font-display ${under ? "mt-1.5" : ""} text-[2.5rem] leading-[1.1] font-bold tracking-tight text-gray-50`}>
			{children}
		</h2>
	)
}

/** The site's name. Never squeezed: a long headline (a long player name) wraps, and "Uma Carat" keeps its one line. */
export function PictureMark() {
	return (
		<div className="shrink-0 whitespace-nowrap">
			<Wordmark size="card" />
		</div>
	)
}

/**
 * The last row: what the site does with this ("Build your team at"), its
 * address, and the day the picture was made. The address is the one thing that
 * brings a reader back from a posted picture, so it's large enough to read when
 * a feed shows the whole picture about 400px wide.
 *
 * `dateLead` goes before the date when it is some other day than that one.
 *
 * A plain div: the ad network adds its privacy links to every footer element
 * on the page, and they were drawn into the picture.
 */
export function PictureFooter({ lead, now, dateLead }: { lead: string; now: Date; dateLead?: string }) {
	return (
		<div className="relative mt-8 flex items-baseline justify-between gap-4 border-t border-edge px-10 py-5">
			<p className="text-[17px] text-gray-300">
				{lead} <span className="font-display ml-1 text-[27px] font-bold tracking-tight text-brand">umacaratcalculator.com</span>
			</p>
			<p className="text-[15px] text-gray-300">{dateLead && `${dateLead} `}{formatDate(now.toISOString())}</p>
		</div>
	)
}
