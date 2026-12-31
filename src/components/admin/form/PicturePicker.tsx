/**
 * A picture field: the current picture, and a new one picked from the
 * library folder or uploaded from this computer. An upload goes into the
 * library the moment it is chosen (POST /site-admin/images) and the edit holds
 * its KEY, as "Browse library" does in the Django admin, so the preview is the
 * real file and a pending edit survives a reload. A picture uploaded and never
 * saved stays in the library, unused (notes/admin-mode-plan.md, PR 4).
 */

import { useRef, useState } from "react"
import { FolderOpen, ImageOff, Upload } from "lucide-react"
import { OguriLoading } from "../../OguriLoading"
import { uploadImage, useImageFolder } from "../../../services/siteAdminQueries"
import type { WireValue } from "../../../types/siteAdmin"
import { ADMIN_BUTTON } from "./adminStyles"

interface PicturePickerProps {
	folder: string
	pickable: boolean
	value: WireValue
	/** The address of the picture the record holds now. */
	currentUrl: string | null
	onChange: (key: WireValue, url: string | null) => void
	/** The address of a newly picked picture, kept by the form. */
	pickedUrl: string | null
	required: boolean
	label: string
}

export const PicturePicker = ({ folder, pickable, value, currentUrl, onChange, pickedUrl, required, label }: PicturePickerProps) => {
	const [browsing, setBrowsing] = useState(false)
	const [uploading, setUploading] = useState(false)
	const [error, setError] = useState("")
	const fileRef = useRef<HTMLInputElement>(null)
	const library = useImageFolder(folder, browsing)
	const shown = pickedUrl ?? (value ? currentUrl : null)

	const upload = async (file: File) => {
		setUploading(true)
		setError("")
		try {
			const saved = await uploadImage(folder, file)
			onChange(saved.key, saved.url)
		} catch (failure) {
			setError(failure instanceof Error ? failure.message : "The upload failed.")
		} finally {
			setUploading(false)
		}
	}

	return (
		<div className="flex flex-col gap-2">
			<div className="flex items-start gap-3">
				<div className="flex h-24 w-24 shrink-0 items-center justify-center overflow-hidden rounded-md border border-(--admin-line) bg-(--admin-well)">
					{shown ? <img src={shown} alt="" className="h-full w-full object-contain" /> : <ImageOff className="h-6 w-6 text-(--admin-ink-3)" aria-hidden="true" />}
				</div>
				<div className="flex min-w-0 flex-col gap-1.5">
					<span className="truncate font-mono text-xs text-(--admin-ink-3)">{typeof value === "string" && value ? value : "No picture"}</span>
					{pickable ? (
						<div className="flex flex-wrap gap-1.5">
							<button type="button" className={ADMIN_BUTTON} onClick={() => setBrowsing((open) => !open)}>
								<FolderOpen className="h-4 w-4" aria-hidden="true" />
								Library
							</button>
							<button type="button" className={ADMIN_BUTTON} disabled={uploading} onClick={() => fileRef.current?.click()}>
								<Upload className="h-4 w-4" aria-hidden="true" />
								{uploading ? "Uploading" : "Upload"}
							</button>
							{!required && value && (
								<button type="button" className={ADMIN_BUTTON} onClick={() => onChange(null, null)}>
									Clear
								</button>
							)}
							<input
								ref={fileRef}
								type="file"
								accept="image/*"
								aria-label={`Upload ${label}`}
								className="hidden"
								onChange={(event) => {
									const file = event.target.files?.[0]
									if (file) void upload(file)
									event.target.value = ""
								}}
							/>
						</div>
					) : (
						<span className="text-xs text-(--admin-ink-3)">Changed in the Django admin</span>
					)}
					{error && <span className="text-xs text-(--admin-bad)">{error}</span>}
				</div>
			</div>
			{browsing && (
				<div className="max-h-72 overflow-y-auto rounded-md border border-(--admin-line) bg-(--admin-well) p-2">
					{library.isPending ? (
						<OguriLoading in="panel">Loading</OguriLoading>
					) : (
						<ul className="grid grid-cols-[repeat(auto-fill,minmax(5.5rem,1fr))] gap-2">
							{(library.data?.images ?? []).map((image) => (
								<li key={image.key}>
									<button
										type="button"
										title={image.name}
										onClick={() => {
											onChange(image.key, image.url)
											setBrowsing(false)
										}}
										className={`flex w-full flex-col items-center gap-1 rounded-md border p-1 text-[11px] text-(--admin-ink-2) transition hover:border-admin ${
											image.key === value ? "border-admin" : "border-transparent"
										}`}
									>
										<img src={image.url} alt="" loading="lazy" className="h-16 w-16 object-contain" />
										<span className="w-full truncate">{image.name}</span>
									</button>
								</li>
							))}
						</ul>
					)}
				</div>
			)}
		</div>
	)
}
