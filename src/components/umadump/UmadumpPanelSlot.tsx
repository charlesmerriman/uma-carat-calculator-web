/**
 * Where the umadump panel is drawn: once, in AppShell, over whatever page is
 * open. Fetches the panel the first time it is asked for, by hand and not
 * lazy(): a chunk that doesn't arrive must never take the page down.
 */

import { useEffect, useState } from "react"
import { AnimatePresence } from "framer-motion"
import { toast } from "sonner"
import { closeUmadumpPanel, hostUmadumpPanel, useUmadumpPanel } from "../../services/umadumpWatch/panelStore"
import { useWatchSign } from "../../services/umadumpWatch/useWatchSign"
import { loadUmadumpPanel } from "./loadUmadumpPanel"
import type { UmadumpPanel } from "./UmadumpPanel"

export function UmadumpPanelSlot() {
	const { open } = useUmadumpPanel()
	const { available } = useWatchSign()
	const [loaded, setLoaded] = useState<{ Panel: typeof UmadumpPanel } | null>(null)

	useEffect(() => hostUmadumpPanel(), [])
	useEffect(() => {
		if (!open || loaded) return
		let left = false
		loadUmadumpPanel().then(
			(module) => {
				if (!left) setLoaded({ Panel: module.UmadumpPanel })
			},
			() => {
				if (left) return
				closeUmadumpPanel(true)
				toast.error("The umadump panel didn't load. Try again.")
			}
		)
		return () => {
			left = true
		}
	}, [open, loaded])

	return <AnimatePresence initial={false}>{open && available && loaded && <loaded.Panel key="umadump-panel" />}</AnimatePresence>
}
