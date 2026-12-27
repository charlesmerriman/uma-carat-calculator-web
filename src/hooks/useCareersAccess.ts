/**
 * Whether Careers (what a player's daily training runs spend on TP and win in
 * races) is open to this visitor. Early access for now (the owner, 2026-12-27),
 * by the site's one rule: any paid Patreon tier, staff, a content creator, or an
 * account the admin granted it (`account.early_access`, backend
 * benefits.early_access). Opening it to everyone is CAREERS_EARLY_ACCESS_ONLY.
 *
 * ONE READER: CalculatorProvider, which hands out `careerPeriods` as null while
 * careers are closed. Everything that counts or draws careers needs that list
 * and goes through careerSettings (utils/careerExpenses), so the rows, the
 * tiles, the chart, the breakdown, the Lab and the settings tile all close
 * together. Never ask the account again anywhere else.
 *
 * The saved settings stay on the account untouched, so they count again when
 * the access comes back.
 */

import { useContext, useEffect, useState } from "react"
import { AuthContext } from "../services/AuthContext"
import { getAuthToken } from "../services/authToken"

export const CAREERS_EARLY_ACCESS_ONLY: boolean = true

/** Read softly, like useSkillsPreview: no AuthProvider, or an account not loaded, is closed. */
export function useCareersOpen(): boolean {
	const account = useContext(AuthContext)?.account
	return !CAREERS_EARLY_ACCESS_ONLY || Boolean(account?.early_access)
}

/** The longest the planner waits for a slow /account before drawing without careers. */
const ACCOUNT_WAIT_MS = 5_000

/**
 * True while the figures would jump if they were drawn now: this account has
 * careers switched on, and /account hasn't yet said whether they count. It
 * nearly always answers first, being far smaller than the planner's data.
 *
 * Only at load, and only for an account with careers on. Once settled it never
 * waits again, or a later re-read of the account would blank the page.
 */
export function useCareersPending(careersOn: boolean): boolean {
	const status = useContext(AuthContext)?.status ?? "anonymous"
	const [settled, setSettled] = useState(!CAREERS_EARLY_ACCESS_ONLY)
	// "anonymous" with a token is the first moment of a hydrated page, not a guest.
	const answered = status === "ready" || status === "error" || (status === "anonymous" && getAuthToken() === null)
	// Remembered in the render, not an effect, so no commit in between can miss it.
	if (answered && !settled) setSettled(true)
	const pending = careersOn && !settled && !answered

	useEffect(() => {
		if (!pending) return
		const timer = setTimeout(() => setSettled(true), ACCOUNT_WAIT_MS)
		return () => clearTimeout(timer)
	}, [pending])

	return pending
}
