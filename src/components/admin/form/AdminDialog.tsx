/**
 * Admin mode's modal: a native <dialog> (the site's rule for real dialogs:
 * the browser handles the top layer, focus and Escape), opened while
 * mounted. Inside `data-admin-chrome`, so Admin view's click layer never
 * treats a click in it as a pick.
 */

import { useEffect, useRef, type ReactNode } from "react"

interface AdminDialogProps {
	title: string
	onClose: () => void
	children: ReactNode
	actions: ReactNode
}

export const AdminDialog = ({ title, onClose, children, actions }: AdminDialogProps) => {
	const ref = useRef<HTMLDialogElement>(null)
	useEffect(() => {
		const dialog = ref.current
		if (dialog && !dialog.open && typeof dialog.showModal === "function") dialog.showModal()
		return () => dialog?.close()
	}, [])
	return (
		<dialog
			ref={ref}
			data-admin-chrome=""
			aria-label={title}
			onCancel={(event) => {
				event.preventDefault()
				onClose()
			}}
			className="admin-dialog"
		>
			<div className="flex flex-col gap-3 p-4">
				<h2 className="font-display text-base font-semibold">{title}</h2>
				<div className="text-sm text-(--admin-ink-2)">{children}</div>
				<div className="flex flex-wrap justify-end gap-2">{actions}</div>
			</div>
		</dialog>
	)
}
