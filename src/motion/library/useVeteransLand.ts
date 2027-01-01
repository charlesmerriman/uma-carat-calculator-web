import { useMotionCode } from "../play"

const loadVeteransLand = () => import("./veteransLand")

/** The code of LandingVeterans. The tab asks for it while there is no list yet: the first import's list is drawn with it. */
export const useVeteransLand = () => useMotionCode(loadVeteransLand)
