/**
 * The authenticator code, asked for once every 14 days in a browser
 * (notes/admin-mode-code-plan.md): when Admin mode is switched on, and when a
 * call is refused for want of one (services/adminUnlock.ts). Mounted by
 * AdminMount while it is asked. The check is the server's; this only sends
 * the digits and says what came back.
 *
 * It never reads the account again (`refresh()`): AdminPanel draws a spinner
 * while the account loads, which would take an open form with it.
 */

import { useEffect, useRef, useState, type FormEvent } from "react"
import { ExternalLink } from "lucide-react"
import { useAccount } from "../../services/AuthContext"
import { cancelAdminCode } from "../../services/adminUnlock"
import { SiteAdminError, sendAdminCode } from "../../services/siteAdminFetchCalls"
import { djangoAdminUrl } from "./adminRoutes"
// The dialog can be the first piece of Admin mode on the page.
import "./admin.css"
import { AdminDialog } from "./form/AdminDialog"
import { ADMIN_BUTTON, ADMIN_INPUT, ADMIN_PRIMARY, ADMIN_QUIET } from "./form/adminStyles"

const FORM_ID = "admin-code"

/** "16 seconds", "9 minutes", "5 hours": rounded up, so it never says too soon. */
function waitText(seconds: number): string {
	const [count, unit] = seconds < 100 ? [seconds, "second"] : seconds < 5400 ? [Math.ceil(seconds / 60), "minute"] : [Math.ceil(seconds / 3600), "hour"]
	return `${count} ${unit}${count === 1 ? "" : "s"}`
}

const AdminCodeDialog = () => {
	const { account } = useAccount()
	const [setup, setSetup] = useState(account?.site_admin?.code === "setup")
	const [code, setCode] = useState("")
	const [busy, setBusy] = useState(false)
	const [error, setError] = useState("")
	/** When the server will look at a code again, and how long that is from now. */
	const [until, setUntil] = useState(0)
	const [left, setLeft] = useState(0)
	const input = useRef<HTMLInputElement>(null)

	useEffect(() => {
		if (!until) return
		const tick = () => {
			const seconds = Math.max(0, Math.ceil((until - Date.now()) / 1000))
			setLeft(seconds)
			if (seconds === 0) setUntil(0)
		}
		tick()
		const timer = setInterval(tick, 500)
		return () => clearInterval(timer)
	}, [until])

	const submit = async (event: FormEvent) => {
		event.preventDefault()
		if (busy || left > 0) return
		setBusy(true)
		setError("")
		try {
			// Right: the store closes this dialog and lets the waiting calls go.
			await sendAdminCode(code.replace(/\s/g, ""))
		} catch (failure) {
			const body = failure instanceof SiteAdminError ? failure.body : {}
			if (body.code === "setup_required") setSetup(true)
			else if (body.code === "wait" && typeof body.retry_after === "number") {
				setLeft(body.retry_after)
				setUntil(Date.now() + body.retry_after * 1000)
			} else {
				if (body.code === "wrong_code") setCode("")
				setError(failure instanceof SiteAdminError ? failure.message : "That didn't go through. Try again.")
			}
			input.current?.focus()
		} finally {
			setBusy(false)
		}
	}

	if (setup) {
		return (
			<AdminDialog
				key="setup"
				title="Set Up Your Authenticator First"
				onClose={cancelAdminCode}
				actions={
					<>
						<button type="button" className={ADMIN_QUIET} onClick={cancelAdminCode}>Cancel</button>
						<button type="button" className={ADMIN_BUTTON} onClick={() => setSetup(false)}>Enter a code</button>
						<a href={djangoAdminUrl()} target="_blank" rel="noreferrer" className={ADMIN_PRIMARY}>
							Open the Django admin
							<ExternalLink aria-hidden="true" className="size-4" />
						</a>
					</>
				}
			>
				{null}
			</AdminDialog>
		)
	}

	const message = left > 0 ? `Too many wrong codes. Try again in ${waitText(left)}.` : error
	return (
		<AdminDialog
			key="code"
			title="Authenticator Code"
			onClose={cancelAdminCode}
			actions={
				<>
					<button type="button" className={ADMIN_QUIET} onClick={cancelAdminCode}>Cancel</button>
					<button type="submit" form={FORM_ID} className={ADMIN_PRIMARY} disabled={busy || left > 0 || code.replace(/\s/g, "").length !== 6}>
						Continue
					</button>
				</>
			}
		>
			<form id={FORM_ID} onSubmit={(event) => void submit(event)} className="flex flex-col gap-2">
				<input
					ref={input}
					autoFocus
					value={code}
					onChange={(event) => setCode(event.target.value)}
					aria-label="Authenticator code"
					aria-invalid={message ? true : undefined}
					inputMode="numeric"
					autoComplete="one-time-code"
					maxLength={7}
					// 16px: a phone zooms the page into anything smaller.
					className={`${ADMIN_INPUT} text-center text-base! tracking-[0.3em] tabular-nums`}
				/>
				{message && <p role="alert" className="admin-error">{message}</p>}
			</form>
		</AdminDialog>
	)
}

export default AdminCodeDialog
