/**
 * An uma's parents on an open post, when its player shows them: My team's own
 * row (../MemberParents.tsx), with nothing to change. A post holds outfits and
 * spark ids and never says whose a parent is, so they are drawn as parents
 * with typed sparks, and the affinity is worked out here from the outfits
 * alone: the race wins that add to it aren't on a post, hence its "+".
 */

import { useMemo } from "react"
import { useMemberFamily } from "../../../hooks/useMemberFamily"
import type { PvpCatalogueIndex } from "../../../hooks/usePvpCatalogue"
import type { GalleryTeamMember } from "../../../types/gallery"
import type { CatalogueUma } from "../../../types/pvpTeam"
import { teamMemberOf } from "../../../utils/galleryWin"
import type { ParentBook } from "../../../utils/parents"
import { MemberParents } from "../MemberParents"

/** A post names its umas by the site's ids and has no veterans, so there is nothing to look up here. */
const NOBODY = new Map<number, never>()

export function PostParents({ member, uma, umasById }: { member: GalleryTeamMember; uma: CatalogueUma } & Pick<PvpCatalogueIndex, "umasById">) {
	const book = useMemo<ParentBook>(() => ({ umasById, veteransById: NOBODY }), [umasById])
	const own = useMemo(() => teamMemberOf(member), [member])
	const family = useMemberFamily(own, uma, book)
	return <MemberParents uma={uma} family={family} book={book} byGameId={{ umas: NOBODY }} edit={null} />
}
