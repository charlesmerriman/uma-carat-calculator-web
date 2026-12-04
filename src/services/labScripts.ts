/**
 * The Lab's shared scripts, read (notes/data-lab-plan.md, PR 13): the team's
 * saved scripts from `GET /site-admin/lab/scripts`, everyone's, with who
 * saved each. The server stores the text and never runs it; a script still
 * runs only in the reader's own browser, in the cage.
 *
 * The writes (save, change, remove) are in siteAdminQueries.ts with every
 * other site write, so Ctrl+Z is told about them.
 */

import { useQuery } from "@tanstack/react-query"
import { labKeys } from "./labSnapshot"
import { siteAdminFetch } from "./siteAdminFetchCalls"

export type LabScriptKind = "script" | "check"

export interface LabScriptRow {
	id: number
	name: string
	/** `script`: run when its reader presses Run. `check`: also run, read-only, when Checks opens. */
	kind: LabScriptKind
	source: string
	/** The saver's handle; null once that account is gone. */
	by: string | null
	mine: boolean
	/** The saver or an owner. Anyone else saves a copy. */
	can_change: boolean
	updated_at: string
}

export interface LabScriptList {
	scripts: LabScriptRow[]
	cap: number
}

/** The server's caps (models/lab_script.py), for the form to stop at. The server is what enforces them. */
export const SCRIPT_NAME_MAX = 80

export function useLabScripts() {
	return useQuery({
		queryKey: labKeys.scripts,
		queryFn: ({ signal }) => siteAdminFetch<LabScriptList>("lab/scripts", { signal }),
		// Another editor's save shows up the next time a Lab screen opens.
		staleTime: 60_000,
	})
}
