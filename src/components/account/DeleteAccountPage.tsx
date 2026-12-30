import { useState } from "react"
import type React from "react"
import { Link } from "react-router-dom"
import { toast } from "sonner"
import { ArrowLeft, Trash2 } from "lucide-react"
import { AccountShell } from "./AccountShell"
import { accountDelete } from "../../services/accountFetchCalls"
import { clearAuthToken } from "../../services/authToken"
import { useDocumentMeta } from "../../hooks/useDocumentMeta"

/** What the person has to type before the delete button arms. */
const DELETE_PHRASE = "delete"

/**
 * Irreversible, so the button arms only after the phrase is typed: there is no
 * email on file to send a recovery link to, by design, which makes the
 * confirmation the only guard.
 */
const DeleteForm: React.FC = () => {
	const [deletePhrase, setDeletePhrase] = useState("")
	const [deleting, setDeleting] = useState(false)
	const deleteArmed = deletePhrase.trim().toLowerCase() === DELETE_PHRASE

	const handleDelete = async (): Promise<void> => {
		if (!deleteArmed) return
		setDeleting(true)
		try {
			const response = await accountDelete()
			if (response.status === 403) {
				toast.error("Staff accounts are managed in the admin.")
				return
			}
			if (!response.ok) throw new Error(`Account delete failed: ${response.status}`)
			// The token now refers to nothing. Clearing it through the token
			// module tells AuthProvider, and the full load below starts every
			// provider over as a guest on the home page.
			clearAuthToken()
			window.location.assign("/")
		} catch (err) {
			console.error(err)
			toast.error("Could not delete your account. Please try again.")
		} finally {
			setDeleting(false)
		}
	}

	return (
		<section className="card-panel mt-6 border-red-500/30 p-5">
			<p className="text-sm leading-relaxed text-gray-400">
				This permanently removes your saved plan, your connected sign-in methods, your
				display name and your favorite umas. It can't be undone. A Patreon pledge is unaffected,
				since it belongs to your Patreon account, not to this one.
			</p>
			<form
				className="field-row mt-4"
				onSubmit={(event) => {
					event.preventDefault()
					void handleDelete()
				}}
			>
				<label className="field-label flex min-w-0 flex-1 flex-col gap-1">
					<span>
						Type <span className="font-mono text-gray-200">{DELETE_PHRASE}</span> to confirm
					</span>
					<input
						type="text"
						value={deletePhrase}
						onChange={(event) => setDeletePhrase(event.target.value)}
						autoComplete="off"
						spellCheck={false}
						className="field"
					/>
				</label>
				<button type="submit" disabled={!deleteArmed || deleting} className="btn btn-danger">
					<Trash2 aria-hidden="true" />
					{deleting ? "Deleting…" : "Delete my account"}
				</button>
			</form>
		</section>
	)
}

/** Delete Account (/account/delete), reached from the Account page's Session card. */
export const DeleteAccountPage: React.FC = () => {
	useDocumentMeta("Delete Account", "Delete your Uma Musume Carat Calculator account and everything saved to it.", true)

	return (
		<AccountShell
			title="Delete Account"
			back={
				<Link
					to="/account"
					className="mb-3 inline-flex items-center gap-1.5 rounded py-1 text-sm font-medium text-brand outline-none transition hover:text-brand/75 focus-visible:ring-2 focus-visible:ring-brand"
				>
					<ArrowLeft className="h-4 w-4" aria-hidden="true" />
					Back to Account
				</Link>
			}
		>
			{() => <DeleteForm />}
		</AccountShell>
	)
}
