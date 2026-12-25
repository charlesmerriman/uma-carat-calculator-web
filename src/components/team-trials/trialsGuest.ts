/**
 * Whether the planner on screen is a guest's (lineups on this device, no
 * veterans). TrialsPlanner provides it once; the few pieces whose words name
 * a veteran read it, so the flag is not threaded through the board, its
 * columns and every window. Apart from the components because a component
 * file exports components only (fast refresh).
 */

import { createContext, useContext } from "react"

export const TrialsGuestContext = createContext(false)

export function useTrialsGuest(): boolean {
	return useContext(TrialsGuestContext)
}
