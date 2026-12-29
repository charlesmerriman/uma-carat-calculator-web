import { useEffect, useState } from "react"
import type React from "react"
import { Link, Navigate, useLocation } from "react-router-dom"
import { toast } from "sonner"
import { ArrowRight, ArrowUpRight, Bell, Heart, ImagePlus, LogOut, Star, Trash2, X } from "lucide-react"
import { Navbar } from "../navbar/Navbar"
import { Footer } from "../footer/Footer"
import { OguriSpinner } from "../OguriSpinner"
import { Avatar } from "./Avatar"
import { OshiPicker } from "./OshiPicker"
import { CreatorChip } from "../pvp/gallery/GalleryBits"
import { CollectionSummary } from "../collection/CollectionSummary"
import { ToggleSwitch } from "../ToggleSwitch"
import { PROVIDERS } from "../../constants/providers"
import { useAccount } from "../../services/AuthContext"
import { SOCIAL_PROVIDERS, type SocialProvider } from "../../services/socialAuth"
import { startAccountLink, unlinkProvider } from "../../services/accountLinking"
import { accountDelete, accountPatch } from "../../services/accountFetchCalls"
import { clearAuthToken } from "../../services/authToken"
import { ApiError } from "../../services/userServices"
import { PATREON_URL } from "../../constants/links"
import { formatDate } from "../../utils/dateFormat"
import { useDocumentMeta } from "../../hooks/useDocumentMeta"
import type { Account, AccountPreferencesPatch, OshiOption } from "../../types/account"
import { NOTIFICATION_KINDS, type NotificationKind } from "../../types/notifications"

/** What each of the bell's switches turns on or off. */
const NOTIFICATION_LABELS: Record<NotificationKind, string> = {
	comments: "Comments on your posts, and replies to you",
	changelog: "Changelog updates",
	banner_confirmed: "A banner's Global dates are confirmed",
	banner_started: "A banner goes live",
	banner_ending: "A banner on your plan ends within a day",
	pvp_registration: "Champions Meeting and League of Heroes registration opens",
	pvp_guide: "A new PvP guide is up",
	new_video: "Henry's new videos",
}

/**
 * /account — the signed-in person's account: their display name, their
 * favorite umas ("oshis" in the code and on the wire; the first pick is their
 * picture, everyone gets one slot and supporters get more), which providers
 * are connected, whether they are a Patreon supporter, and sign-out.
 *
 * THE PICTURE IS THE PERK. A free account has no picture and the navbar shows
 * the quiet default; the oshi card below is where that is explained and where
 * a supporter fills their slots. The server says how many slots the current
 * tier covers (`oshi_slots`) and lists every stored oshi whether covered or
 * not, so a downgrade greys tiles out rather than deleting them. What may be
 * ADDED is the server's decision (it refuses a list that grows past the count
 * unless every id is already held); this page only avoids offering the
 * buttons that would be refused, so the rule has one home.
 *
 * This is what makes linking REACHABLE. The link endpoints shipped with Patreon
 * sign-in and sat unused until this page called them; before it, someone with a
 * Google account who pledged on Patreon had no way to be recognised.
 *
 * No route requires an account, and this one is no exception: a guest sees a
 * card inviting them to sign in, not a redirect. `noindex` because it is
 * plumbing — the same class as /login — and it is deliberately NOT in
 * PRERENDER_ROUTES: a static render of it is a guest card, which is not the page.
 *
 * Render-time code here touches no browser globals (the navbar above it renders
 * on every prerendered page); `window.location.assign` only runs in a handler.
 */

/**
 * How a benefit KEY from the API reads to a person. Keys arrive from
 * `account.supporter.benefits`; the server decides who holds which (see
 * calculatorapi/benefits.py). A key with no label here is skipped rather than
 * shown raw — a benefit should not appear on this page before it has a name.
 */
const BENEFIT_LABELS: Record<string, string> = {
	ad_free: "Ad-free browsing",
	oshi: "Extra favorite slots and costume variants",
	longer_notes: "Longer notes",
	longer_comments: "Longer comments",
	more_plans: "More plans",
	more_saved_posts: "More saved posts",
}

const CARD = "card-panel p-5"
const CARD_TITLE = "text-base font-semibold text-gray-100"
const BUTTON_PRIMARY =
	"rounded-md bg-brand px-3 py-1.5 text-sm font-semibold text-black transition hover:bg-brand/85 disabled:cursor-not-allowed disabled:opacity-50"
const BUTTON_GHOST =
	"rounded-md border border-gray-600 px-3 py-1.5 text-sm font-medium text-gray-300 transition hover:border-gray-500 hover:bg-gray-700 hover:text-gray-100 disabled:cursor-not-allowed disabled:opacity-50 disabled:hover:border-gray-600 disabled:hover:bg-transparent disabled:hover:text-gray-300"
// Red is the one status colour that means the same thing in every theme here,
// and it is used only for this button — see the semantic-colour note in
// frontend/docs/ui-conventions.md.
const BUTTON_DANGER =
	"rounded-md border border-red-500/40 bg-red-500/10 px-3 py-1.5 text-sm font-semibold text-red-400 transition hover:bg-red-500/20 disabled:cursor-not-allowed disabled:opacity-50 disabled:hover:bg-red-500/10"

const INPUT =
	"rounded-md border border-gray-600 bg-gray-900 px-3 py-1.5 text-sm text-gray-100 outline-none transition focus:border-brand"

/** What the person has to type before the delete button arms. */
const DELETE_PHRASE = "delete"

/** The most favorites any account covers (OSHI_SLOT_CAP in the API): with these, Patreon has no more to offer. */
const MOST_OSHI_SLOTS = 7

/** The server's cap (CustomUser.display_name); mirrored on the input so the field stops at it. */
const DISPLAY_NAME_MAX = 32

function messageFrom(e: unknown, fallback: string): string {
	return e instanceof ApiError ? e.message : fallback
}

/**
 * The message to show for a refused PATCH /account. DRF answers a form with
 * per-field errors ({"display_name": ["…"]}); the first message of the first
 * field is the one worth a toast. Anything else falls back to a generic line.
 */
async function patchErrorMessage(response: Response): Promise<string> {
	try {
		const data = (await response.json()) as Record<string, unknown>
		for (const value of Object.values(data)) {
			if (Array.isArray(value) && typeof value[0] === "string") return value[0]
		}
	} catch {
		// Not JSON: a proxy error page, or an empty body.
	}
	return "Could not save your changes. Please try again."
}

const Shell: React.FC<{ children: React.ReactNode }> = ({ children }) => (
	// Same shell as Feedback and NotFound: flex-1 on <main> absorbs leftover
	// viewport height so the footer keeps its band at the bottom of a short page.
	<div className="flex min-h-dvh flex-col bg-gray-900">
		<Navbar />
		<main className="flex-1">
			<div className="mx-auto max-w-2xl px-4 py-8">
				<h1 className="font-display text-3xl font-bold text-gray-100">Account</h1>
				{children}
			</div>
		</main>
		<Footer />
	</div>
)

const GuestCard: React.FC = () => (
	<div className={`${CARD} mt-6`}>
		<h2 className={CARD_TITLE}>You're not signed in</h2>
		<p className="mt-2 text-sm leading-relaxed text-gray-400">
			Sign in to manage the providers connected to your account and to be recognised as a
			Patreon supporter. The calculator itself works without an account.
		</p>
		<div className="mt-4 flex flex-wrap gap-3">
			<Link to="/login" className={BUTTON_PRIMARY}>
				Sign in
			</Link>
			<Link to="/app" className={BUTTON_GHOST}>
				Open the calculator
			</Link>
		</div>
	</div>
)

const Loading: React.FC = () => (
	<div className="flex min-h-[40vh] items-center justify-center" role="status" aria-live="polite">
		<OguriSpinner />
		<span className="sr-only">Loading your account…</span>
	</div>
)

const LoadError: React.FC<{ onRetry: () => void }> = ({ onRetry }) => (
	<div className={`${CARD} mt-6`}>
		<h2 className={CARD_TITLE}>Couldn't load your account</h2>
		<p className="mt-2 text-sm text-gray-400">The server may be down. Please try again.</p>
		<button type="button" onClick={onRetry} className={`${BUTTON_PRIMARY} mt-4`}>
			Retry
		</button>
	</div>
)

interface DetailsProps {
	account: Account
	refresh: () => void
	signOut: () => Promise<void>
}

const AccountDetails: React.FC<DetailsProps> = ({ account, refresh, signOut }) => {
	// Which provider has an action in flight, so only that row shows it.
	const [pending, setPending] = useState<SocialProvider | null>(null)
	const [signingOut, setSigningOut] = useState(false)
	const [deletePhrase, setDeletePhrase] = useState("")
	const [deleting, setDeleting] = useState(false)
	const deleteArmed = deletePhrase.trim().toLowerCase() === DELETE_PHRASE

	// The display-name field is a draft of the stored value. Re-seeded when the
	// account re-reads (after a save, or a refresh from elsewhere) so the field
	// never shows a stale edit as if it were saved.
	const [nameDraft, setNameDraft] = useState(account.display_name ?? "")
	// eslint-disable-next-line react-hooks/set-state-in-effect -- a draft re-seeded when the account re-reads
	useEffect(() => setNameDraft(account.display_name ?? ""), [account.display_name])
	const [savingName, setSavingName] = useState(false)
	// A content creator's channel, the same way. What comes back can differ from
	// what was typed: the server keeps an address it builds itself.
	const storedChannel = account.channel?.url ?? ""
	const [channelDraft, setChannelDraft] = useState(storedChannel)
	// eslint-disable-next-line react-hooks/set-state-in-effect -- a draft re-seeded when the account re-reads
	useEffect(() => setChannelDraft(storedChannel), [storedChannel])
	const [savingChannel, setSavingChannel] = useState(false)
	const channelChanged = channelDraft.trim() !== storedChannel
	// Which slot the picker is open for (null: closed). Slot 0 is the picture.
	const [pickerSlot, setPickerSlot] = useState<number | null>(null)
	const [savingOshis, setSavingOshis] = useState(false)

	// The bell's "Settings" link is /account#notifications. React Router
	// changes the URL without the navigation the browser would scroll on, and
	// useScrollReset leaves a #hash landing to the page, so scroll by hand (as
	// the FAQ does). This lives in AccountDetails, not the page, because the
	// section only exists once the account has loaded; mounting here is "it
	// landed". The section's scroll-mt-24 keeps it clear of the navbar.
	const { hash } = useLocation()
	useEffect(() => {
		if (!hash) return
		document.getElementById(decodeURIComponent(hash.slice(1)))?.scrollIntoView({ behavior: "smooth", block: "start" })
	}, [hash])
	const trimmedName = nameDraft.trim()
	// `?? ""` / `?? []` / `?? 0`: an API from before these fields exist sends
	// none of them, and the page must read that as "nothing set, no slots",
	// not crash. Same tolerance CalculatorProvider gives keys that arrived
	// after the rest — it is what dev:live shows until the deploy.
	const storedName = account.display_name ?? ""
	const oshis = account.oshis ?? []
	const oshiSlots = account.oshi_slots ?? 0
	// Covered slots with no pick yet. Never negative: a lapse can leave more
	// held picks than covered slots.
	const openSlots = Math.max(0, oshiSlots - oshis.length)
	const oshiIds = oshis.map((oshi) => oshi.id)
	const nameChanged = trimmedName !== storedName
	// What the header and the avatar fallback go by: the chosen name, else the handle.
	const shownName = storedName || account.username

	const linkedFor = (provider: SocialProvider) =>
		account.linked_providers.find((row) => row.provider === provider)
	// The server refuses to remove the last sign-in method of a password-less
	// account (there is no email to recover through). Disabling the button is a
	// courtesy so the refusal is not a surprise; the rule itself lives there.
	const isOnlyMethod = account.linked_providers.length <= 1
	const patreonLinked = linkedFor("patreon") !== undefined
	const supporter = account.supporter

	const handleConnect = async (provider: SocialProvider): Promise<void> => {
		setPending(provider)
		try {
			// On success the browser navigates to the provider; nothing below runs.
			await startAccountLink(provider)
		} catch (e: unknown) {
			toast.error(messageFrom(e, `Could not start connecting ${PROVIDERS[provider].label}.`))
			setPending(null)
		}
	}

	const handleDisconnect = async (provider: SocialProvider): Promise<void> => {
		setPending(provider)
		try {
			await unlinkProvider(provider)
			toast.success(`${PROVIDERS[provider].label} disconnected.`)
			// Entitlement may have changed too (Patreon), so re-read the whole
			// account rather than patching the list locally.
			refresh()
		} catch (e: unknown) {
			toast.error(messageFrom(e, `Could not disconnect ${PROVIDERS[provider].label}.`))
		} finally {
			setPending(null)
		}
	}

	/**
	 * One writer for every preference. Resolves true on success, after asking
	 * AuthProvider to re-read the account so the navbar picks the change up too.
	 * `onSaved` gets the account the server answered with, for a field whose
	 * stored value isn't the one typed.
	 */
	const savePreferences = async (
		body: AccountPreferencesPatch,
		success: string,
		onSaved?: (saved: Account) => void
	): Promise<boolean> => {
		try {
			const response = await accountPatch(body)
			if (!response.ok) {
				toast.error(await patchErrorMessage(response))
				return false
			}
			onSaved?.((await response.json()) as Account)
			toast.success(success)
			refresh()
			return true
		} catch (err) {
			console.error(err)
			toast.error("Could not save your changes. Please try again.")
			return false
		}
	}

	const handleSaveName = async (): Promise<void> => {
		if (!nameChanged) return
		setSavingName(true)
		try {
			await savePreferences(
				{ display_name: trimmedName },
				trimmedName ? "Display name saved." : "Display name cleared."
			)
		} finally {
			setSavingName(false)
		}
	}

	const handleSaveChannel = async (): Promise<void> => {
		if (!channelChanged) return
		setSavingChannel(true)
		try {
			const typed = channelDraft.trim()
			await savePreferences(
				{ channel_url: typed },
				typed ? "Channel saved." : "Channel removed.",
				(saved) => setChannelDraft(saved.channel?.url ?? "")
			)
		} finally {
			setSavingChannel(false)
		}
	}

	/** One writer for the oshi list: the whole ordered list, every time. */
	const saveOshis = async (ids: number[], success: string): Promise<boolean> => {
		setSavingOshis(true)
		try {
			return await savePreferences({ oshis: ids }, success)
		} finally {
			setSavingOshis(false)
		}
	}

	// Resolves to whether it saved: the picker closes itself only on true.
	// Fills the slot it was opened for, replacing what was there or appending.
	const handleChooseOshi = async (uma: OshiOption): Promise<boolean> => {
		if (pickerSlot === null) return false
		const ids = [...oshiIds]
		if (pickerSlot < ids.length) ids[pickerSlot] = uma.id
		else ids.push(uma.id)
		return saveOshis(
			ids,
			pickerSlot === 0 ? `Your picture is now ${uma.name}.` : `${uma.name} added to your favorites.`
		)
	}

	// Reordering is how the picture changes: the first oshi is the picture.
	const handleMakePicture = async (id: number): Promise<void> => {
		const chosen = oshis.find((oshi) => oshi.id === id)
		await saveOshis(
			[id, ...oshiIds.filter((other) => other !== id)],
			`Your picture is now ${chosen?.name ?? "that uma"}.`
		)
	}

	const handleRemoveOshi = async (id: number): Promise<void> => {
		const removed = oshis.find((oshi) => oshi.id === id)
		await saveOshis(
			oshiIds.filter((other) => other !== id),
			`${removed?.name ?? "That uma"} removed from your favorites.`
		)
	}

	const handleSignOut = async (): Promise<void> => {
		setSigningOut(true)
		await signOut()
		// A full load so every provider starts over as a guest; the home page is
		// the natural place to land from here.
		window.location.assign("/")
	}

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

	const benefitLabels = (supporter.benefits ?? [])
		.filter((key) => key in BENEFIT_LABELS)
		.map((key) => BENEFIT_LABELS[key])

	// One switch hides both the name and, on Champion Class, the picture beside
	// it on the home page's supporter list, so its words say what it covers.
	// Keyed on the benefit the server sends, never the tier: the server alone
	// decides who gets a picture (calculatorapi/benefits.py). Not a
	// BENEFIT_LABELS entry: the switch's own wording is where it shows.
	const supporterListCopy = (supporter.benefits ?? []).includes("supporter_list_picture")
		? {
				label: "Show my name and picture in the supporter list",
				shown: "Your name and picture show in the supporter list.",
				hidden: "Your name and picture are hidden from the supporter list.",
			}
		: {
				label: "Show my name in the supporter list",
				shown: "Your name shows in the supporter list.",
				hidden: "Your name is hidden from the supporter list.",
			}

	return (
		<>
			{/* Identity: the picture, the name they go by, the tier. */}
			<div className="mt-6 flex items-start gap-4">
				<Avatar src={account.avatar_url} size="lg" framed={false} />
				<div className="min-w-0">
					<div className="flex flex-wrap items-center gap-2">
						<span className="truncate text-lg font-semibold text-gray-100">{shownName}</span>
						{supporter.is_supporter && supporter.tier && (
							<span className="rounded-full border border-brand/55 bg-brand/10 px-2 py-0.5 text-xs font-semibold text-brand">
								{supporter.tier}
							</span>
						)}
						{account.content_creator && <CreatorChip />}
					</div>
					{/* The handle stays on the page when a chosen name is shown: it is
					    the account's identity, and what to quote when asking for help. */}
					{storedName && (
						<div className="mt-0.5 font-mono text-xs text-gray-500">{account.username}</div>
					)}
					<p className="mt-1 text-xs leading-relaxed text-gray-500">
						{account.avatar_url && oshis[0]
							? `Your picture is ${oshis[0].name}, your first favorite.`
							: "Pick a favorite uma musume below and it becomes your picture."}{" "}
						We never store your real name, email or provider picture.
					</p>
				</div>
			</div>

			<OshiPicker
				open={pickerSlot !== null}
				currentId={pickerSlot !== null ? (oshiIds[pickerSlot] ?? null) : null}
				takenIds={oshiIds}
				variantsLocked={!(account.oshi_variants ?? false)}
				description={pickerSlot === 0 ? "This one is your picture." : "Added to your favorites."}
				onClose={() => setPickerSlot(null)}
				onChoose={handleChooseOshi}
			/>

			{/* Display name */}
			<section className={`${CARD} mt-6`} aria-labelledby="display-name">
				<h2 id="display-name" className={CARD_TITLE}>
					Display name
				</h2>
				<p className="mt-1 text-sm text-gray-400">
					The name you go by here. Names are unique, so one that someone else already uses
					will be refused. Leave it blank to go by your handle,{" "}
					<span className="font-mono text-gray-300">{account.username}</span>.
				</p>
				{/* The team's ask (2026-12-11): setting a name is agreeing to be seen by it,
				    which is why the supporter list shows it by default. */}
				<p className="mt-1 text-sm text-gray-400">
					Your display name is public: it shows beside your gallery posts and comments, and in
					the supporter list if you support us on Patreon.
				</p>
				<form
					className="mt-4 flex flex-wrap items-end gap-3"
					onSubmit={(event) => {
						event.preventDefault()
						void handleSaveName()
					}}
				>
					<label className="flex min-w-0 flex-1 flex-col gap-1 text-xs text-gray-400">
						Display name
						<input
							type="text"
							value={nameDraft}
							onChange={(event) => setNameDraft(event.target.value)}
							maxLength={DISPLAY_NAME_MAX}
							autoComplete="nickname"
							spellCheck={false}
							className={INPUT}
						/>
					</label>
					<button type="submit" disabled={!nameChanged || savingName} className={BUTTON_PRIMARY}>
						{savingName ? "Saving…" : "Save"}
					</button>
				</form>
				{/* The "shared plans on my profile card" switch retired with the old
				    share links (owner, 2026-12-01, notes/pull-plan-database-plan-3.md):
				    a card lists Library posts, and those are listed already. */}
			</section>

			{/* A content creator's channel link. Only they see the card; the server
			    refuses a link from anyone else. Text, not type="url", which would
			    refuse an address typed without https://. */}
			{account.content_creator && (
				<section className={`${CARD} mt-4`} aria-labelledby="content-creator">
					<h2 id="content-creator" className={CARD_TITLE}>
						Content creator
					</h2>
					<form
						className="mt-4 flex flex-wrap items-end gap-3"
						onSubmit={(event) => {
							event.preventDefault()
							void handleSaveChannel()
						}}
					>
						<label className="flex min-w-0 flex-1 flex-col gap-1 text-xs text-gray-400" title="Shows on your profile card">
							YouTube or Twitch channel
							<input
								type="text"
								inputMode="url"
								value={channelDraft}
								onChange={(event) => setChannelDraft(event.target.value)}
								placeholder="youtube.com/@name"
								autoComplete="off"
								autoCapitalize="none"
								spellCheck={false}
								className={INPUT}
							/>
						</label>
						<button type="submit" disabled={!channelChanged || savingChannel} className={BUTTON_PRIMARY}>
							{savingChannel ? "Saving…" : "Save"}
						</button>
					</form>
				</section>
			)}

			{/* Favorites: one tile per covered slot (everyone has at least one),
			    plus any held picks a lapse or downgrade stopped covering (greyed).
			    The server says how many are covered; the page does no tier maths. */}
			<section className={`${CARD} mt-4`} aria-labelledby="oshis">
				<h2 id="oshis" className={`${CARD_TITLE} flex items-center gap-2`}>
					<Star className="h-4 w-4 text-brand" aria-hidden="true" />
					Your favorite uma musume
				</h2>
				<p className="mt-1 text-sm leading-relaxed text-gray-400">
					The first one is your picture in the menu and on this page.{" "}
					{/* A creator on a lower tier has more slots than the tier gives. */}
					{supporter.is_supporter && !account.content_creator
						? `Your tier covers ${oshiSlots}.`
						: oshiSlots > 1
							? `You can pick ${oshiSlots}.`
							: "Free accounts get one. Patreon supporters get more, and the costume variants too."}
					{oshis.length > oshiSlots &&
						" The greyed ones are kept, but not shown, until your tier covers them again."}
				</p>
				{/* The held picks, then ONE tile for the next empty slot (design
				    polish item 25). Every empty slot used to be its own large dashed
				    box: seven of them, two rows, before anything was picked. The add
				    tile says how many slots are left instead. With nothing picked it
				    is "Pick your picture" alone: the first pick IS the picture, so
				    offering "Add a favorite" beside it would have one choice do
				    something its label does not say. */}
				<ul className="mt-4 grid grid-cols-[repeat(auto-fill,minmax(8.5rem,1fr))] gap-3">
					{Array.from({ length: oshis.length + (openSlots > 0 ? 1 : 0) }, (_, slot) => {
						const oshi = oshis[slot]
						const covered = slot < oshiSlots
						if (!oshi) {
							return (
								<li key={`empty-${slot}`}>
									<button
										type="button"
										onClick={() => setPickerSlot(slot)}
										disabled={savingOshis}
										className="flex h-full min-h-40 w-full flex-col items-center justify-center gap-2 rounded-lg border border-dashed border-gray-600 p-3 text-xs font-medium text-gray-400 transition hover:border-brand/60 hover:text-gray-200 disabled:cursor-not-allowed disabled:opacity-50"
									>
										<ImagePlus className="h-6 w-6" aria-hidden="true" />
										{slot === 0 ? "Pick your picture" : "Add a favorite"}
										{slot > 0 && (
											<span className="text-[11px] font-normal text-gray-500">
												{openSlots === 1 ? "1 slot left" : `${openSlots} slots left`}
											</span>
										)}
									</button>
								</li>
							)
						}
						return (
							<li
								key={oshi.id}
								className={`flex flex-col items-center rounded-lg border p-3 text-center ${
									covered ? "border-gray-600 bg-gray-700/50" : "border-gray-700 bg-gray-800 opacity-60"
								}`}
							>
								<Avatar src={oshi.image || null} layers={oshi.layers} size="lg" oshi={covered} />
								<span className="mt-2 line-clamp-2 min-h-8 text-xs font-medium leading-tight text-gray-100">
									{oshi.name}
								</span>
								<span className="mt-1 min-h-4 text-[10px] uppercase tracking-wider text-gray-500">
									{slot === 0 && covered ? "Your picture" : !covered ? "Not covered" : ""}
								</span>
								<div className="mt-2 flex flex-wrap justify-center gap-1.5">
									{covered && slot > 0 && (
										<button
											type="button"
											onClick={() => void handleMakePicture(oshi.id)}
											disabled={savingOshis}
											aria-label={`Make ${oshi.name} your picture`}
											className="rounded border border-gray-600 px-1.5 py-1 text-[11px] text-gray-300 transition hover:border-gray-500 hover:bg-gray-700 hover:text-gray-100 disabled:opacity-50"
										>
											Make picture
										</button>
									)}
									{covered && (
										<button
											type="button"
											onClick={() => setPickerSlot(slot)}
											disabled={savingOshis}
											aria-label={`Change ${oshi.name}`}
											className="rounded border border-gray-600 px-1.5 py-1 text-[11px] text-gray-300 transition hover:border-gray-500 hover:bg-gray-700 hover:text-gray-100 disabled:opacity-50"
										>
											Change
										</button>
									)}
									<button
										type="button"
										onClick={() => void handleRemoveOshi(oshi.id)}
										disabled={savingOshis}
										aria-label={`Remove ${oshi.name}`}
										className="rounded border border-gray-600 p-1 text-gray-400 transition hover:border-gray-500 hover:bg-gray-700 hover:text-gray-100 disabled:opacity-50"
									>
										<X className="h-3.5 w-3.5" aria-hidden="true" />
									</button>
								</div>
							</li>
						)
					})}
				</ul>
				{!supporter.is_supporter && oshiSlots < MOST_OSHI_SLOTS && (
					<a
						href={PATREON_URL}
						target="_blank"
						rel="noopener noreferrer"
						className="mt-4 inline-flex items-center gap-1 text-sm text-brand underline-offset-2 hover:underline"
					>
						{oshis.length > oshiSlots ? "Renew on Patreon" : "More slots on Patreon"}
						<ArrowUpRight className="h-3.5 w-3.5" aria-hidden="true" />
					</a>
				)}
			</section>

			{/* What they posted, saved and upvoted: a page of its own since 2026-12-29. */}
			<Link to="/app/posts" className={`${CARD} group mt-4 flex items-center justify-between gap-3`}>
				<span className={CARD_TITLE}>Your posts</span>
				<ArrowRight className="h-4 w-4 text-brand transition group-hover:translate-x-0.5" aria-hidden="true" />
			</Link>

			{/* Their veterans, kept on the Collection page. */}
			<CollectionSummary className={`${CARD} mt-4`} titleClassName={CARD_TITLE} />

			{/* Sign-in methods */}
			<section className={`${CARD} mt-4`} aria-labelledby="sign-in-methods">
				<h2 id="sign-in-methods" className={CARD_TITLE}>
					Sign-in methods
				</h2>
				<p className="mt-1 text-sm text-gray-400">
					Connect more than one so you can sign in either way. Each provider can be
					connected to one account.
				</p>
				<ul className="mt-4 divide-y divide-gray-700">
					{SOCIAL_PROVIDERS.map((provider) => {
						const { label, Mark } = PROVIDERS[provider]
						const linked = linkedFor(provider)
						const busy = pending === provider
						return (
							<li key={provider} className="flex flex-wrap items-center justify-between gap-3 py-3">
								<div className="flex min-w-0 items-center gap-3">
									<span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-gray-700 text-gray-100">
										<Mark />
									</span>
									<div className="min-w-0">
										<div className="text-sm font-medium text-gray-100">{label}</div>
										<div className="text-xs text-gray-400">
											{linked ? `Connected ${formatDate(linked.linked_at)}` : "Not connected"}
										</div>
										{linked && provider === "patreon" && (
											<div className="mt-0.5 text-xs text-gray-500">
												Disconnecting also removes your supporter status here until you reconnect.
											</div>
										)}
									</div>
								</div>
								{linked ? (
									<button
										type="button"
										onClick={() => void handleDisconnect(provider)}
										disabled={busy || isOnlyMethod}
										title={
											isOnlyMethod
												? "This is the only way to sign in to this account. Connect another provider first."
												: undefined
										}
										className={BUTTON_GHOST}
									>
										{busy ? "Disconnecting…" : "Disconnect"}
									</button>
								) : (
									<button
										type="button"
										onClick={() => void handleConnect(provider)}
										disabled={pending !== null}
										className={BUTTON_PRIMARY}
									>
										{busy ? "Redirecting…" : "Connect"}
									</button>
								)}
							</li>
						)
					})}
				</ul>
			</section>

			{/* Patreon supporter */}
			<section className={`${CARD} mt-4`} aria-labelledby="supporter-status">
				<h2 id="supporter-status" className={`${CARD_TITLE} flex items-center gap-2`}>
					<Heart className="h-4 w-4 text-brand" aria-hidden="true" />
					Patreon supporter
				</h2>
				{supporter.is_supporter ? (
					<>
						<p className="mt-2 text-sm leading-relaxed text-gray-300">
							Thank you for supporting the site
							{supporter.tier ? ` on the ${supporter.tier} tier` : ""}.
						</p>
						{benefitLabels.length > 0 && (
							<>
								<h3 className="mt-4 text-xs font-semibold uppercase tracking-wider text-gray-500">
									Your benefits
								</h3>
								<ul className="mt-1.5 flex flex-wrap gap-2">
									{benefitLabels.map((label) => (
										<li
											key={label}
											className="rounded-full border border-gray-600 bg-gray-700 px-2.5 py-0.5 text-xs font-medium text-gray-200"
										>
											{label}
										</li>
									))}
								</ul>
							</>
						)}
						{/* Their switch for the tier beside their gallery posts and comments. */}
						<div className="mt-4 flex items-center justify-between gap-3">
							<span className="text-sm text-gray-300">
								Show my tier on my gallery posts and comments
							</span>
							<ToggleSwitch
								checked={account.show_supporter_badge ?? true}
								ariaLabel="Show my tier on my gallery posts and comments"
								onChange={(checked) =>
									void savePreferences(
										{ show_supporter_badge: checked },
										checked ? "Your tier shows in the gallery." : "Your tier is hidden in the gallery."
									)
								}
							/>
						</div>
						{/* Their switch for being thanked by name on the home page. The list
						    names only a display name set here, so without one there is
						    nothing to switch: say how to get listed instead. */}
						{account.display_name ? (
							<div className="mt-3 flex items-center justify-between gap-3">
								<span className="text-sm text-gray-300">{supporterListCopy.label}</span>
								<ToggleSwitch
									checked={account.show_name_on_supporters ?? true}
									ariaLabel={supporterListCopy.label}
									onChange={(checked) =>
										void savePreferences(
											{ show_name_on_supporters: checked },
											checked ? supporterListCopy.shown : supporterListCopy.hidden
										)
									}
								/>
							</div>
						) : (
							<p className="mt-3 text-sm text-gray-400">
								Set a display name above to be listed by it in the supporter list.
							</p>
						)}
					</>
				) : patreonLinked ? (
					<>
						<p className="mt-2 text-sm leading-relaxed text-gray-300">
							Your Patreon is connected, but we don't see an active pledge on it. Pledges
							sync once a day, so if you pledged in the last 24 hours, check back tomorrow.
						</p>
						<a
							href={PATREON_URL}
							target="_blank"
							rel="noopener noreferrer"
							className="mt-3 inline-flex items-center gap-1 text-sm text-brand underline-offset-2 hover:underline"
						>
							Support the site on Patreon
							<ArrowUpRight className="h-3.5 w-3.5" aria-hidden="true" />
						</a>
					</>
				) : (
					<>
						<p className="mt-2 text-sm leading-relaxed text-gray-300">
							Connect the Patreon account you pledge with and you'll be recognised as a
							supporter here.
						</p>
						<div className="mt-3 flex flex-wrap items-center gap-3">
							<button
								type="button"
								onClick={() => void handleConnect("patreon")}
								disabled={pending !== null}
								className={BUTTON_PRIMARY}
							>
								{pending === "patreon" ? "Redirecting…" : "Connect Patreon"}
							</button>
							<a
								href={PATREON_URL}
								target="_blank"
								rel="noopener noreferrer"
								className="inline-flex items-center gap-1 text-sm text-gray-400 underline-offset-2 hover:text-brand hover:underline"
							>
								Not a patron yet?
								<ArrowUpRight className="h-3.5 w-3.5" aria-hidden="true" />
							</a>
						</div>
					</>
				)}
			</section>

			{/* The bell's switches, one per kind (owner, 2026-11-30:
			    "All of these features can be turned on and off inside the user's
			    profile page"). Stored as the kinds switched OFF, so a kind added
			    later starts on. The bell's Settings link lands here. */}
			<section id="notifications" className={`${CARD} mt-4 scroll-mt-24`} aria-labelledby="notifications-title">
				<h2 id="notifications-title" className={`${CARD_TITLE} flex items-center gap-2`}>
					<Bell className="h-4 w-4 text-brand" aria-hidden="true" />
					Notifications
				</h2>
				<ul className="mt-3 flex flex-col gap-3">
					{NOTIFICATION_KINDS.map((kind) => {
						const off = account.notifications_off ?? []
						const on = !off.includes(kind)
						return (
							<li key={kind} className="flex items-center justify-between gap-3">
								<span className="text-sm text-gray-300">{NOTIFICATION_LABELS[kind]}</span>
								<ToggleSwitch
									checked={on}
									ariaLabel={NOTIFICATION_LABELS[kind]}
									onChange={(checked) =>
										void savePreferences(
											{ notifications_off: checked ? off.filter((key) => key !== kind) : [...off, kind] },
											checked ? "Turned on." : "Turned off.",
										)
									}
								/>
							</li>
						)
					})}
				</ul>
			</section>

			{/* Session */}
			<section className={`${CARD} mt-4`} aria-labelledby="session">
				<h2 id="session" className={CARD_TITLE}>
					Session
				</h2>
				<p className="mt-1 text-sm text-gray-400">
					Signing out only affects this browser. Your plan stays saved to your account.
				</p>
				<button
					type="button"
					onClick={() => void handleSignOut()}
					disabled={signingOut}
					className={`${BUTTON_GHOST} mt-4 inline-flex items-center gap-2`}
				>
					<LogOut className="h-4 w-4" aria-hidden="true" />
					{signingOut ? "Signing out…" : "Sign out"}
				</button>
			</section>

			{/* Delete account. Irreversible, so the button arms only after the
			    phrase is typed — there is no email on file to send a recovery
			    link to, by design, which makes the confirmation the only guard. */}
			<section className={`${CARD} mt-4 border-red-500/30`} aria-labelledby="delete-account">
				<h2 id="delete-account" className={CARD_TITLE}>
					Delete account
				</h2>
				<p className="mt-1 text-sm leading-relaxed text-gray-400">
					This permanently removes your saved plan, your connected sign-in methods, your
					display name and your favorite umas. It can't be undone. A Patreon pledge is unaffected,
					since it belongs to your Patreon account, not to this one.
				</p>
				<form
					className="mt-4 flex flex-wrap items-end gap-3"
					onSubmit={(event) => {
						event.preventDefault()
						void handleDelete()
					}}
				>
					<label className="flex min-w-0 flex-1 flex-col gap-1 text-xs text-gray-400">
						Type <span className="font-mono text-gray-200">{DELETE_PHRASE}</span> to confirm
						<input
							type="text"
							value={deletePhrase}
							onChange={(event) => setDeletePhrase(event.target.value)}
							autoComplete="off"
							spellCheck={false}
							className="rounded-lg border border-gray-600 bg-gray-900 px-3 py-1.5 text-sm text-gray-100 outline-none transition focus:border-red-400/70"
						/>
					</label>
					<button
						type="submit"
						disabled={!deleteArmed || deleting}
						className={`${BUTTON_DANGER} inline-flex items-center gap-2`}
					>
						<Trash2 className="h-4 w-4" aria-hidden="true" />
						{deleting ? "Deleting…" : "Delete my account"}
					</button>
				</form>
			</section>
		</>
	)
}

export const AccountPage: React.FC = () => {
	useDocumentMeta(
		"Account",
		"Manage the sign-in providers connected to your Uma Musume Carat Calculator account and see your Patreon supporter status.",
		true
	)

	const { isLoggedIn, status, account, refresh, signOut } = useAccount()

	// Their posts were a section here until 2026-12-29, its tab in `?posts=`. An
	// old link goes on to the Your posts page, before the guest card below, so
	// signing in from there brings a guest back to it.
	const { search } = useLocation()
	const posts = new URLSearchParams(search).get("posts")
	if (posts !== null) {
		const tab = posts === "saved" || posts === "upvoted" ? `?tab=${posts}` : ""
		return <Navigate to={`/app/posts${tab}`} replace />
	}

	let body: React.ReactNode
	if (!isLoggedIn) {
		body = <GuestCard />
	} else if (status === "error") {
		body = <LoadError onRetry={refresh} />
	} else if (account === null) {
		// "loading", or a token that has not been checked yet.
		body = <Loading />
	} else {
		body = <AccountDetails account={account} refresh={refresh} signOut={signOut} />
	}

	return <Shell>{body}</Shell>
}
