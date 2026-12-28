import { FREE_LIMITS } from "../hooks/useLimit"
import type { AuthContextType } from "../services/AuthContext"
import type { AccountLimits } from "../types/account"

const HIGHEST: AccountLimits = { note_length: 2000, pvp_note_length: 2000, comment_length: 1000, plans: 60 }

/** An auth context whose account has loaded, on the free limits but for the ones given. */
export const accountWithLimits = (limits: Partial<AccountLimits> = {}): AuthContextType =>
	({
		isLoggedIn: true,
		status: "ready",
		account: { oshis: [], oshi_slots: 1, limits: { ...FREE_LIMITS, ...limits }, highest_limits: HIGHEST },
	}) as unknown as AuthContextType
