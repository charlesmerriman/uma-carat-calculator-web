/**
 * Which of the umadump watch's readers this account may use. Each keeps its
 * feature's own rule: Team Trials follows its page's gate (open to any account
 * since the page opened), CM Runs, the Collection and its Pulls belong to any account.
 */

import { useMemo } from "react"
import { useTeamTrialsOpen } from "../../components/pvp/pvpTabs"
import { useAccount } from "../AuthContext"
import { READER_KEYS, type ReaderKey } from "./reader"

/** The readers open to the account signed in, in READER_KEYS' order; none for a guest or while the account loads. */
export function useOpenReaders(): ReaderKey[] {
	const { isLoggedIn, account } = useAccount()
	const signedIn = isLoggedIn && Boolean(account)
	const teamTrials = useTeamTrialsOpen()
	return useMemo(() => {
		const open: Record<ReaderKey, boolean> = { teamTrials, cmRuns: true, collection: true, pulls: true }
		return signedIn ? READER_KEYS.filter((key) => open[key]) : []
	}, [signedIn, teamTrials])
}
