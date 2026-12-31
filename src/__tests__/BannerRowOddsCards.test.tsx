import { render, screen, fireEvent, waitFor, within } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { afterEach, beforeEach, describe, it, expect, vi } from 'vitest'
import { DEFAULT_CONSTANTS } from '../constants/gameConstants'
import { BannerRow } from '../components/carat-calculator/BannerRow'
import { setSimple } from '../components/carat-calculator/sim-show/simulatorView'
import type { BannerUma, Uma, UserPlannedBanner, UserStats } from '../types'
import { EMPTY_BANNER_RESOURCES } from '../hooks/bannerResources'
import { twoCardDistribution } from '../utils/probabilityCalculations'
import { ownedCopiesOf } from '../test/ownedCopies'
import { TestQueryProvider } from '../test/TestQueryProvider'
import type { GachaPool, PoolCard } from '../types/gachaPool'

// The banner picker is irrelevant here; see BannerRow.test.tsx.
vi.mock('react-select', () => ({ default: () => null }))

// ── Fixtures ──────────────────────────────────────────────────────────────────

const timeline = {
  id: 1,
  name: 'Test Timeline',
  start_date: '2099-01-01T22:00:00Z',
  end_date: '2099-02-01T21:59:59Z',
  is_predicted: false,
  banner_category: 'standard' as const,
  schedule_offset_days: 0,
  applied_offset_days: 0,
  jp_start_date: null,
  jp_end_date: null,
  global_start_date: '2099-01-01T22:00:00Z',
  global_end_date: '2099-02-01T21:59:59Z',
  image: '',
}

const uma = (id: number, name: string): Uma =>
  ({ id, name, image: '', rarity: 3 }) as Uma

const banner = (umas: Uma[]): BannerUma => ({
  id: 10,
  banner_timeline: timeline,
  name: umas.map((u) => u.name).join(' + '),
  admin_comments: '',
  umas,
  free_pulls: 0,
  is_recommended: false,
})

const pair = banner([uma(1, 'Kitasan Black'), uma(2, 'Satono Diamond')])

const userStats = {
  current_carat: 0, current_paid_carat: 0, uma_ticket: 0, support_ticket: 0,
  uma_selector_ticket: 0, support_selector_ticket: 0,
  include_purchases_in_projection: false, webstore_bonus: false, daily_carat: false,
  training_pass: false, misc_earnings: true, monthly_shop_tickets: false,
  spend_tickets_on_banners: true, discounted_paid_pulls: false, full_price_paid_pulls: true,
  club_rank: null, team_trials_rank: null, champions_meeting_rank: null,
  league_of_heroes_rank: null, ssr_crystals: 0, sr_crystals: 0, ssr_shards: 0, sr_shards: 0,
} as UserStats

function renderRow(
  bannerUma: BannerUma,
  extra: Partial<Pick<UserPlannedBanner, 'primary_card' | 'second_card' | 'primary_target' | 'number_of_pulls' | 'pulls_already_made'>> = {},
  owned: Record<string, number> = {},
  tenPulls = 0,
) {
  const setOwned = vi.fn()
  const planned: UserPlannedBanner = {
    tempId: 1,
    number_of_pulls: 600,
    reserved_copies: 0,
    banner_uma: bannerUma,
    initialBannerType: 'Uma',
    ...extra,
  }
  const setUserPlannedBannerData = vi.fn()
  const { unmount } = render(
    <BannerRow
      plannedBanner={planned}
      userPlannedBannerData={[planned]}
      clubRankData={[]}
      teamTrialsRankData={[]}
      championsMeetingRankData={[]}
      userStatsData={userStats}
      umaBannerData={[bannerUma]}
      supportBannerData={[]}
      userStepUpSelectionData={[]}
      stepUpBannerData={[]}
      constants={DEFAULT_CONSTANTS}
      setUserPlannedBannerData={setUserPlannedBannerData}
      onDelete={vi.fn()}
      pullSources={{ tickets: true, paid: true }}
      ownedCopies={ownedCopiesOf(owned, setOwned)}
      resources={{ ...EMPTY_BANNER_RESOURCES, maxPossiblePulls: 600, tenPulls }}
      initialBannerType="Uma"
    />,
    { wrapper: ({ children }) => <MemoryRouter><TestQueryProvider>{children}</TestQueryProvider></MemoryRouter> },
  )
  /** The row list the last change handed to the provider. */
  const lastSaved = () =>
    setUserPlannedBannerData.mock.calls.at(-1)?.[0] as UserPlannedBanner[]
  return { lastSaved, setOwned, unmount }
}

// ── Tests ─────────────────────────────────────────────────────────────────────

describe('BannerRow odds cards', () => {
  it('gives the name its own line on the phone card, only beside two pictures', () => {
    // The card's header: the strip, the select and the two buttons share this box.
    const header = () => screen.getAllByRole('button', { name: 'Delete banner' })[0].parentElement!
    const { unmount } = renderRow(pair)
    expect(header()).toHaveClass('@max-xl:flex-wrap')
    unmount()
    renderRow(banner([uma(1, 'Kitasan Black')]))
    expect(header()).not.toHaveClass('@max-xl:flex-wrap')
  })

  it('offers a one-card banner its owned copies and nothing to pick', () => {
    const { setOwned } = renderRow(banner([uma(1, 'Kitasan Black')]))
    fireEvent.click(screen.getAllByRole('button', { name: 'Odds for Kitasan Black' })[0])

    expect(screen.queryByRole('combobox', { name: 'Odds for' })).toBeNull()
    expect(screen.queryByRole('checkbox', { name: 'Also show' })).toBeNull()
    fireEvent.click(screen.getAllByRole('button', { name: 'One more copy of Kitasan Black' })[0])
    expect(setOwned).toHaveBeenCalledWith('Uma', 1, 1)
  })

  it('starts the odds from the copies already owned, and says what they count', () => {
    // 600 pulls are three exchanges; two owned makes five, a sure 5x.
    renderRow(banner([uma(1, 'Kitasan Black')]), {}, { 'Uma:1': 2 })
    expect(screen.getAllByText('100.0%').length).toBeGreaterThan(0)
    expect(screen.getAllByTitle('Includes 3 exchanges, 0 duplicates and 2 copies you own.').length)
      .toBeGreaterThan(0)
  })

  it("counts a ten-pull's last pull for a ★2, and not for the ★3 beside it", () => {
    const mixed = banner([uma(1, 'Kitasan Black'), { ...uma(2, 'Matikanetannhauser'), rarity: 2 }])
    const twoStar = renderRow(mixed, { number_of_pulls: 100, primary_card: 2 }, {}, 10)
    // Worked out apart from the site: lastPull.test.ts, "SR, 100 pulls with 10".
    expect(screen.getAllByText('22.2%').length).toBeGreaterThan(0)
    twoStar.unmount()
    renderRow(mixed, { number_of_pulls: 100, primary_card: 1 }, {}, 10)
    expect(screen.getAllByText('47.1%').length).toBeGreaterThan(0)
  })

  it('gives each card of a two-card row its own copies', () => {
    const { setOwned } = renderRow(pair, { second_card: 2, primary_target: 5 }, { 'Uma:1': 1, 'Uma:2': 2 })
    const joint = twoCardDistribution({
      pulls: 600, rateA: 0.0075, rateB: 0.0075, reservedCopies: 0, targetA: 5, ownedA: 1, ownedB: 2,
    })
    expect(screen.getAllByText(`${joint[5].toFixed(1)}%`).length).toBeGreaterThan(0)
    expect(screen.getAllByTitle(/copies you own \(Kitasan Black: 1, Satono Diamond: 2\)/).length)
      .toBeGreaterThan(0)

    fireEvent.click(screen.getAllByRole('button', { name: /Kitasan Black 5x \+ Satono Diamond/ })[0])
    // The strip's own words for the count.
    expect(screen.getAllByRole('group', { name: 'Copies of Satono Diamond you own' })[0])
      .toHaveTextContent('Own 2x')
    fireEvent.click(screen.getAllByRole('button', { name: 'One fewer copy of Satono Diamond' })[0])
    expect(setOwned).toHaveBeenCalledWith('Uma', 2, 1)
  })

  it('greys the second card out, stepper and all, until it is on', () => {
    renderRow(pair)
    fireEvent.click(screen.getAllByRole('button', { name: 'Odds for Kitasan Black' })[0])
    expect(screen.getAllByRole('button', { name: 'One more copy of Satono Diamond' })[0]).toBeDisabled()
    expect(screen.getAllByRole('button', { name: 'One more copy of Kitasan Black' })[0]).toBeEnabled()
  })

  it('names the card the odds are for on a two-card banner', () => {
    renderRow(pair)
    // Both layouts are in the DOM under jsdom; each carries the caption.
    expect(screen.getAllByRole('button', { name: 'Odds for Kitasan Black' }).length)
      .toBeGreaterThan(0)
  })

  it('turns two-card odds on from the panel', () => {
    const { lastSaved } = renderRow(pair)
    fireEvent.click(screen.getAllByRole('button', { name: 'Odds for Kitasan Black' })[0])

    fireEvent.click(screen.getAllByRole('checkbox', { name: 'Also show' })[0])

    expect(lastSaved()[0].second_card).toBe(2)
  })

  it('swaps the two when the second card is picked as the first', () => {
    const { lastSaved } = renderRow(pair, { second_card: 2 })
    fireEvent.click(screen.getAllByRole('button', { name: /Kitasan Black 1x \+ Satono Diamond/ })[0])

    fireEvent.change(screen.getAllByRole('combobox', { name: 'Odds for' })[0], {
      target: { value: '2' },
    })

    expect(lastSaved()[0]).toMatchObject({ primary_card: 2, second_card: 1 })
  })

  it('shows the joint odds once a second card is on', () => {
    renderRow(pair, { second_card: 2 })

    expect(
      screen.getAllByRole('button', { name: 'Kitasan Black 1x + Satono Diamond' }).length,
    ).toBeGreaterThan(0)
    // The top cell reads "1x & 5x" on an uma banner, and its number is the
    // one-copy target's, from the same function the row calls.
    const joint = twoCardDistribution({
      pulls: 600, rateA: 0.0075, rateB: 0.0075, reservedCopies: 0, targetA: 1,
    })
    expect(screen.getAllByText(`${joint[5].toFixed(1)}%`).length).toBeGreaterThan(0)
  })

  it('keeps the target toggle greyed out until a second card is on', () => {
    renderRow(pair)
    fireEvent.click(screen.getAllByRole('button', { name: 'Odds for Kitasan Black' })[0])
    // Rendered, so ticking the box moves nothing, but not usable yet.
    expect(screen.getAllByRole('radio', { name: '5x' })[0]).toHaveProperty('disabled', true)
  })

  it('saves the first card target from the toggle', () => {
    const { lastSaved } = renderRow(pair, { second_card: 2 })
    fireEvent.click(screen.getAllByRole('button', { name: /Kitasan Black 1x \+ Satono Diamond/ })[0])

    // An uma banner offers one copy or all five, and starts on one copy.
    expect(screen.getAllByRole('radio', { name: '1x' })[0].getAttribute('aria-checked')).toBe('true')
    fireEvent.click(screen.getAllByRole('radio', { name: '5x' })[0])

    expect(lastSaved()[0].primary_target).toBe(5)
  })

  it('reads a saved target into the caption and the cells', () => {
    renderRow(pair, { second_card: 2, primary_target: 5 })

    expect(
      screen.getAllByRole('button', { name: 'Kitasan Black 5x + Satono Diamond' }).length,
    ).toBeGreaterThan(0)
    const joint = twoCardDistribution({
      pulls: 600, rateA: 0.0075, rateB: 0.0075, reservedCopies: 0, targetA: 5,
    })
    expect(screen.getAllByText(`${joint[5].toFixed(1)}%`).length).toBeGreaterThan(0)
  })

  it('falls back to the default card when the saved one has left the banner', () => {
    renderRow(pair, { primary_card: 99, second_card: 98 })
    expect(screen.getAllByRole('button', { name: 'Odds for Kitasan Black' }).length)
      .toBeGreaterThan(0)
  })

  // Desktop (the last copy of each control; the phone card renders first): the
  // row options and the odds picker are one drawer, and either button opens or
  // closes the whole of it.
  it('opens one drawer with the options and the odds from either desktop button', () => {
    renderRow(pair)
    const caption = () => screen.getAllByRole('button', { name: 'Odds for Kitasan Black' }).at(-1)!
    const noteButton = () => screen.getAllByRole('button', { name: 'Row options and note' }).at(-1)!
    expect(screen.queryByText('Count this banner')).toBeNull()

    fireEvent.click(caption())
    expect(screen.getAllByText('Count this banner').length).toBeGreaterThan(0)
    expect(screen.getAllByRole('checkbox', { name: 'Also show' }).length).toBeGreaterThan(0)
    expect(noteButton().getAttribute('aria-expanded')).toBe('true')

    fireEvent.click(noteButton())
    expect(screen.queryByText('Count this banner')).toBeNull()
    expect(screen.queryByRole('checkbox', { name: 'Also show' })).toBeNull()

    fireEvent.click(noteButton())
    expect(screen.getAllByText('Count this banner').length).toBeGreaterThan(0)
    expect(screen.getAllByRole('checkbox', { name: 'Also show' }).length).toBeGreaterThan(0)
  })

  // The desktop drawer is three titled columns (This banner, Odds, Note).
  it('lays the desktop drawer out as This banner, Odds and Note', () => {
    renderRow(pair)
    fireEvent.click(screen.getAllByRole('button', { name: 'Odds for Kitasan Black' }).at(-1)!)
    const headings = screen.getAllByRole('heading', { level: 4 }).map((h) => h.textContent)
    expect(headings).toEqual(['This Banner', 'Odds', 'Note'])
    // The column's select keeps "Odds for" as its name under the "Card" label.
    expect(screen.getAllByRole('combobox', { name: 'Odds for' }).length).toBeGreaterThan(0)
  })

  it('keeps the Odds column on a one-card banner, for the owned copies', () => {
    renderRow(banner([uma(1, 'Kitasan Black')]))
    fireEvent.click(screen.getAllByRole('button', { name: 'Row options and note' }).at(-1)!)
    const headings = screen.getAllByRole('heading', { level: 4 }).map((h) => h.textContent)
    expect(headings).toEqual(['This Banner', 'Odds', 'Note'])
  })
})

describe('Half by pull N', () => {
  const kitasan = banner([uma(1, 'Kitasan Black')])
  const openOdds = (name: RegExp | string) =>
    fireEvent.click(screen.getAllByRole('button', { name }).at(-1)!)

  it('is the first card\'s, whatever # Pulls says', () => {
    renderRow(kitasan, { number_of_pulls: 0 })
    openOdds('Odds for Kitasan Black')
    expect(screen.getByText('Half by pull 93')).toBeInTheDocument()
  })

  it('follows the card the odds are for on a banner with two', () => {
    renderRow({ ...pair, rate_overrides: { 2: 0.005 } }, { primary_card: 2 })
    openOdds('Odds for Satono Diamond')
    expect(screen.getByText('Half by pull 139')).toBeInTheDocument()
  })

  it.each<[string, () => void]>([
    ['a copy owned', () => void renderRow(kitasan, {}, { 'Uma:1': 1 })],
    ['pulls already made', () => void renderRow(kitasan, { pulls_already_made: 40 })],
    ['a second card on', () => void renderRow(pair, { second_card: 2 })],
    ['a ★2 as the card', () => void renderRow(banner([{ ...uma(1, 'Kitasan Black'), rarity: 2 }]))],
  ])('is left off with %s', (_, render) => {
    render()
    openOdds(/Kitasan Black/)
    expect(screen.getAllByRole('button', { name: 'Simulate' }).length).toBeGreaterThan(0)
    expect(screen.queryByText(/^Half by pull/)).toBeNull()
  })
})

describe('the pull simulator', () => {
  /** What GET /gacha-pools answers: a pool, null for a banner without one, or a status for an API without the route. */
  const answer = (pool: GachaPool | null | number) =>
    vi.stubGlobal('fetch', vi.fn(async () => (typeof pool === 'number' ? new Response('', { status: pool }) : Response.json({ pool }))))
  // What a run gives, read off at once. The show over the same run is simulatorShow.test.tsx's.
  beforeEach(() => {
    answer(null)
    setSimple(true)
  })
  afterEach(() => {
    setSimple(false)
    vi.restoreAllMocks()
    vi.unstubAllGlobals()
  })
  const kitasan = banner([uma(1, 'Kitasan Black')])
  const open = async (caption: RegExp | string) => {
    fireEvent.click(screen.getAllByRole('button', { name: caption }).at(-1)!)
    fireEvent.click(screen.getAllByRole('button', { name: 'Simulate' }).at(-1)!)
    const dialog = within(await screen.findByRole('dialog', { name: /^Simulated: / }))
    await waitFor(() => expect(dialog.getByRole('button', { name: 'Pull all' })).toBeEnabled())
    return dialog
  }
  /** Every pull gives this number: 0 is the first card, 0.02 an SSR off the rate-up, 0.9 nothing. */
  const roll = (value: number) => vi.spyOn(Math, 'random').mockReturnValue(value)

  // The phone card is drawn first, and its odds start hidden.
  it("is in the phone card's options, odds hidden or shown, and once in the drawer", async () => {
    renderRow(kitasan)
    const optionsButton = screen.getAllByRole('button', { name: 'Row options and note' })[0]
    fireEvent.click(optionsButton)
    const phone = within(optionsButton.closest<HTMLElement>('.card-panel')!)
    expect(phone.getByRole('button', { name: 'Show odds' })).toBeInTheDocument()
    expect(phone.getAllByRole('button', { name: 'Simulate' })).toHaveLength(1)
    expect(screen.getAllByRole('button', { name: 'Simulate' })).toHaveLength(2)

    // Its odds, options open or not, say only when half the players have her.
    fireEvent.click(phone.getByRole('button', { name: 'Show odds' }))
    fireEvent.click(phone.getByRole('button', { name: 'Odds for Kitasan Black' }))
    expect(phone.getByText('Half by pull 93')).toBeInTheDocument()
    expect(phone.getAllByRole('button', { name: 'Simulate' })).toHaveLength(1)
    fireEvent.click(phone.getByRole('button', { name: 'Hide odds' }))

    fireEvent.click(phone.getByRole('button', { name: 'Simulate' }))
    expect(await screen.findByRole('dialog', { name: /^Simulated: / })).toBeInTheDocument()
  })

  it('is not offered on a row with no pulls', () => {
    renderRow(kitasan, { number_of_pulls: 0 })
    fireEvent.click(screen.getAllByRole('button', { name: 'Odds for Kitasan Black' })[0])
    expect(screen.queryByRole('button', { name: 'Simulate' })).toBeNull()
  })

  it('pulls what the row plans, rings the box, and changes nothing in the plan', async () => {
    const { lastSaved } = renderRow(kitasan, { number_of_pulls: 17 })
    const dialog = await open('Odds for Kitasan Black')
    expect(dialog.getByText('0 of 17')).toBeInTheDocument()

    roll(0.9)
    fireEvent.click(dialog.getByRole('button', { name: 'Pull 10' }))
    expect(dialog.getByText('10 of 17')).toBeInTheDocument()
    expect(dialog.queryByText('Simulated result')).toBeNull()

    roll(0)
    fireEvent.click(dialog.getByRole('button', { name: 'Pull 7' }))
    expect(dialog.getByText('Pulls 11, 12, 13, 14, 15, 16, 17')).toBeInTheDocument()
    expect(dialog.getByText('Simulated result').parentElement).toHaveTextContent('5x')
    expect(dialog.getByRole('button', { name: 'Pull all' })).toBeDisabled()

    fireEvent.click(dialog.getByRole('button', { name: 'Start over' }))
    expect(dialog.getByText('0 of 17')).toBeInTheDocument()
    expect(dialog.queryByText('Simulated result')).toBeNull()
    expect(lastSaved()).toBeUndefined()
  })

  it("shows the row's own odds and hands over its exchanges at the end", async () => {
    renderRow(kitasan, { number_of_pulls: 400 }, { 'Uma:1': 1 })
    const strip = screen.getAllByTitle(/^Includes 2 exchanges/)[0].textContent
    const dialog = await open('Odds for Kitasan Black')
    expect(strip).toContain(dialog.getByText('3x', { selector: '.mlb-label' }).parentElement!.textContent)

    roll(0.02)
    fireEvent.click(dialog.getByRole('button', { name: 'Pull all' }))
    expect(dialog.getByText('1 owned · 2 from exchange')).toBeInTheDocument()
    expect(dialog.getByText('Simulated result').parentElement).toHaveTextContent('3x')
  })

  it('rings no box when the first of two cards falls short', async () => {
    renderRow(pair, { second_card: 2, primary_target: 5, number_of_pulls: 30 })
    const dialog = await open(/Kitasan Black 5x \+ Satono Diamond/)
    roll(0.9)
    fireEvent.click(dialog.getByRole('button', { name: 'Pull all' }))
    expect(dialog.getByText('30 of 30')).toBeInTheDocument()
    expect(dialog.queryByText('Simulated result')).toBeNull()
  })

  it.each([['no pool', null], ['an API without the route', 404]])('%s: the other ★3 has no name, and nothing is said of the rest', async (_, status) => {
    answer(status)
    renderRow(kitasan, { number_of_pulls: 2 })
    const dialog = await open('Odds for Kitasan Black')
    roll(0.02)
    fireEvent.click(dialog.getByRole('button', { name: 'Pull all' }))
    expect(dialog.getByText('Other ★3').parentElement).toHaveTextContent('Pulls 1, 2')
    expect(dialog.queryByText('★1')).toBeNull()
  })

  describe("with the banner's full pool", () => {
    const poolCard = (id: number | null, name: string, rarity: number, extra: Partial<PoolCard> = {}): PoolCard =>
      ({ id, game_id: 100_000 + (id ?? 999), name, rarity, rate: null, image: id ? `${id}.png` : null, ...extra })
    const pool: GachaPool = {
      gacha: 30250,
      odds: { 1: 0.775, 2: 0.18, 3: 0.045 },
      cards: [
        poolCard(1, 'Kitasan Black', 3, { rate: 0.0075 }),
        poolCard(3, 'Tokai Teio', 3),
        poolCard(4, 'Gold Ship', 2),
        poolCard(null, 'Haru Urara', 1),
      ],
    }

    it('asks for this banner once, when the window opens', async () => {
      answer(pool)
      renderRow(kitasan, { number_of_pulls: 10 })
      expect(fetch).not.toHaveBeenCalled()
      await open('Odds for Kitasan Black')
      expect(vi.mocked(fetch).mock.calls.map(([url]) => String(url))).toEqual([expect.stringMatching(/\/gacha-pools\/uma\/10$/)])
    })

    it('names every result, with its art, and counts the ★2s and ★1s', async () => {
      answer(pool)
      renderRow(kitasan, { number_of_pulls: 40 })
      const dialog = await open('Odds for Kitasan Black')
      const pullTen = (value: number) => {
        roll(value)
        fireEvent.click(dialog.getByRole('button', { name: 'Pull 10' }))
      }
      pullTen(0.02)
      expect(dialog.getAllByRole('img', { name: 'Tokai Teio' })).toHaveLength(11) // ten boxes and her line
      expect(dialog.getByText('Pulls 1, 2, 3, 4, 5, 6, 7, 8, 9, 10')).toBeInTheDocument()
      // The game's glow marks a ★3 in the boxes, and nothing below one.
      const glows = () => document.querySelectorAll('dialog img[src*="ssr-glow-uma"]')
      expect(glows()).toHaveLength(10)
      pullTen(0.1)
      expect(glows()).toHaveLength(0)
      expect(dialog.getByRole('heading', { name: '★2 10' })).toBeInTheDocument()
      // No art and no row of ours: a box with her rarity, and her name.
      pullTen(0.5)
      expect(dialog.queryByRole('img', { name: 'Haru Urara' })).toBeNull()
      expect(dialog.getAllByText('Haru Urara')).toHaveLength(11)
      expect(dialog.getByRole('heading', { name: '★1 10' })).toBeInTheDocument()
      pullTen(0)
      expect(dialog.getByText('Pulls 31, 32, 33, 34, 35, 36, 37, 38, 39, 40')).toBeInTheDocument()
      expect(dialog.getByText('Simulated result').parentElement).toHaveTextContent('5x')
      expect(dialog.queryByText(/^Other/)).toBeNull()
    })
  })
})
