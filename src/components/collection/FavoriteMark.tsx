import { Lock } from "lucide-react"
import { favoriteIconSrc } from "../team-trials/gameArt"

/**
 * The game's favorite: the export's lock (`is_locked`), confirmed to be what the
 * game marks as a favorite (plan-3, T10). The word is the game's own, as its
 * texture names it (`utx_btn_favorite`) in Global's US spelling.
 */
const FAVORITE_LABEL = "Favorite"

/**
 * A favorite's mark, before her name or her label and memo: the icon the player
 * chose for her in the game (gameArt.ts favoriteIconSrc), or a plain lock from
 * an API that sends no icon. Either way it is named "Favorite" for a screen reader.
 */
export function FavoriteMark({ icon, className, lockClassName }: {
	icon: number | null | undefined
	className: string
	/** The lock's size, where the line it is on doesn't set one. */
	lockClassName?: string
}) {
	const src = favoriteIconSrc(icon)
	if (src) return <img className={className} src={src} alt={FAVORITE_LABEL} />
	return (
		<>
			<Lock className={lockClassName} aria-hidden="true" />
			<span className="sr-only">{FAVORITE_LABEL}</span>
		</>
	)
}
