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
			className="m-auto w-[min(28rem,calc(100vw-2rem))] rounded-xl border border-gray-600 bg-gray-800 p-0 text-gray-200 backdrop:bg-black/50"
		>
			<div className="flex flex-col gap-3 p-4">
				<h2 className="text-base font-semibold text-gray-100">{title}</h2>
				<div className="text-sm text-gray-300">{children}</div>
				<div className="flex flex-wrap justify-end gap-2">{actions}</div>
			</div>
		</dialog>
	)
}
