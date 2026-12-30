import { Link2 } from "lucide-react"
import { toast } from "sonner"
import { timelineFocusHref, type TimelineFocus } from "../../utils/timelineFocus"
import { bannerLinkPath } from "../../utils/appRoutes"

/**
 * The address "Copy link" puts on the clipboard, after the origin.
 *
 * A banner's is /banner/<id> (bannerLinkPath), which the API serves with that
 * banner's own link preview and then sends on to the Timeline's ?focus= link
 * below, so a paste in Discord shows the banner's art instead of the plain
 * Timeline (the team's request). Every other card keeps the ?focus= link:
 * the same one the calculator and the PvP page already use
 * (utils/timelineFocus.ts), which widens the list, flips to past events if
 * needed, scrolls to the card and rings it.
 */
function copiedTimelinePath(focus: TimelineFocus): string {
	return focus.kind === "banner" ? bannerLinkPath(focus.id) : timelineFocusHref(focus)
}

/**
 * "Copy link" on a Timeline card: puts the card's link on the clipboard, so a
 * reader can send someone straight to one banner or event
 * (copiedTimelinePath says which address).
 *
 * Built in the click handler from the page's own origin, never at render time:
 * the Timeline is prerendered, and render-time code must not touch `window`. It
 * also means a link copied on a dev server points at that server. A refused
 * clipboard (an insecure origin, or a denied permission) shows the link in a
 * toast to copy by hand, as the PvP guide's "Copy link" does.
 */
export const CopyTimelineLink = ({ focus, name }: { focus: TimelineFocus; name: string }) => {
	const copy = async () => {
		const url = `${window.location.origin}${copiedTimelinePath(focus)}`
		try {
			await navigator.clipboard.writeText(url)
			toast.success("Link copied.")
		} catch {
			toast(url)
		}
	}

	return (
		<button
			type="button"
			onClick={copy}
			// Starts with the visible text, so voice control users can say what they see.
			aria-label={`Copy link to ${name}`}
			className="btn"
		>
			<Link2 aria-hidden="true" />
			Copy link
		</button>
	)
}
