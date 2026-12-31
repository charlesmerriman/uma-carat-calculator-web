/**
 * The paid banners' own pictures, on the Timeline and the Selectors page
 * (components/PaidPictureShelf.tsx). Which row each goes in is paidShelf.test.ts.
 */
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react'
import { useState } from 'react'
import type { ReactNode } from 'react'
import { MemoryRouter } from 'react-router-dom'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { PaidPictureShelf } from '../components/PaidPictureShelf'
import { BannerWindowCard } from '../components/timeline/BannerWindowCard'
import { groupTimelineEvents } from '../components/timeline/timelineShared'
import { DEFAULT_CONSTANTS } from '../constants/gameConstants'
import { CalculatorContext } from '../services/CalculatorContext'
import type { BannerStepUp, BannerTimelineForViewing, UserPlannedBanner } from '../types'
import type { CalculatorContextType } from '../types/calculator'

vi.mock('sonner', () => ({ toast: { success: vi.fn() } }))
afterEach(cleanup)

const FUTURE = '2099-01-01T22:00:00Z'

const pictures = (...labels: string[]) =>
  labels.map((label, i) => ({ id: label.length * 100 + i, game_id: 50200 + i, label, image: `/${label}.webp`, card_game_ids: [] as number[] }))

const paid = (fields: Partial<BannerStepUp>): BannerStepUp =>
  ({
    id: 1, kind: 'scout', name: 'Uma Scouts', card_type: 'uma', banner_count: 2, order: 2,
    banner_timeline: { id: 7, start_date: FUTURE, end_date: '2099-02-01T21:59:59Z' },
    anniversary_event: 14, max_steps: 2, jp_cutoff_date: null, image: null, admin_comments: '', ...fields,
  }) as unknown as BannerStepUp

const MILE = { id: 1, game_id: 50201, label: 'Mile', image: '/mile.webp', card_game_ids: [100101, 999999] }
const LONG = { id: 2, game_id: 50205, label: 'Long', image: null, card_game_ids: [100101] }
const SCOUTS = paid({ game_banners: [MILE, LONG] })
const STEP_UP = paid({
  id: 2, kind: 'step_up', name: 'Step-Up', card_type: 'support', order: 1, banner_count: 3,
  game_banners: [{ id: 3, game_id: 50218, label: 'Step-Up', image: '/su.webp', card_game_ids: [] }],
})

/** A calculator with a working staging area, and what is in it on the page. */
function Calculator({ children, planned = [], banners = [] }: {
  children: ReactNode
  planned?: UserPlannedBanner[]
  banners?: BannerStepUp[]
}) {
  const [stagedBanners, setStagedBanners] = useState<UserPlannedBanner[]>([])
  const value = {
    userPlannedBannerData: planned, stagedBanners, setStagedBanners,
    calculationConstants: DEFAULT_CONSTANTS,
    umaBannerData: [{ umas: [{ id: 5, game_id: 100101, name: 'Special Week', image: '/sw.png', portrait: null }] }],
    supportBannerData: [], stepUpBannerData: banners,
  } as unknown as CalculatorContextType
  return (
    <MemoryRouter>
      <CalculatorContext.Provider value={value}>
        {children}
        <output>{stagedBanners.map((row) => `${row.banner_step_up?.name}: ${row.number_of_pulls}`).join('|')}</output>
      </CalculatorContext.Provider>
    </MemoryRouter>
  )
}

const draw = (banners: BannerStepUp[], planned?: UserPlannedBanner[]) =>
  render(<Calculator planned={planned}><PaidPictureShelf banners={banners} /></Calculator>)
const press = (name: RegExp | string) => fireEvent.click(screen.getByRole('button', { name }))
const staged = () => screen.getByRole('status').textContent

describe('PaidPictureShelf', () => {
  it('draws nothing when no pictures are entered, or an older API sends none', () => {
    draw([paid({ game_banners: [] }), paid({ id: 2 })])
    expect(screen.queryByRole('region')).not.toBeInTheDocument()
  })

  it('opens one scout at a time: its price, and every card the site knows', () => {
    draw([SCOUTS])
    const mile = screen.getByRole('button', { name: /mile/i })
    expect(mile).toHaveAttribute('aria-expanded', 'false')
    fireEvent.click(mile)
    expect(mile).toHaveAttribute('aria-expanded', 'true')
    const panel = screen.getByRole('group', { name: '★3 Mile' })
    expect(mile).toHaveAttribute('aria-controls', panel.id)
    expect(within(panel).getByText('2 umas, 1,500 paid carats')).toBeInTheDocument()
    // 999999 is no uma of ours: skipped, and nothing breaks.
    expect(within(panel).getAllByRole('listitem')).toHaveLength(1)
    expect(within(panel).getByAltText('Special Week')).toBeInTheDocument()
    const long = screen.getByRole('button', { name: /^★3\s*long/i })
    fireEvent.click(long)
    expect(screen.queryByRole('group', { name: '★3 Mile' })).not.toBeInTheDocument()
    fireEvent.click(long)
    expect(screen.queryByRole('group')).not.toBeInTheDocument()
  })

  it('stages one row for a batch, one scout more for each press, up to what is sold', () => {
    draw([SCOUTS])
    press(/^★3\s*mile/i)
    press('Stage Mile')
    expect(staged()).toBe('Uma Scouts: 1')
    expect(screen.getByText('1 of 2 staged')).toBeInTheDocument()
    press(/^★3\s*long/i)
    press('Stage Long')
    expect(staged()).toBe('Uma Scouts: 2')
    expect(screen.getByRole('button', { name: 'Already staged' })).toBeDisabled()
  })

  it('stages a step-up once, with no steps yet, and links to its ten picks', () => {
    draw([STEP_UP])
    press(/step-up/i)
    expect(screen.getByText('5 steps, 5,000 paid carats, sold 3 times')).toBeInTheDocument()
    expect(screen.getByRole('link')).toHaveAttribute('href', '/app/selectors?campaign=14')
    press('Stage Step-Up')
    expect(staged()).toBe('Step-Up: 0')
    expect(screen.getByRole('button', { name: 'Already staged' })).toBeDisabled()
  })

  it('says what a Stamp Banner gives', () => {
    draw([paid({ kind: 'stamp', card_type: 'support', anniversary_event: null, game_banners: pictures('Stamp Banner') })])
    press(/stamp banner/i)
    expect(screen.getByText('3 guaranteed SSR, 150 paid carats a pull')).toBeInTheDocument()
    expect(screen.queryByRole('link')).not.toBeInTheDocument()
  })

  it('says when a banner ends only if that is not when its window does', () => {
    const until = (own_end: boolean | undefined, dates: Partial<BannerStepUp['banner_timeline']>) => {
      cleanup()
      const banner = paid({ kind: 'stamp', own_end, game_banners: pictures('Stamp Banner') })
      draw([{ ...banner, banner_timeline: { ...banner.banner_timeline, end_date: '2099-03-05T12:00:00Z', ...dates } }])
      press(/stamp banner/i)
      return screen.queryByText(/^Until/)
    }
    expect(until(undefined, {})).toBeNull()
    expect(until(false, {})).toBeNull()
    expect(until(true, { is_predicted: true, global_start_date: null })).toHaveTextContent(/^Until 2099\/3\/5$/)
    // The window's dates are confirmed and its own end isn't yet.
    expect(until(true, { is_predicted: true, global_start_date: FUTURE })).toHaveTextContent(/^Until 2099\/3\/5\s*Estimated$/)
    expect(until(true, { is_predicted: false, global_start_date: FUTURE })).toHaveTextContent(/^Until 2099\/3\/5$/)
  })

  it('offers no Stage for a row already in the calculator', () => {
    draw([SCOUTS], [{ id: 9, number_of_pulls: 1, reserved_copies: 0, banner_step_up: SCOUTS } as UserPlannedBanner])
    press(/mile/i)
    expect(screen.getByRole('button', { name: 'Already in calculator' })).toBeDisabled()
  })

  it('folds past the first row', () => {
    draw([paid({ game_banners: pictures('Sprint', 'Mile', 'Medium 1', 'Medium 2', 'Long', 'Dirt') })])
    expect(screen.getByRole('heading', { name: '6 Paid Banners' })).toBeInTheDocument()
    expect(screen.queryByText('Dirt')).not.toBeInTheDocument()
    press('2 more')
    expect(screen.getByText('Dirt')).toBeInTheDocument()
    press('Show fewer')
    expect(screen.queryByText('Dirt')).not.toBeInTheDocument()
  })
})

describe("the Timeline's card", () => {
  const summary = ({ id, name, kind, card_type, banner_count }: BannerStepUp) => ({ id, name, kind, card_type, banner_count })
  const card = (banners: BannerStepUp[]) => {
    const timeline = {
      id: 7, name: 'Window', event_type: 'banner_timeline', banner_category: 'standard', image: null,
      start_date: FUTURE, end_date: '2099-02-01T21:59:59Z', is_predicted: false, jp_start_date: null, jp_end_date: null,
      banner_umas: [], banner_supports: [], banner_step_ups: banners.map(summary),
      anniversary_event: { id: 14, name: '5th Anniversary', event_type: 'anniversary', accent_label: '', image: null, part_number: 2 },
    } as unknown as BannerTimelineForViewing
    const [row] = groupTimelineEvents([timeline])
    if (row.kind !== 'banner_window') throw new Error('not a window')
    return render(
      <Calculator banners={banners}>
        <BannerWindowCard group={row.group} today={new Date('2098-01-01')} plannedBannerKeys={new Set()} stagedBanners={[]} onAddBanner={() => {}} />
      </Calculator>
    )
  }

  it('takes the count off the campaign strip once the pictures say it', () => {
    card([SCOUTS, STEP_UP])
    expect(screen.getByRole('region', { name: '3 Paid Banners' })).toBeInTheDocument()
    expect(screen.queryByText(/Paid Scouts/)).not.toBeInTheDocument()
  })

  it('keeps the count for the ones with no pictures', () => {
    card([paid({ game_banners: [] }), STEP_UP])
    expect(screen.getByRole('region', { name: '1 Paid Banner' })).toBeInTheDocument()
    expect(screen.getByText('2 ★3 Paid Scouts')).toBeInTheDocument()
  })
})
