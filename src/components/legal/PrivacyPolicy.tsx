import type React from "react"
import { Link } from "react-router-dom"
import { Navbar } from "../navbar/Navbar"
import { Footer } from "../footer/Footer"
import { useDocumentMeta } from "../../hooks/useDocumentMeta"
import { DISCORD_INVITE_URL } from "../../constants/links"

// Shared text styles so the sections stay visually consistent and easy to tweak.
const heading = "section-heading mt-10"
const subheading = "card-heading mt-6"
const paragraph = "mt-3 leading-relaxed text-gray-300"
const list = "mt-3 list-disc space-y-1 pl-6 leading-relaxed text-gray-300"
const link = "text-brand transition hover:text-brand/75"

// The person responsible for the data (the "controller" in GDPR terms) and the
// one address every request goes to. Kept in one place so the two mentions below
// cannot drift apart.
const CONTROLLER_NAME = "Henry (Henry Handsome Derby)"
const CONTACT_EMAIL = "Henryhandsomederby@gmail.com"

/**
 * Public Privacy Policy page (route: /privacy-policy).
 *
 * Written to satisfy GDPR Articles 13 and 14 (and the UK GDPR) as well as the
 * ad networks' publisher policies. It describes what the site ACTUALLY does, so
 * a change to data handling anywhere in the codebase is a change here too:
 * visits.py (the counter), index.html (Analytics and the ad tag), the account
 * views, the Feedback page, and the Patreon supporter sync (MEMBER_FIELDS in the
 * API's patreon_api.py, and the PatreonSupporter model it fills: those rows are
 * about people who may never visit the Site, which is GDPR Article 14 territory).
 * It is not legal advice.
 */
export const PrivacyPolicy: React.FC = () => {
	useDocumentMeta("Privacy Policy", "What the Uma Musume Carat Calculator collects, why, how long it is kept, and your rights. Accounts hold no email address or real name, and no visitor's IP address is ever stored.")

	return (
		// flex-1 on <main> absorbs any leftover viewport height so the footer keeps its
		// fixed ~53px band at the bottom of a short page — leftover space sits above it,
		// not below (footer and page share bg-gray-900, so slack underneath would read as
		// a giant footer). Long content pushes the footer past the fold and it scrolls
		// away normally; note there is no overflow-y-auto here, so the *page* scrolls
		// rather than a nested region, which is what kept the footer permanently visible.
		<div className="flex min-h-dvh flex-col bg-gray-900">
			<Navbar />
			<main id="content" tabIndex={-1} className="flex-1 outline-none">
				<div className="mx-auto max-w-read px-4 py-8">
					<h1 className="page-title">Privacy Policy</h1>
					<p className="mt-2 text-sm text-gray-500">Last updated: December 31, 2026</p>

					<p className={paragraph}>
						This policy explains what the Uma Musume Carat Calculator (&quot;the Site&quot;)
						collects, why, how long it is kept, and what you can do about it. It is written
						to meet the EU and UK General Data Protection Regulation (GDPR), and it applies
						to everyone who uses the Site, wherever they are.
					</p>

					<h2 className={heading}>The Short Version</h2>
					<p className={paragraph}>
						The Site holds as little about you as it can. Whether you visit as a guest or
						sign in, we do <strong>not</strong> collect or store:
					</p>
					<ul className={list}>
						<li>your email address</li>
						<li>your real name, or the name on your Google, Discord or Patreon account</li>
						<li>your profile picture</li>
						<li>any password</li>
						<li>your IP address</li>
					</ul>
					<p className={paragraph}>
						What we do hold is described below: an anonymous account reference if you sign
						in, the plan you build, the PvP guides you write, anything you choose to post in the PvP gallery, an
						anonymous visitor count, and the data that Google Analytics and Raptive, our
						advertising partner, collect (with your consent in the EU, the EEA, the UK and
						Switzerland).
					</p>
					<p className={paragraph}>
						There are two exceptions. The first is Patreon supporters. If you pledge to us on
						Patreon, Patreon shares your name and email address with us, and we keep them in our
						supporter list. See &quot;Patreon Supporters&quot; below.
					</p>
					<p className={paragraph}>
						The second is content creators, who can choose to show a link to their YouTube or
						Twitch channel. See &quot;Content Creators&quot; below.
					</p>

					<h2 className={heading}>Who Is Responsible</h2>
					<p className={paragraph}>
						The Site is run by {CONTROLLER_NAME}, who is the data controller for everything
						described in this policy. There is no company behind it. For any question or
						request about your data, email{" "}
						<a href={`mailto:${CONTACT_EMAIL}`} className={link}>
							{CONTACT_EMAIL}
						</a>
						.
					</p>

					<h2 className={heading}>Information We Collect</h2>
					<p className={paragraph}>
						You can use the calculator without an account at all. If you choose to create
						one, you sign in through Google, Discord, or Patreon, and we collect as
						little as possible:
					</p>
					<ul className={list}>
						<li>
							An anonymous account reference supplied by Google, Discord, or Patreon.
							This is an opaque identifier that lets us recognize you when you return.
							It is specific to this Site and cannot be used to identify you elsewhere.
							You may link more than one of these to the same account.
						</li>
						<li>
							A randomly generated username, such as <code>user_a3f9c1</code>, created
							by us. You are not asked to choose one.
						</li>
						<li>
							A display name, if you choose one on your account page. It is shown to you,
							and to everyone else next to a team, plan or PvP guide you post, next to a
							comment you leave, and on your profile card (see below). You can change it whenever you like, and clear it once
							you have nothing posted.
						</li>
						<li>
							The favorite characters you pick on your account page. These are picks from
							the Site&apos;s own catalogue, not anything about you, and the first one is used
							as your picture, including next to anything you post in the gallery.
						</li>
					</ul>
					<p className={paragraph}>
						We never see your Google, Discord, or Patreon password. Those services verify it
						and only confirm to us that the sign-in succeeded. We request the narrowest
						permission each provider offers, so your email address and profile details
						are never sent to us in the first place; where a provider includes something
						about you anyway, such as a username, we discard it without storing it. In
						Patreon&apos;s case, signing in tells us that an account exists and, if you link
						it, whether it currently supports us. Signing in never sends us your email
						address, your pledge amount or your billing details. Supporters are covered
						separately in &quot;Patreon Supporters&quot; below.
					</p>
					<p className={paragraph}>
						When you use the calculator, we store the planning data you enter, including
						your current in-game resources (such as carats and tickets) and the date you
						say they are from, your selected
						income ranks, how many careers you do, the banners you plan to pull on, the selectors and packs you plan
						to buy, the umas you mark on the Legend Races page, with the Star Pieces you
						enter for each, when you entered them, your goal and your order, and any notes
						you write on your banners and campaigns. Unmarking an uma keeps her Star
						Pieces, in case you mark her again.
						Notes are shown only to you unless you choose to show them on a plan you share or
						post. This data is tied to your
						anonymous account so your plan is available the next time you sign in. If you
						use the Site as a guest, the same planning data is kept in your browser on
						your own device and is never sent to us. It stays there until you clear it,
						your browser removes it, or you sign in, at which point it is added to your
						account.
					</p>
					<p className={paragraph}>
						If you use the Team Trials planner, we store your lineups, the umas you plan to
						train with their decks, parents and targets, your weekly log and the notes you
						write. They are kept on your account, and only you can see them. As a guest, your
						lineups and planned umas stay in your browser and are never sent to us. When you
						sign in they are added to your account, except a lineup your account already has
						one of. That one stays in your browser until you clear it.
					</p>
					<p className={paragraph}>
						If you log your Champions Meeting runs on the PvP page, we store the umas you ran
						on each ticket and the results you enter. If you add veterans to your Collection,
						we store each one&apos;s uma, stats, aptitudes and skills, and if you mark the umas
						and support cards you own, we store which ones, with their stars or limit break.
						All of it is kept on your account only (a guest can&apos;t add any), and it is
						deleted with your account. Only you can see it, except a Finals win, win rates or an
						uma&apos;s parents you choose to show on a gallery post. We also count it into totals across
						all players, such as how often an uma wins in Champions Meeting. Your saved PvP
						teams count toward these totals too, whether or not you post them to the gallery.
						Your Team Trials lineups and matches count too, and so do the decks and parents of
						the veterans you run in them. A total never names anyone, but where few players run an
						uma, her figures can be one player&apos;s own. If you pick parents for an uma on
						My team, we store which umas or veterans they are and the sparks you typed for
						them. As a guest, they stay in your browser until you sign in. Only you can see
						them, unless you show them on a gallery post. If you import from files the game
						data tool umadump wrote, the files are read in your browser and we keep everything
						they say about your veterans, umas and cards, including your game account id and
						the notes you wrote on your veterans. Other players&apos; account ids in them (a
						veteran you borrowed, or a borrowed parent) are removed in your browser and never
						reach us. If you fill CM Runs from umadump&apos;s race replay files, they are read in
						your browser, and only your own umas&apos; places, running styles and the reasons
						they lost, and the uma that won each race, reach us. Other players&apos; names,
						account ids and builds in those files never
						leave your device. If you import umadump&apos;s gacha history, it is read in your
						browser, and the time, number of cards and cost of each pull, with the ★3 umas and
						SSR support cards it gave (and ★2 and SR ones from guaranteed tickets), reach us.
						Your game account id doesn&apos;t. If you read Team Trials match files, they are read in your
						browser too, and we store each match on your account: when it was played, its
						score and class, and for each of your runners which uma and veteran she is, her
						race, place, score and running style, the skills she carried and which of them
						fired. We keep your newest 1,000 matches and delete older ones. Your
						opponents&apos; teams never leave your device.
					</p>
					<p className={paragraph}>
						If you keep your pull history in your Collection, we store how many pulls you made
						on each banner and how you paid for them (full price, daily, free or with tickets),
						the ★3 umas and SSR support cards you got, the ★2 umas and SR cards from guaranteed
						tickets, and what you chose with selector tickets. Signed in, you see your own
						records on that page. We may also add everyone&apos;s pull history together into
						totals, such as how many pulls a banner got, with no names in them. You can remove
						one record or all of them there, or email us for a copy, and your records are
						deleted with your account.
					</p>
					<p className={paragraph}>
						If you start the umadump watch, the Site keeps reading the folder you picked while
						you have any calculator page open, until you stop it. It saves the same things as
						when you pick those files yourself. It also compares the game account id in the files
						and folder names with the one from your last import, so two game accounts don&apos;t get mixed up. Your
						browser remembers the folder, your choices for the watch and, if you play on another
						game account, a scrambled form of that account&apos;s id. Those stay on your device,
						and pressing Stop deletes them.
					</p>
					<p className={paragraph}>
						If you look up a veteran by Partner ID, our server asks the game&apos;s servers for
						her. We send them the ID and nothing about you. If you add her, we store what the
						game says about her on your account. She may be another player&apos;s, so her
						trainer&apos;s name, account ids and note on her are removed before she is saved.
					</p>
					<p className={paragraph}>
						If you&apos;re signed in, the notification bell keeps a list of the comments left
						on your posts and the replies to your comments: which comment it was, and whether
						you&apos;ve opened the bell since. It doesn&apos;t keep a copy of the comment. The bell
						shows it as it stands in its thread, and a comment that&apos;s removed or deleted
						drops off the list. We keep your newest 50, and the list is deleted with your
						account. We also store which kinds of notification you turned off on your account
						page, and when you last opened the bell. Site news (banners, events, the changelog)
						is worked out for everyone and isn&apos;t stored per person.
						The Changelog page remembers in your browser which entry was the newest when you last
						opened it, so it can mark the ones after it as new. That is never sent to us.
					</p>

					<h2 className={heading}>The PvP Gallery</h2>
					<p className={paragraph}>
						Posting a team to the gallery is your choice, and the post dialog asks you to
						agree first. Once you post, everyone can see the team, your caption and strategy, your
						display name, your favorite character picture and, if you support us on Patreon and
						leave it switched on, your tier. You can also choose to show which of your umas won
						the Finals and in which group, and how many of the races you logged with that team
						each uma won. Those numbers change as you log more races. You can hide either at any
						time. You can also choose to show the parents and grandparents of your umas: which
						umas they are and their sparks. We never show whose they are. To remove them, update
						the post without the box, or take it down. Your name, picture and tier also show next to any comment you write, on a
						team or on a PvP guide. A thumbs-up you give a comment only adds to its count: nobody
						can see who gave it.
					</p>
					<p className={paragraph}>
						When you share or post a pull plan, you pick who can see it: only you, anyone with its
						link (it isn&apos;t listed anywhere), or everyone in the Pull Plan Library. When someone
						other than you can see it, its banners and pull counts are shown with your name, picture
						and tier. Your notes, your ranks and income settings, the resources you hold now (carats,
						tickets, shards and crystals), and the selectors and packs you plan
						to buy (with the cards you picked for them and for each step-up) are each shown only if you
						tick the box for them. A note on a campaign is shown only if you tick both the notes box and
						the selectors box. You can also add how much you spend on the game in a year, in US
						dollars. It is optional and it is the number you type: we never work it out from your
						plan. It shows beside your name to anyone who can see the plan, until you change or
						remove it. The rest of what is shown is a copy from that moment: take the post down, or update
						it without the box, to remove something.
					</p>
					<p className={paragraph}>
						Share links made before December 7, 2026 keep working until you turn them off in the plan
						menu. They show the plan as it is now, without your name, and anyone with the link can
						copy it. A copy includes your notes, or your carats, tickets, ranks and planned
						purchases, only if you ticked that when you made the link.
					</p>
					<p className={paragraph}>
						If you write your own PvP guide, it is kept on your account and only you can see it
						until you post it. Posting asks you to agree first, as for a team. Once you post, everyone
						who can read community guides sees the guide, its title, your display name, picture
						and tier. What is shown is a copy from that moment: you can keep editing yours, and the
						post changes only when you update it.
					</p>
					<p className={paragraph}>
						Anyone who can see your post or comment can open your profile card. It shows the same
						name, picture and tier, your favorite characters and your other gallery posts. A
						content creator&apos;s card also shows their label and their channel link (see
						&quot;Content Creators&quot; below). A plan that only you, or only people with its link, can see never appears there.
					</p>
					<ul className={list}>
						<li>
							<strong>Upvotes</strong>: we store which posts you upvoted, so each person
							counts once. Nobody else can see who upvoted what.
						</li>
						<li>
							<strong>Saved posts</strong>: we store which posts you saved, so you can find
							them again. Nobody else can see what you saved.
						</li>
						<li>
							<strong>Views</strong>: we count how often each post is opened. To count each
							person once a day, the server keeps a scrambled value in its memory for a day.
							It is never written to our database.
						</li>
						<li>
							<strong>Reports</strong>: if you report a post or comment, we keep the report
							and your account reference for our moderators. They see reported posts and
							comments in a private channel on our Discord server, along with each report and
							the display name of whoever made it, and once they decide, that message is cut
							down to the decision alone. The person you reported is never told who you are.
						</li>
						<li>
							<strong>Link previews</strong>: when a post&apos;s link is shared on Discord, X
							or a similar service, that service fetches a picture of the team&apos;s three
							characters with their running styles, plus the event name and the characters&apos;
							names. A guide&apos;s link shows only the event name and the Site&apos;s own picture.
							Nothing about you is in either. Those services keep their own copy under their
							own policies, even after a post is taken down.
						</li>
					</ul>
					<p className={paragraph}>
						Taking a post down deletes it with its votes and comments. Deleting your account
						deletes your posts, the guides you wrote, your votes, your saved posts, and your comments, except that a comment someone
						has replied to stays in its thread as &quot;[deleted]&quot;, with no text and no
						name.
					</p>

					<h2 className={heading}>Content Creators</h2>
					<p className={paragraph}>
						If you ask to be marked as a content creator, you message us on Discord with your
						channel and your username on the Site. We use them to decide. The message stays on
						Discord, under Discord&apos;s own privacy policy.
					</p>
					<p className={paragraph}>
						If we say yes, we store on your account that you are a content creator. A Content
						Creator label then shows next to your name on your posts, your comments and your
						profile card, and everyone who can see those can see it. If you don&apos;t want it any
						more, ask us and we will take it off.
					</p>
					<p className={paragraph}>
						A content creator can also add a link to their YouTube or Twitch channel on the
						Account page. This is your choice. We store only the link. We don&apos;t connect to
						your YouTube or Twitch account or collect anything from it. Anyone who can open your
						profile card sees the link. If your channel shows your name or your face, the link
						tells people who you are.
					</p>
					<p className={paragraph}>
						You can change or remove the link at any time. We may remove it too, for example if
						the channel isn&apos;t yours. If you stop being a content creator on the Site, the
						link is deleted. Deleting your account deletes both the label and the link.
					</p>

					<h2 className={heading}>Patreon Supporters</h2>
					<p className={paragraph}>
						If you pledge to us on a paid Patreon tier, Patreon shares some of your membership
						details with us as the page&apos;s creator. This happens whether or not you have an
						account on the Site. Every day we copy these details into our supporter list:
					</p>
					<ul className={list}>
						<li>the name on your Patreon account</li>
						<li>the email address on your Patreon account, if Patreon provides one</li>
						<li>your tier, the date your pledge started, and whether it is still active</li>
						<li>
							Patreon&apos;s ID number for your account, which lets us match your pledge to a
							Site account you sign in or link with Patreon
						</li>
					</ul>
					<p className={paragraph}>
						We don&apos;t ask Patreon for your postal address, phone number or payment
						history, so we never receive them. Free members of our Patreon page are not on
						the list.
					</p>
					<p className={paragraph}>
						We use the list to give supporters their benefits on the Site and to thank them.
						Your email address is seen only by Site staff, in our admin area, and only to
						tell supporters apart when two have similar names or one changes theirs. It is
						never shown on the Site, and we never use it to contact you.
					</p>
					<p className={paragraph}>
						The supporter list on the home page names you by the display name you set on your
						Site account, if your Patreon is linked to it. On Champion Class, your favorite
						character picture shows next to your name there too. You can switch that off on
						your Account page. Everyone else is counted without a name. Your Patreon name is never
						shown. If you link Patreon to your account, your tier can also show next to your
						gallery posts, and you can switch that off on your Account page too.
					</p>
					<p className={paragraph}>
						When a pledge ends, we keep your entry marked as inactive, so your start date
						is still there if you come back. Deleting
						your Site account unlinks your entry but does not delete it. To see what we hold
						about you as a supporter, correct it, or have it deleted, email us from the
						address on your Patreon account.
					</p>

					<h2 className={heading}>Why We Use It, and the Legal Basis</h2>
					<p className={paragraph}>
						GDPR requires a legal basis for each thing we do with your data. These are ours:
					</p>
					<ul className={list}>
						<li>
							<strong>Running your account and saving your plan</strong> (your account
							reference, username, display name, favorite characters and planning data). Basis:{" "}
							<strong>performance of a contract</strong>, Article 6(1)(b). This is the
							service you asked for when you signed in.
						</li>
						<li>
							<strong>Showing what you post in the gallery</strong> (your team, plan or guide, caption, strategy,
							comments, any Finals win, win rates or parents you choose to show, display name, picture and tier, and your profile
							card). Basis: <strong>your consent</strong>,
							Article 6(1)(a), given when you post. You withdraw it by taking the post down or
							deleting the comment.
						</li>
						<li>
							<strong>Keeping the supporter list</strong> (the Patreon details described
							above). Basis: <strong>legitimate interest</strong>, Article 6(1)(f), in giving
							supporters the benefits they pledged for, thanking them, and keeping an accurate
							record of who supports us. Showing your name on the home page (and, on Champion
							Class, your picture) is based on{" "}
							<strong>your consent</strong>, Article 6(1)(a).
						</li>
						<li>
							<strong>Marking content creators</strong> (the label, and the channel link if you
							add one). Basis: <strong>your consent</strong>, Article 6(1)(a), given when you
							ask for the label and when you save a link. You withdraw it by asking us to take
							the label off, or by removing the link.
						</li>
						<li>
							<strong>Moderating the gallery</strong> (reports, and limits on how often you
							can post or comment). Basis: <strong>legitimate interest</strong>, Article
							6(1)(f), in keeping the gallery free of spam and abuse.
						</li>
						<li>
							<strong>Counting visitors</strong> with the anonymous counter described
							below, and <strong>rate-limiting</strong> requests to keep the Site up.
							Basis: <strong>legitimate interest</strong>, Article 6(1)(f), in knowing
							whether the Site is used and in protecting it from abuse. The counter is
							designed so that this interest costs you nothing: no IP address and no
							identifier on your device.
						</li>
						<li>
							<strong>Aggregate statistics</strong> about how the calculator is used (for
							example, the share of accounts that enable a given income option, which
							banners are popular, how much is pulled on them, which umas win most in Champions
							Meeting, or how often a skill fires in Team Trials). Basis: <strong>legitimate interest</strong>, Article
							6(1)(f), in improving the Site. These figures are totals, averages and typical
							figures (medians) and never identify anyone. Anyone can see these figures on the Site&apos;s
							Rankings page, with the full lists for Patreon supporters: totals, averages and medians only, never
							a name, an account or one person&apos;s plan or team.
						</li>
						<li>
							<strong>Google Analytics</strong> and <strong>advertising cookies</strong>.
							Basis: <strong>your consent</strong>, Article 6(1)(a), if you are in the EU,
							the EEA, the UK or Switzerland. Neither sets a cookie there until you agree
							(see &quot;Cookies&quot; below).
						</li>
					</ul>
					<p className={paragraph}>
						We send no marketing of any kind. The only contact details we hold are
						supporters&apos; email addresses, used only as described in &quot;Patreon
						Supporters&quot;.
					</p>

					<h2 className={heading}>Traffic Measurement</h2>
					<h3 className={subheading}>Our own counter</h3>
					<p className={paragraph}>
						To understand how many people use the Site, we count page loads ourselves.
						When you load the Site,
						your browser sends a single request that increments a daily counter. That
						request also says which page you opened first and the name of the site that
						linked you here, if any, such as google.com, so we can see which pages and
						communities bring people in. We keep only the page and the site&apos;s name,
						never the rest of the link. The request sets no cookie, and it happens whether
						or not you have an account.
					</p>
					<p className={paragraph}>
						So that we can tell how many separate people visit, not just how many
						times the Site is opened, we combine your IP address and browser user agent
						into a scrambled value that cannot be turned back into either.{" "}
						<strong>Your IP address is never stored.</strong> We keep only that scrambled
						value, and we use it purely to avoid counting the same visitor twice.
					</p>
					<p className={paragraph}>
						The one exception is the staff-only admin area. For security, attempts to sign in
						there are logged with the IP address, the browser and the username that was typed.
					</p>
					<p className={paragraph}>
						The scrambling changes at the start of every calendar month, so the value
						representing you in one month bears no relation to the next. In practice this
						means we can recognize a repeat visit within a single month, which is what
						lets us report how many people used the Site that month. We{" "}
						<strong>cannot</strong> follow anyone from one month into the next, or build
						a long-term picture of any individual&apos;s activity. The scrambled values
						are deleted after 90 days; only anonymous totals are kept.
					</p>
					<p className={paragraph}>
						This counting uses no cookie and no identifier stored on your device, so it
						cannot be linked to you on any other website, or to anything else we hold. We
						never see who you are, only that some visitor, distinguishable from other
						visitors for the rest of the month, was here.
					</p>

					<h3 className={subheading}>Google Analytics</h3>
					<p className={paragraph}>
						We also use Google Analytics, a service run by Google, to see which pages are
						visited and roughly where visitors come from. With your consent, Google
						Analytics sets cookies and collects information such as the pages you view,
						your device and browser type, and your approximate location. Google processes
						this under its own{" "}
						<a href="https://policies.google.com/privacy" target="_blank" rel="noopener noreferrer" className={link}>
							privacy policy
						</a>
						, keeps it for at most 14 months, and does not receive your account details or
						anything you save in the calculator.
					</p>
					<p className={paragraph}>
						If you are in the EU, the EEA, the UK or Switzerland, Google Analytics starts
						in a no-cookie mode: nothing is stored on your device and nothing that
						identifies you is sent until you accept in the consent dialog described under
						&quot;Cookies&quot; below. Anywhere else it starts on. You can block it
						everywhere by installing the{" "}
						<a href="https://tools.google.com/dlpage/gaoptout" target="_blank" rel="noopener noreferrer" className={link}>
							Google Analytics opt-out browser add-on
						</a>
						.
					</p>

					<h2 className={heading}>Advertising</h2>
					{/* Raptive's required wording, verbatim (their "Advertising Privacy Policy
					    Snippet", 2026-11-03). The link text is the URL on purpose, as they give
					    it. Add no other Raptive link or contact detail anywhere in this policy:
					    their install checklist refuses a policy that carries one. */}
					<p className={paragraph}>
						CMI Marketing, Inc., d/b/a Raptive (&quot;Raptive&quot;) is a service provider of
						this Site for the purposes of placing advertising on the Site, and Raptive will
						collect and use certain data for advertising purposes. To learn more about
						Raptive&apos;s data usage, click here:{" "}
						<a href="https://raptive.com/creator-advertising-privacy-statement/" target="_blank" rel="noopener noreferrer" className={link}>
							https://raptive.com/creator-advertising-privacy-statement/
						</a>
					</p>
					<p className={paragraph}>
						Ads help pay for the Site&apos;s hosting. An advertising partner uses cookies to serve ads, and
						with your consent may use them to show ads based on your visits to this and
						other websites. Without that consent, in the regions listed above, any ads shown
						are not personalized.
					</p>
					<p className={paragraph}>
						You can opt out of personalized advertising from Google at{" "}
						<a href="https://www.google.com/settings/ads" target="_blank" rel="noopener noreferrer" className={link}>
							Google Ads Settings
						</a>
						, and from other partners at{" "}
						<a href="https://www.aboutads.info" target="_blank" rel="noopener noreferrer" className={link}>
							www.aboutads.info
						</a>
						. In the EU, the EEA, the UK and Switzerland, Raptive&apos;s consent dialog asks
						before any advertising cookie is set, and &quot;Update Privacy Preferences&quot; at
						the bottom of the page reopens it. In the United States and some other
						countries, a &quot;Do not sell or share my personal information&quot; link at the
						bottom of the page turns personalized ads off; selecting it again turns them
						back on.
					</p>

					<h2 className={heading}>Cookies and Local Storage</h2>
					<p className={paragraph}>
						The Site&apos;s own code sets <strong>no cookies</strong>. It uses your
						browser&apos;s local storage for four things: a sign-in token, so you stay
						signed in, a one-time code for signing in or connecting an account,
						your display preferences, such as the theme you picked, and your plan, the umas
						you mark on the Legend Races page with their Star Pieces, and your PvP teams and
						Team Trials lineups while you use the Site as a guest. All four are
						needed to run the Site as you asked for it, and none is sent anywhere
						else. You can remove a guest plan with &quot;Clear plan and start over&quot; in
						the calculator&apos;s settings, and everything by clearing the Site&apos;s data
						in your browser.
					</p>
					<p className={paragraph}>
						One cookie is set on every visit without asking, because the Site cannot work
						without it: <code>__cf_bm</code>, from Cloudflare, the network that delivers
						the Site and protects it from automated abuse. It tells Cloudflare that
						requests from your browser belong to one person and not a bot. It holds no
						information about you, cannot be read by our code, and expires 30 minutes
						after your last request. Cloudflare describes it in its{" "}
						<a href="https://www.cloudflare.com/privacypolicy/" target="_blank" rel="noopener noreferrer" className={link}>
							privacy policy
						</a>
						. Site staff who sign in to the admin area also receive a session cookie for
						that area; it is never set for visitors.
					</p>
					<p className={paragraph}>
						Google Analytics and Raptive are the only other services that set cookies. In
						the EU, the EEA, the UK and Switzerland neither sets one until you accept in
						Raptive&apos;s consent dialog, which appears on your first visit and covers
						Analytics as well as ads; &quot;Update Privacy Preferences&quot; at the bottom of
						the page reopens it whenever you want to change your answer. Elsewhere Analytics
						is on from the start, and Google&apos;s opt-out add-on, linked above, turns it
						off. You can also clear or block cookies in your browser settings; the
						calculator works without them.
					</p>
					<p className={paragraph}>
						The video on the home page is embedded in YouTube&apos;s privacy-enhanced mode,
						which does not set advertising cookies unless you play it. Anything the player
						stores from then on is governed by Google&apos;s privacy policy.
					</p>

					<h2 className={heading}>Feedback and Bug Reports</h2>
					<p className={paragraph}>
						Bug reports, data corrections and feature ideas go through our{" "}
						<a href={DISCORD_INVITE_URL} target="_blank" rel="noopener noreferrer" className={link}>
							Discord server
						</a>
						. Discord is a separate service: anything you post there is held by Discord
						under{" "}
						<a href="https://discord.com/privacy" target="_blank" rel="noopener noreferrer" className={link}>
							its own privacy policy
						</a>
						, and the Site never receives or stores it. The same goes for a request to be marked
						as a content creator, except that we store the result, as described above.
					</p>

					<h2 className={heading}>How Long We Keep It</h2>
					<ul className={list}>
						<li>
							<strong>Account data and your plan</strong>: until you delete your account.
							Deleting it removes everything at once.
						</li>
						<li>
							<strong>Gallery posts and comments</strong>: until you take them down or delete
							your account. A PvP guide you wrote stays until you delete it or your account,
							whether or not it is posted. Reports are kept as a record of what our moderators decided, with
							your account reference removed if you delete your account.
						</li>
						<li>
							<strong>A content creator&apos;s label and channel link</strong>: the label until
							we take it off, because you asked or because we decided to. The link until you or
							we remove it, or the label comes off. Both go when you delete your account.
						</li>
						<li>
							<strong>Patreon supporter list</strong>: while you pledge, then kept marked as
							inactive until you ask us to delete it.
						</li>
						<li>
							<strong>Visitor scrambled values</strong>: 90 days. The daily and monthly
							totals they produce contain nothing about anyone and are kept.
						</li>
						<li>
							<strong>Google Analytics data</strong>: at most 14 months, held by Google.
						</li>
						<li>
							<strong>Cloudflare&apos;s <code>__cf_bm</code> cookie</strong>: 30 minutes.
						</li>
						<li>
							<strong>Your consent choice</strong> (EU, EEA, UK and Switzerland): stored
							on your device by Raptive&apos;s consent dialog, until you change it there or
							clear your browser&apos;s data.
						</li>
					</ul>

					<h2 className={heading}>Where Your Data Is Stored</h2>
					<p className={paragraph}>
						The Site&apos;s database is hosted by DigitalOcean in the United States (New
						York), and it is delivered through Cloudflare&apos;s network, which handles each
						request at the data centre nearest you. Google Analytics, and Raptive and its
						advertising partners, process data in the United States as well. For visitors in the EU, the EEA, the UK and
						Switzerland this is a transfer outside your region. Google is certified under
						the EU-US Data Privacy Framework, and its UK and Swiss extensions, which the
						European Commission recognizes as adequate protection; Raptive&apos;s statement,
						linked above, covers its own transfers. For the database, the
						only personal data transferred is the account data, any content creator&apos;s
						channel link and the supporter list described above, and all of it is protected by Standard Contractual Clauses in DigitalOcean&apos;s data
						processing agreement.
					</p>

					<h2 className={heading}>Your Rights</h2>
					<p className={paragraph}>
						If you are in the EU, the EEA, the UK or Switzerland, GDPR gives you the
						following rights over your data. We extend them to everyone.
					</p>
					<ul className={list}>
						<li>
							<strong>Access</strong>: to know what we hold about you. Your{" "}
							<Link to="/account" className={link}>
								Account page
							</Link>{" "}
							shows all of it: your username, your linked sign-in methods, your display
							name, your favorite characters, your channel link if you added one, and the plans themselves are on the calculator.
						</li>
						<li>
							<strong>Rectification</strong>: to correct it. Everything we hold is editable
							by you on the Account page or in the calculator, except a Content Creator label,
							which we take off when you ask.
						</li>
						<li>
							<strong>Erasure</strong>: to have it deleted. The Delete Account
							page, linked from the Account page, does this immediately and completely. A Patreon
							supporter entry is kept separately: email us to have it deleted.
						</li>
						<li>
							<strong>Portability</strong>: to receive a copy of your data in a usable
							form. Email us and we will send your plan data, and your channel link if you
							added one, as a file.
						</li>
						<li>
							<strong>Restriction and objection</strong>: to ask us to stop or limit
							processing, including on legitimate-interest grounds. Email us.
						</li>
						<li>
							<strong>Withdraw consent</strong>: for Analytics and advertising cookies, at
							any time, through &quot;Update Privacy Preferences&quot; at the bottom of the
							page, or by clearing the Site&apos;s cookies in your browser. Withdrawing does
							not undo processing that already happened.
						</li>
						<li>
							<strong>Complain</strong>: to your national data protection authority if you
							think we have handled your data wrongly. We would rather hear from you first,
							but the choice is yours.
						</li>
					</ul>
					<p className={paragraph}>
						To make a request by email, include the username shown on your Account page. It
						is the only way we can tell which account is yours, because accounts have no
						email address to match you against. For a request about your Patreon supporter
						entry, write from the email address on your Patreon account. We answer within
						one month.
					</p>

					<h2 className={heading}>Account Recovery</h2>
					<p className={paragraph}>
						Because accounts have no email address, there is no password reset and no way for
						us to verify your identity if you lose access to every Google, Discord, or
						Patreon account you signed in with. If that happens, your saved plan cannot be
						recovered, and you would need to start a new plan. That is the trade-off
						for holding none of your personal data.
					</p>

					<h2 className={heading}>Children</h2>
					<p className={paragraph}>
						The Site is not aimed at children under 16, and we do not knowingly hold any
						data about them. Since we hold no age or contact details, we cannot tell; if you
						believe a child has created an account, email us and we will delete it.
					</p>

					<h2 className={heading}>Changes to This Policy</h2>
					<p className={paragraph}>
						We may update this Privacy Policy from time to time. Any changes will be posted on
						this page with an updated &quot;Last updated&quot; date, and a change that
						affects what we collect will also appear on the{" "}
						<Link to="/changelog" className={link}>
							Changelog
						</Link>
						.
					</p>

					<h2 className={heading}>Contact Us</h2>
					<p className={paragraph}>
						For anything about this policy or your data, email{" "}
						<a href={`mailto:${CONTACT_EMAIL}`} className={link}>
							{CONTACT_EMAIL}
						</a>
						.
					</p>
				</div>
			</main>
			<Footer />
		</div>
	)
}
