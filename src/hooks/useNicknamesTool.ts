/**
 * Admin view's "Nicknames for <her>" tool on an uma's or a card's
 * Encyclopedia page (notes/character-nicknames-plan.md).
 */

import { useMemo } from "react"
import { toast } from "sonner"
import { openAdminEditor } from "../components/admin/adminSelection"
import { useAdminTools, type AdminTool } from "../components/admin/adminTools"
import { loadPvpCatalogue } from "../services/pvpTeamFetchCalls"
import { siteAdminFetch } from "../services/siteAdminFetchCalls"
import type { AdminList } from "../types/siteAdmin"

/**
 * Where her nicknames live: one record per character
 * (notes/character-nicknames-plan.md). Looked up when the tool runs, through
 * the admin's own list filtered by her id, so a player's page does no work.
 */
async function openNicknames(target: { kind: "uma"; id: number } | { kind: "card"; character: number | null }): Promise<void> {
	try {
		// The uma page's payload has no character id; the catalogue does, and
		// is usually loaded already (one shared request).
		const character =
			target.kind === "card"
				? target.character
				: ((await loadPvpCatalogue()).umas.find((uma) => uma.id === target.id)?.character_id ?? null)
		if (character == null) {
			toast.error("This one has no character id, so it can't have nicknames.")
			return
		}
		const list = await siteAdminFetch<AdminList>(`characternicknames?character_id=${character}`)
		// Her record (its label is "Character <id>", so a list that ignored the
		// filter can't hand over someone else's), or for her first nickname the
		// add form with her id filled in.
		const record = list.rows.find((row) => row.label === `Character ${character}`)
		if (record) openAdminEditor("characternicknames", String(record.id))
		else openAdminEditor("characternicknames", null, { character_id: String(character) })
	} catch (error) {
		toast.error(error instanceof Error ? error.message : "Her nicknames didn't open. Try again in a moment.")
	}
}

/**
 * The "Nicknames" tool on an uma's or a card's page: the words search finds
 * her by, never shown on the site. Registered only while Admin view is on.
 */
export function useNicknamesTool(target: { kind: "uma"; id: number } | { kind: "card"; character: number | null }, name: string): void {
	const key = target.kind === "uma" ? `uma-${target.id}` : `card-${target.character}`
	const tools = useMemo<readonly AdminTool[]>(
		() => [{ id: "nicknames", label: `Nicknames for ${name}`, run: () => void openNicknames(target) }],
		// The key stands for the target, which is a fresh object each render.
		// eslint-disable-next-line react-hooks/exhaustive-deps
		[key, name]
	)
	useAdminTools("encyclopedia-nicknames", tools)
}
