/**
 * The bell's server state (notes/comment-notifications-plan.md, Design 3 and 4).
 *
 * THE COUNT IS POLLED, NOTHING IS PUSHED. A connection held open per tab is
 * the expensive kind of request for the one small server, and comments arrive
 * about ten a day. So the badge asks GET /notifications/count every five
 * minutes while the tab is visible, and again when the tab comes back into
 * focus; TanStack Query runs both timers, so there are none by hand here. The
 * first value comes from GET /account (`unread_notifications`), so the badge
 * is right on load without waiting for the first poll.
 *
 * OPENING THE BELL READS EVERYTHING (owner, 2026-11-30). The list is fetched
 * as it opens, so it still shows which items are new; then POST
 * /notifications/read marks them all read and the badge goes to zero.
 *
 * Keyed by the account's handle, so signing in as someone else never shows
 * the last person's count.
 */

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query"
import { authHeaders } from "./authToken"
import { HttpError } from "./queryClient"
import type { NotificationList } from "../types/notifications"

const API_URL = import.meta.env.VITE_API_URL

/** How often the badge asks while the tab is visible. */
export const POLL_MS = 5 * 60 * 1000

const countKey = (handle: string) => ["notifications", handle, "count"] as const
const listKey = (handle: string) => ["notifications", handle, "list"] as const

async function getJson<T>(path: string, init?: RequestInit): Promise<T> {
	const response = await fetch(`${API_URL}${path}`, {
		...init,
		headers: { "Content-Type": "application/json", ...authHeaders() },
	})
	if (!response.ok) throw new HttpError(response.status, "Couldn't load your notifications.")
	return (await response.json()) as T
}

/**
 * The badge's number. `initial` is the account's `unread_notifications`;
 * `handle` is null while signed out, which turns the poll off.
 */
export function useUnreadCount(handle: string | null, initial: number | undefined) {
	return useQuery({
		queryKey: countKey(handle ?? ""),
		queryFn: async () => (await getJson<{ unread: number }>("/notifications/count")).unread,
		enabled: handle !== null,
		initialData: initial,
		// The account's number is fresh when the bell first draws; the next
		// ask is the poll's.
		initialDataUpdatedAt: () => Date.now(),
		staleTime: 60 * 1000,
		refetchInterval: POLL_MS,
		refetchIntervalInBackground: false,
		refetchOnWindowFocus: true,
	})
}

/** The panel's items, fetched each time it opens and never polled. */
export function useNotificationList(handle: string | null, open: boolean) {
	return useQuery({
		queryKey: listKey(handle ?? ""),
		queryFn: () => getJson<NotificationList>("/notifications"),
		enabled: handle !== null && open,
		staleTime: 0,
		refetchOnWindowFocus: false,
	})
}

/** Opening the bell: everything read, the badge to zero at once. */
export function useMarkRead(handle: string | null) {
	const client = useQueryClient()
	return useMutation({
		mutationFn: () => getJson<{ unread: number }>("/notifications/read", { method: "POST" }),
		onMutate: () => client.setQueryData(countKey(handle ?? ""), 0),
	})
}
