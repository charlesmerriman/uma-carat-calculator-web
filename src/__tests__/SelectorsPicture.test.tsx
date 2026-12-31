/**
 * The Selectors page's share picture: what it prints, when its button shows,
 * and how a long plan splits. The drawing itself (html-to-image) needs a real
 * browser, so it is stubbed; it was checked by hand in Chrome and WebKit.
 */
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { AnniversaryEvent, AnniversaryEventProduct, BannerStepUp, BannerSupport, BannerUma, UserCampaignNote, UserPlannedPurchase, UserStats, UserStepUpSelection } from '../types'
import { MAX_COLUMN_HEIGHT, isCompact, pictureColumns, type PictureCampaign } from '../components/selectors/share/selectorsPictureLayout'
import { downloadImage } from '../utils/shareImage'

vi.mock('../utils/shareImage', () => ({
  renderNodeToPng: vi.fn(() => Promise.resolve({ blob: new Blob(['png'], { type: 'image/png' }), missingArt: 0 })),
  shareSupport: vi.fn(() => ({ copy: false, share: false, preferShare: false })),
  newDrawCache: () => ({ fonts: new Map(), images: new Map() }),
  copyImage: vi.fn(),
  shareImageFile: vi.fn(),
  downloadImage: vi.fn(),
}))

let displayName = ''
vi.mock('../services/AuthContext', async () => ({
  ...(await vi.importActual<typeof import('../services/AuthContext')>('../services/AuthContext')),
  useAccount: () => ({ account: displayName ? { display_name: displayName, avatar_url: null } : null, isLoggedIn: !!displayName }),
}))

let campaigns: AnniversaryEvent[] = []
let purchases: UserPlannedPurchase[] = []
let webstore = false
let stepUps: BannerStepUp[] = []
let selections: UserStepUpSelection[] = []
let notes: UserCampaignNote[] | null = null
const setNotes = vi.fn()
let plans: { id: number; name: string; income_profile_id: number | null }[] = []

const UMAS = [{ id: 1, name: 'Oguri Cap', banner_timeline: { id: 1, name: 'Window' }, umas: [{ id: 104, name: 'Oguri Cap', rarity: 3, is_limited: false, image: 'o.png', portrait: 'o.png', first_jp_date: '2022-01-01' }] }] as unknown as BannerUma[]
const CARDS = [
  {
    id: 1,
    name: 'Kitasan Black',
    banner_timeline: { id: 2, name: 'Window' },
    support_cards: [
      { id: 7, name: 'Kitasan Black', rarity: 3, card_type: 'speed', image: 'k.png', first_jp_date: '2022-01-01' },
      { id: 8, name: 'Too New', rarity: 3, card_type: 'speed', image: 'n.png', first_jp_date: '2025-01-01' },
    ],
  },
] as unknown as BannerSupport[]

vi.mock('../services/CalculatorContext', () => ({
  useCalculatorDataSafe: () => null,
  useCalculatorData: () => ({
    userStatsData: { include_purchases_in_projection: false, webstore_bonus: webstore } as unknown as UserStats,
    anniversaryEventData: campaigns,
    userPlannedPurchaseData: purchases,
    setUserPlannedPurchaseData: vi.fn(),
    userCampaignNoteData: notes,
    setUserCampaignNoteData: setNotes,
    setUserStatsData: vi.fn(),
    umaBannerData: UMAS,
    supportBannerData: CARDS,
    stepUpBannerData: stepUps,
    userStepUpSelectionData: selections,
    setUserStepUpSelectionData: vi.fn(),
    plans,
    activePlanId: plans[0]?.id ?? null,
  }),
}))
// The page's tiles link to the Encyclopedia, which fetches; not what is tested.
vi.mock('../hooks/useEncyclopediaHrefs', () => ({ useEncyclopediaHrefs: () => ({ uma: () => null, card: () => null }) }))

const { Selectors } = await import('../components/selectors/Selectors')

const product = (id: number, fields: Partial<AnniversaryEventProduct>): AnniversaryEventProduct => ({
  id, product_type: 'carat_pack', name: '7500 Carat Pack', usd_cost: 70, paid_carat_amount: 7500, webstore_multiplier: 1.1,
  max_quantity: 3, jp_cutoff_date: '2023-01-01', jp_cutoff_date_override: null, order: id, ...fields,
})
const campaign = (id: number, name: string, products: AnniversaryEventProduct[]): AnniversaryEvent => ({
  id, name, event_type: 'anniversary', jp_cutoff_date: null, image: null, accent_label: '',
  start_date: `2099-0${id}-01T12:00:00Z`, main_start_date: `2099-0${id}-10T12:00:00Z`, end_date: `2099-0${id}-20T12:00:00Z`,
  is_predicted: false, applied_offset_days: 0, products, banner_parts: [],
})
const buy = (id: number, quantity: number, target: { uma?: number; support?: number } = {}): UserPlannedPurchase => ({
  tempId: id, product: id, quantity, target_uma: target.uma ?? null, target_support: target.support ?? null,
})

/** Opens the panel, which mounts the picture off screen, and returns the picture. */
async function openPicture(): Promise<HTMLElement> {
  render(<MemoryRouter><Selectors /></MemoryRouter>)
  fireEvent.click(screen.getByRole('button', { name: 'Share picture' }))
  await waitFor(() => expect(screen.getByRole('button', { name: 'Download' })).toBeEnabled())
  return document.querySelector<HTMLElement>('.share-picture')!
}

beforeEach(() => {
  campaigns = [
    campaign(1, 'First Fest', [
      product(1, {}),
      product(2, { product_type: 'uma_selector', name: '$21 Uma Selector', usd_cost: 21, paid_carat_amount: 1500, max_quantity: 1 }),
      product(3, { product_type: 'support_selector', name: '$70 SSR Selector', paid_carat_amount: 5000, max_quantity: 1 }),
    ]),
    campaign(2, 'Second Fest', [product(4, { product_type: 'support_selector', name: 'Free SSR Selector', usd_cost: 0, paid_carat_amount: 0, max_quantity: 1 })]),
    campaign(3, 'Third Fest', [product(5, {})]),
  ]
  purchases = [buy(1, 2), buy(2, 1, { uma: 104 }), buy(3, 1), buy(4, 1, { support: 7 })]
  webstore = false
  stepUps = []
  selections = []
  notes = []
  plans = []
  displayName = ''
})
afterEach(() => vi.clearAllMocks())

describe('SelectorsPicture', () => {
  it('draws each campaign with something planned, its picks and its packs', async () => {
    const picture = within(await openPicture())

    // A free selector alone is $0 and 0 carats, and still a campaign.
    expect(picture.getAllByRole('heading', { level: 3, hidden: true }).map((heading) => heading.textContent)).toEqual(['First Fest', 'Second Fest'])
    expect(picture.getByText('Oguri Cap')).toBeInTheDocument()
    expect(picture.getByText('Kitasan Black')).toBeInTheDocument()
    expect(picture.getByText('Not picked yet')).toBeInTheDocument()
    expect(picture.getByText('7500 Carat Pack')).toHaveTextContent('2x 7500 Carat Pack')
    expect(['$21', '$70', 'Free'].map((tag) => picture.getAllByText(tag).length)).toEqual([1, 1, 1])
    // The purchase dates the page's card shows, never the campaign's opening.
    expect(picture.getByText(/^2 campaigns/)).toHaveTextContent('2 campaigns, 2099/1/10 to 2099/2/20')
  })

  it('puts each price under its pick, and leaves the art bare', async () => {
    const picture = await openPicture()
    // The art, then the name, then the price: nothing over the art itself.
    const tile = within(picture).getByText('Oguri Cap').parentElement!
    expect([...tile.children].map((part) => part.textContent)).toEqual(['', 'Oguri Cap', '$21'])
  })

  it('sets a lone selector beside its words, and a row of them under the title', async () => {
    notes = [{ anniversary_event: 2, note: 'Kitasan first' }]
    const picture = await openPicture()
    fireEvent.click(screen.getByRole('checkbox', { name: 'Show my notes' }))
    // In a compact card the tile comes first and the title is inside the column beside it.
    const lone = within(picture).getByText('Second Fest').parentElement!
    expect(lone.previousElementSibling).toHaveTextContent('Kitasan BlackFree')
    expect(lone).toHaveTextContent('Second Fest2099/2/10 to 2099/2/20Kitasan first')
    // First Fest has two, so they stay a row under its title.
    expect(within(picture).getByText('First Fest').parentElement!.nextElementSibling).toHaveTextContent('Oguri Cap$21Not picked yet$70')
    await waitFor(() => expect(screen.getByRole('button', { name: 'Download' })).toBeEnabled())
  })

  it("prints the page's own carats, the webstore bonus apart", async () => {
    webstore = true
    const picture = within(await openPicture())

    // 2 x 7,500 + 1,500 + 5,000, and a tenth of it free.
    expect(picture.getByText(/^In all:/)).toHaveTextContent('In all: 21,500 paid carats + 2,150 free')
    expect(picture.getByText(/^Brings/)).toHaveTextContent('Brings 21,500 paid carats + 2,150 free')
  })

  it('leaves the line for the whole plan out when one campaign is all there is', async () => {
    purchases = [buy(1, 2)]
    const picture = within(await openPicture())
    expect(picture.queryByText(/^In all:/)).toBeNull()
    expect(picture.getByText(/^Brings/)).toHaveTextContent('Brings 15,000 paid carats')
  })

  it("draws a step-up's picked cards, and names and lights the guaranteed one", async () => {
    purchases = []
    stepUps = [
      { id: 1, name: 'SSR Select Step-Up', card_type: 'support', anniversary_event: 3, jp_cutoff_date: null },
      { id: 2, name: 'Untouched Step-Up', card_type: 'support', anniversary_event: 1, jp_cutoff_date: null },
    ] as unknown as BannerStepUp[]
    selections = [7, 8].map((support, at) => ({ banner_step_up: 1, uma: null, support, slot: at + 1, is_target: at === 1 }))
    const node = await openPicture()
    const picture = within(node)

    // Picks alone make a campaign; a step-up left on its default ten does not.
    expect(picture.getAllByRole('heading', { level: 3, hidden: true }).map((heading) => heading.textContent)).toEqual(['Third Fest'])
    expect(picture.getByText('SSR Select Step-Up')).toBeInTheDocument()
    expect(picture.getByText('Guaranteed: Too New')).toBeInTheDocument()
    expect(node.querySelectorAll('img[src*="ssr-glow-card"]')).toHaveLength(1)
  })

  it("numbers a step-up's cards when each climb guarantees a different one", async () => {
    purchases = []
    stepUps = [
      { id: 1, name: 'SSR Select Step-Up', card_type: 'support', anniversary_event: 3, jp_cutoff_date: null, banner_count: 3 },
    ] as unknown as BannerStepUp[]
    selections = [
      { banner_step_up: 1, uma: null, support: 7, slot: 1, is_target: true, later_pick: 3 },
      { banner_step_up: 1, uma: null, support: 8, slot: 2, is_target: false, later_pick: 2 },
    ]
    const node = await openPicture()
    expect(within(node).getByText(/^Guaranteed: 1 and 3\. .+, 2\. Too New$/)).toBeInTheDocument()
    expect(within(node).getByText('1, 3')).toBeInTheDocument()
    expect(within(node).getByText('2')).toBeInTheDocument()
    expect(node.querySelectorAll('img[src*="ssr-glow-card"]')).toHaveLength(2)
  })

  it('shows dollar totals only when asked to', async () => {
    const picture = await openPicture()
    const box = screen.getByRole('checkbox', { name: 'Show dollar totals' })

    // Off by default: the only dollars are the two tickets' own prices.
    expect(box).not.toBeChecked()
    expect(within(picture).getAllByText(/^\$[\d,]+$/).map((price) => price.textContent)).toEqual(['$21', '$70'])

    fireEvent.click(box)
    expect(within(picture).getByText(/^In all:/)).toHaveTextContent('In all: 21,500 paid carats, $231')
    expect(within(picture).getAllByText('$231')).toHaveLength(2)
    await waitFor(() => expect(screen.getByRole('button', { name: 'Download' })).toBeEnabled())
  })

  it('shows notes only when asked to, and never a campaign that has only a note', async () => {
    notes = [{ anniversary_event: 1, note: 'Both SSRs' }, { anniversary_event: 3, note: 'Skip this one' }]
    const picture = within(await openPicture())
    const box = screen.getByRole('checkbox', { name: 'Show my notes' })
    expect(box).not.toBeChecked()
    expect(picture.queryByText('Both SSRs')).toBeNull()

    fireEvent.click(box)
    expect(picture.getByText('Both SSRs')).toBeInTheDocument()
    expect(picture.queryByText('Third Fest')).toBeNull()
    expect(picture.queryByText('Skip this one')).toBeNull()
    await waitFor(() => expect(screen.getByRole('button', { name: 'Download' })).toBeEnabled())
  })

  it('offers no notes box when nothing it draws has one', async () => {
    notes = [{ anniversary_event: 3, note: 'Skip this one' }]
    await openPicture()
    expect(screen.queryByRole('checkbox', { name: 'Show my notes' })).toBeNull()
  })

  it("says Not picked yet for a pick the selector's cutoff doesn't cover, as the page does", async () => {
    purchases = [buy(4, 1, { support: 8 })]
    const picture = within(await openPicture())

    expect(picture.queryByText('Too New')).toBeNull()
    expect(picture.getByText('Not picked yet')).toBeInTheDocument()
  })

  it('has no <footer> for the ad network to write into', async () => {
    expect((await openPicture()).querySelector('footer')).toBeNull()
  })
})

describe('the Share picture button on the Selectors page', () => {
  it('is hidden while nothing is planned', () => {
    purchases = []
    render(<MemoryRouter><Selectors /></MemoryRouter>)
    expect(screen.queryByRole('button', { name: 'Share picture' })).toBeNull()
  })

  it('names the file after the plan only when the purchases are its own', async () => {
    plans = [{ id: 1, name: 'Main plan!', income_profile_id: 3 }]
    const { unmount } = await openAndDownload()
    expect(downloadImage).toHaveBeenLastCalledWith(expect.any(Blob), expect.stringMatching(/^uma-selectors-main-plan-\d{4}-\d{2}-\d{2}-\d{4}\.png$/))
    unmount()

    plans = [{ id: 1, name: 'Main plan!', income_profile_id: null }]
    await openAndDownload()
    expect(downloadImage).toHaveBeenLastCalledWith(expect.any(Blob), expect.stringMatching(/^uma-selectors-\d{4}-/))
  })

  it("puts the player's name on it only when asked to", async () => {
    displayName = 'MooncakeMile'
    const picture = within(await openPicture())
    expect(picture.getByText('My Selectors and Packs')).toBeInTheDocument()

    fireEvent.click(screen.getByRole('checkbox', { name: 'Show my name (MooncakeMile)' }))
    expect(picture.getByText("MooncakeMile's Selectors and Packs")).toBeInTheDocument()
    await waitFor(() => expect(screen.getByRole('button', { name: 'Download' })).toBeEnabled())
  })

  async function openAndDownload() {
    const view = render(<MemoryRouter><Selectors /></MemoryRouter>)
    fireEvent.click(screen.getByRole('button', { name: 'Share picture' }))
    await waitFor(() => expect(screen.getByRole('button', { name: 'Download' })).toBeEnabled())
    fireEvent.click(screen.getByRole('button', { name: 'Download' }))
    return view
  }
})

describe("a campaign's note", () => {
  const page = () => render(<MemoryRouter><Selectors /></MemoryRouter>)
  /** What the last edit made of a list. */
  const edited = (previous: UserCampaignNote[] | null) => setNotes.mock.lastCall![0](previous)

  it('is written in the banner note\'s field and leaves every other note alone', () => {
    // Campaign 99 has ended, so the page draws no card for it.
    const loaded = [{ anniversary_event: 99, note: 'over' }, { anniversary_event: 1, note: 'Both SSRs' }]
    notes = loaded
    page()
    expect(screen.getByText('Both SSRs')).toBeInTheDocument()

    fireEvent.click(screen.getByRole('button', { name: 'Edit note' }))
    const field = screen.getByLabelText('Note for First Fest')
    expect(field).toHaveFocus()
    expect(field).toHaveAttribute('maxlength', '1000')
    fireEvent.change(field, { target: { value: ' Only the uma ' } })
    expect(setNotes).not.toHaveBeenCalled()
    fireEvent.blur(field)
    expect(edited(loaded)).toEqual([loaded[0], { anniversary_event: 1, note: 'Only the uma' }])

    // Emptied, the campaign has no row at all.
    fireEvent.change(field, { target: { value: '' } })
    fireEvent.blur(field)
    expect(edited(loaded)).toEqual([loaded[0]])
  })

  it('is marked on a folded card', () => {
    notes = [{ anniversary_event: 2, note: 'Free one' }]
    page()
    // Every card but the first starts folded in a window this narrow.
    const card = screen.getByRole('button', { name: 'Open Second Fest' }).closest('section')!
    expect(within(card).getByRole('img', { name: 'Has a note' })).toBeInTheDocument()
    expect(screen.getAllByRole('img', { name: 'Has a note' })).toHaveLength(1)
  })

  it("isn't offered when the API can't keep one", () => {
    notes = null
    page()
    expect(screen.getByText('First Fest')).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /note$/ })).toBeNull()
  })
})

describe('pictureColumns', () => {
  const planned = (id: number, types: AnniversaryEventProduct['product_type'][]) => ({
    campaign: { event: { id }, paidCarats: 1500, lines: types.map((product_type) => ({ product: { product_type }, quantity: 1 })) }, stepUps: [],
  }) as unknown as PictureCampaign
  const full = (count: number) => Array.from({ length: count }, (_, at) => planned(at, ['uma_selector', 'carat_pack']))
  // A one-selector campaign with a line of packs: its estimated height, gap included.
  const FULL = 246

  it('puts words beside the art for one selector only, never with a step-up to draw', () => {
    const [lone] = full(1)
    const stepUp = { stepUp: { card_type: 'uma' }, picks: [] } as unknown as PictureCampaign['stepUps'][number]
    expect(isCompact(lone)).toBe(true)
    expect(isCompact({ ...lone, stepUps: [stepUp] })).toBe(false)
    expect(isCompact(planned(1, ['uma_selector', 'support_selector']))).toBe(false)
    expect(isCompact(planned(1, ['carat_pack']))).toBe(false)
  })

  it('keeps one column until it would be too tall', () => {
    const fits = Math.floor(MAX_COLUMN_HEIGHT / FULL)
    expect(pictureColumns(full(fits))).toHaveLength(1)
    expect(pictureColumns(full(fits + 1))).toHaveLength(2)
  })

  it('counts a note, its own line breaks included', () => {
    const plan = full(Math.floor(MAX_COLUMN_HEIGHT / FULL))
    const noted = (note: string) => [{ ...plan[0], note }, ...plan.slice(1)]
    // Beside the art, a short note adds nothing: the art is taller.
    expect(pictureColumns(noted('short'))).toHaveLength(1)
    expect(pictureColumns(noted('word '.repeat(200)))).toHaveLength(2)
    expect(pictureColumns(noted('a\n'.repeat(20)))).toHaveLength(2)
  })

  it('never leaves the second column empty', () => {
    expect(pictureColumns([{ ...full(1)[0], note: 'a\n'.repeat(400) }])).toHaveLength(1)
  })

  it('splits by height, not by count, and keeps the order', () => {
    // Eight tall campaigns, then ten short ones: the cut falls among the tall.
    const plan = [...full(8), ...Array.from({ length: 10 }, (_, at) => planned(100 + at, ['carat_pack']))]
    const [left, right] = pictureColumns(plan)
    expect(left).toHaveLength(7)
    expect([...left, ...right]).toEqual(plan)
  })
})
