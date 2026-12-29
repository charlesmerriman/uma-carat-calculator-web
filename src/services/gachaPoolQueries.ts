/**
 * A banner's full pool, for the pull simulator: about 10 KB, asked for when its
 * window opens and at no other time.
 *
 * `data` is null when the game's files have no pool for the banner, and a
 * failure (an API without the route, a slow or dead line) reads the same to the
 * simulator: it rolls the featured cards alone. So one try, a time limit, and no
 * refetch by itself, or the pool could arrive in the middle of a run.
 */
import { useQuery } from "@tanstack/react-query"
import type { GachaPool } from "../types/gachaPool"

const API_URL = import.meta.env.VITE_API_URL
const TIME_LIMIT_MS = 8_000

async function fetchGachaPool(kind: "uma" | "support", bannerId: number): Promise<GachaPool | null> {
	const response = await fetch(`${API_URL}/gacha-pools/${kind}/${bannerId}`, {
		signal: AbortSignal.timeout(TIME_LIMIT_MS),
	})
	if (!response.ok) throw new Error(`gacha pool: ${response.status}`)
	return ((await response.json()) as { pool: GachaPool | null }).pool
}

/** `enabled` is off for a paid banner, whose pool isn't served. */
export function useGachaPool(kind: "uma" | "support", bannerId: number, enabled: boolean) {
	return useQuery({
		queryKey: ["gacha-pool", kind, bannerId] as const,
		queryFn: () => fetchGachaPool(kind, bannerId),
		enabled,
		staleTime: Infinity,
		retry: false,
		refetchOnWindowFocus: false,
		refetchOnReconnect: false,
	})
}
