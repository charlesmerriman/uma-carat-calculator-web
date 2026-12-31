/**
 * "Add a banner from the game files" (notes/admin-mode-plan.md, PR 15): the
 * support gachas in the game's committed files that the site has no banner
 * for, from the deploy import's own list (GET /site-admin/game-files/gachas).
 * Each is one of two things, and says which:
 *
 *   no window that day   "Draft a window" opens a new window's editor with the
 *                        JP dates (and Global's, when the file has them) and a
 *                        support banner row filled in; the editor names it and
 *                        saves
 *   a window lacks SSRs  that window, to open and give its support banner the
 *                        cards listed
 *
 * The SSRs are listed by name; one the site has no card for links to Add a
 * support card with its game id. Only what a file states: the banner's name,
 * the uma banner and SR and R cards are never drafted (the deploy's import
 * adds SR and R).
 */

import { useQuery } from "@tanstack/react-query"
import { OguriLoading } from "../../OguriLoading"
import { siteAdminFetch } from "../../../services/siteAdminFetchCalls"
import { formatDate } from "../../../utils/dateFormat"
import { openAdminEditor } from "../adminSelection"
import { ADMIN_BUTTON } from "../form/adminStyles"

interface Gacha {
	gacha: number
	jp_start: string | null
	jp_end: string | null
	global_start: string | null
	global_end: string | null
	ssrs: Array<{ game_id: number; name: string; id: number | null }>
	case: "new-window" | "window-lacks-ssrs"
	windows: Array<{ id: number; label: string }>
}

const NOTE = "From the support gacha in the game files. The banner's name, the uma banner and its cards are yours to add."

export const GameFilesTool = () => {
	const gachas = useQuery({
		queryKey: ["site-admin", "game-files", "gachas"],
		queryFn: ({ signal }) => siteAdminFetch<{ gachas: Gacha[] }>("game-files/gachas", { signal }),
	})
	if (gachas.isPending) return <OguriLoading in="panel">Loading the gachas</OguriLoading>
	if (gachas.isError) return <p role="alert" className="text-sm text-(--admin-bad)">{gachas.error.message}</p>
	if (gachas.data.gachas.length === 0) return <p className="text-sm text-(--admin-ink-3)">Every support gacha in the game files has its banner</p>
	return (
		<ul className="flex flex-col gap-3">
			{gachas.data.gachas.map((gacha) => (
				<li key={gacha.gacha} className="flex flex-col gap-1.5 rounded-lg border border-(--admin-line) p-3 text-sm">
					<div className="flex flex-wrap items-baseline gap-x-2">
						<span className="font-medium text-(--admin-ink)">JP {formatDate(gacha.jp_start)} to {formatDate(gacha.jp_end)}</span>
						{gacha.global_start && <span className="text-(--admin-ink-3)">Global {formatDate(gacha.global_start)}</span>}
					</div>
					<ul className="flex flex-col gap-0.5 text-xs">
						{gacha.ssrs.map((card) => (
							<li key={card.game_id} className="flex items-center gap-2">
								{/* No name in any file: a select banner's placeholder, not a card. */}
								<span className="text-(--admin-ink)">{card.name || "A select banner's placeholder"}</span>
								{card.id === null && card.name && (
									<button type="button" className="text-(--admin-ink-3) hover:text-(--admin-ink) hover:underline"
										onClick={() => openAdminEditor("supportcard", null, { game_id: String(card.game_id), name: card.name })}>
										Add this card
									</button>
								)}
							</li>
						))}
					</ul>
					{gacha.case === "new-window" ? (
						<button type="button" className={`${ADMIN_BUTTON} self-start`} onClick={() => openAdminEditor("bannertimeline", null, undefined, {
							fields: {
								jp_start_date: gacha.jp_start,
								jp_end_date: gacha.jp_end,
								...(gacha.global_start ? { global_start_date: gacha.global_start, global_end_date: gacha.global_end } : {}),
							},
							rows: { support_banners: [{}] },
							note: NOTE,
						})}>
							Draft a window
						</button>
					) : (
						<div className="flex flex-wrap items-center gap-2 text-xs text-(--admin-ink-3)">
							<span>A window that day lacks these cards:</span>
							{gacha.windows.map((window) => (
								<button key={window.id} type="button" className="text-(--admin-ink) hover:underline" onClick={() => openAdminEditor("bannertimeline", String(window.id))}>
									{window.label}
								</button>
							))}
						</div>
					)}
				</li>
			))}
		</ul>
	)
}
