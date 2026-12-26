/**
 * How every lineage on the site names its sparks, kept on this device.
 *
 * ALL SPARKS. Whether a lineage names every spark ("all") or only what a parent's card
 * always names, her coloured ones and a count of the white ("some"). One
 * choice for every lineage on the site, kept on this device: two parents side
 * by side open together, and a player who wants them all isn't asked again on
 * the next veteran.
 *
 * "some" is the default because the six legacies carry about 38 white sparks
 * between them (up to 72), which would bury who they are.
 *
 * GROUP RACES. Whether the sparks that come from races won (the game's own
 * type for them, Spark.kind "race") fold into one entry with their count
 * (a tester, 2026-12-26). Off to start: every spark is what "All sparks" says.
 */
import { choiceStore } from "./choiceStore"

const sparks = choiceStore<"some" | "all">("uma-lineage-sparks", "some", "all")

export const useAllSparks = (): boolean => sparks.use() === "all"
export const setAllSparks = (all: boolean): void => sparks.set(all ? "all" : "some")

const races = choiceStore<"each" | "grouped">("uma-lineage-races", "each", "grouped")

export const useGroupRaces = (): boolean => races.use() === "grouped"
export const setGroupRaces = (group: boolean): void => races.set(group ? "grouped" : "each")

export const resetLineageSparksForTests = (): void => {
	sparks.reset()
	races.reset()
}
