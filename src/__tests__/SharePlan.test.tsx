/**
 * The pull plan as a picture: what the picture prints, and the button that
 * makes it. The drawing itself (html-to-image) needs a real browser, so the
 * button's tests stub it; it was checked by hand in headless Chrome.
 */
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { PlanPicture } from '../components/carat-calculator/share/PlanPicture'
import { SharePlanButton } from '../components/carat-calculator/share/SharePlanButton'
import { EMPTY_BANNER_RESOURCES } from '../hooks/bannerResources'
import type { BannerResources } from '../hooks/bannerResources'
import type { PlannerRow } from '../utils/plannerSections'
import type { BannerUma, UserPlannedBanner } from '../types'
import { downloadImage, renderNodeToPng, shareSupport } from '../utils/shareImage'

vi.mock('../utils/shareImage', () => ({
  renderNodeToPng: vi.fn(() => Promise.resolve({ blob: new Blob(['png'], { type: 'image/png' }), missingArt: 0 })),
  shareSupport: vi.fn(() => ({ copy: false, share: false, preferShare: false })),
  newDrawCache: () => ({ fonts: new Map(), images: new Map() }),
  copyImage: vi.fn(),
  shareImageFile: vi.fn(),
  downloadImage: vi.fn(),
}))
let displayName = ''
let avatarUrl: string | null = null
vi.mock('../services/AuthContext', async () => ({
  ...(await vi.importActual<typeof import('../services/AuthContext')>('../services/AuthContext')),
  useAccount: () => ({
    account: displayName ? { display_name: displayName, avatar_url: avatarUrl } : null,
    isLoggedIn: !!displayName,
  }),
}))

const NOW = new Date('2099-01-15T12:00:00Z')

const row = (id: number, name: string, pulls: number): UserPlannedBanner => ({
  id,
  number_of_pulls: pulls,
  reserved_copies: 0,
  banner_uma: {
    id, name, admin_comments: '', umas: [], free_pulls: 0, is_recommended: false,
    banner_timeline: {
      id, name, start_date: '2099-01-01T22:00:00Z', end_date: '2099-02-01T21:59:59Z', is_predicted: false,
      banner_category: 'standard', schedule_offset_days: 0, applied_offset_days: 0,
      jp_start_date: null, jp_end_date: null, global_start_date: null, global_end_date: null, image: '',
    },
  } as BannerUma,
}) as UserPlannedBanner

const ROWS: PlannerRow[] = [
  { kind: 'banner', banner: row(1, 'Kitasan Black', 100), index: 0 },
  { kind: 'banner', banner: row(2, 'Satono Diamond', 50), index: 1 },
]
const resources = (free: number, spent: number, paid = 0, paidSpent = 0): BannerResources => ({
  ...EMPTY_BANNER_RESOURCES,
  freeCarats: free,
  freeCaratsSpent: spent,
  paidCarats: paid,
  paidCaratsSpent: paidSpent,
  maxPossiblePulls: Math.floor(free / 150),
})
const RESOURCES = [resources(20_000, 15_000, 3_000, 1_500), resources(5_000, 7_500)]

function renderPicture(props: Partial<Parameters<typeof PlanPicture>[0]> = {}) {
  return render(
    <PlanPicture
      plannerRows={ROWS}
      pullSources={{ tickets: true, paid: true }}
      bannerResources={RESOURCES}
      umaBannerData={[]}
      supportBannerData={[]}
      userStepUpSelectionData={[]}
      ownerName={null}
      ownerPicture={null}
      hideSpend={false}
      now={NOW}
      {...props}
    />
  )
}

/** A headline figure: the tile holding `label`, read for its value. */
const tile = (label: string) => screen.getByText(label).parentElement?.textContent

describe('PlanPicture', () => {
  it('prints each row, the totals and the shortfall the forecast would', () => {
    renderPicture()

    expect(screen.getByRole('heading', { name: 'My Pull Plan' })).toBeInTheDocument()
    expect(screen.getByText('Kitasan Black')).toBeInTheDocument()
    expect(screen.getByText('Satono Diamond')).toBeInTheDocument()
    expect(screen.getByText(/^2 banners/)).toBeInTheDocument()
    expect(tile('Pulls planned')).toContain('150')
    expect(tile('Free carats spent')).toContain('22,500')
    expect(tile('Paid carats spent')).toContain('1,500')
    // 5,000 before the second banner, 7,500 spent on it.
    expect(tile('Carats short')).toContain('2,500')
  })

  it("marks a count the carats can't cover", () => {
    renderPicture()

    // 50 planned on the second banner against a ceiling of 33.
    expect(screen.getAllByText('Over budget')).toHaveLength(1)
  })

  it('prints two figures a row, carats and the most pulls', () => {
    const { container } = renderPicture()

    const labels = [...container.querySelectorAll('dt')].map((label) => label.textContent)
    expect(labels).toEqual(['Carats', 'Max Pulls', 'Carats', 'Max Pulls'])
    const values = [...container.querySelectorAll('dd')].map((value) => value.textContent)
    expect(values).toEqual(['20,000', '133', '5,000', '33'])
  })

  it("says which date a row's figures are for, only when it isn't the end", () => {
    const counted = { ...row(1, 'Kitasan Black', 100), count_to: 'start' } as UserPlannedBanner
    renderPicture({ plannerRows: [{ kind: 'banner', banner: counted, index: 0 }, ROWS[1]] })

    expect(screen.getAllByText(/^Counted to/)).toHaveLength(1)
    expect(screen.getByText(/^Counted to/).parentElement).toHaveTextContent('2099/1/1')
  })

  it('dates the picture, and says so when the date is the one the balances are from', () => {
    const { unmount } = renderPicture({ now: new Date(2026, 11, 22, 12) })
    expect(screen.getByText('2026/12/22')).toBeInTheDocument()
    unmount()

    renderPicture({ now: new Date(2026, 11, 7, 12), balancesDated: true })
    expect(screen.getByText('Balances as of 2026/12/7')).toBeInTheDocument()
  })

  it('counts a step-up row in steps', () => {
    const stepUp = {
      id: 3, number_of_pulls: 5, reserved_copies: 0,
      banner_step_up: { ...row(3, 'Step-Up', 0).banner_uma, card_type: 'uma', image: 'https://example.com/campaign.png' },
    } as unknown as UserPlannedBanner
    const { container } = renderPicture({
      plannerRows: [{ kind: 'banner', banner: stepUp, index: 0 }],
      bannerResources: [{ ...resources(20_000, 0), maxPossibleSteps: 12 }],
    })

    const labels = [...container.querySelectorAll('dt')].map((label) => label.textContent)
    expect(labels).toEqual(['Carats', 'Max Steps'])
    expect(screen.getByText('Full round')).toBeInTheDocument()
  })

  it('prints carats in plain ink, and in the red of the summary tile below zero', () => {
    renderPicture({ bannerResources: [resources(20_000, 15_000), resources(-5_000, 7_500)] })

    expect(screen.getByText('20,000')).not.toHaveClass('text-pull-over')
    expect(screen.getByText('20,000')).not.toHaveClass('text-brand')
    expect(screen.getByText('-5,000')).toHaveClass('text-pull-over')
    expect(screen.getByText('12,500')).toHaveClass('text-pull-over')
  })

  it('leaves the paid carats tile out under Hide paid carats', () => {
    renderPicture({ hideSpend: true })

    expect(screen.queryByText('Paid carats spent')).not.toBeInTheDocument()
  })

  it('draws every banner of a long plan, in two columns from 31', () => {
    const plan = (count: number): PlannerRow[] =>
      Array.from({ length: count }, (_, at) => ({ kind: 'banner', banner: row(at + 1, `Banner ${at + 1}`, 10), index: at }))
    const plenty = (count: number) => Array.from({ length: count }, () => resources(100_000, 1_500))

    for (const [count, layout] of [[30, 'poster'], [31, 'columns']] as const) {
      const { container, unmount } = renderPicture({ plannerRows: plan(count), bannerResources: plenty(count) })
      expect(container.firstElementChild?.getAttribute('data-layout')).toBe(layout)
      expect(screen.getAllByText(/^Banner \d+$/)).toHaveLength(count)
      expect(screen.getByText(new RegExp(`^${count} banners`))).toBeInTheDocument()
      unmount()
    }
  })

  it('names the plan, with its picture, only when asked to', () => {
    const { container } = renderPicture({ ownerName: 'MooncakeMile', ownerPicture: 'https://example.com/oguri.png' })

    expect(screen.getByRole('heading', { name: "MooncakeMile's Pull Plan" })).toBeInTheDocument()
    expect(container.querySelector('img[src="https://example.com/oguri.png"]')).not.toBeNull()
  })
})

describe('SharePlanButton', () => {
  afterEach(() => {
    displayName = ''
    avatarUrl = null
    vi.clearAllMocks()
  })

  function renderButton(bannerResources = RESOURCES) {
    render(
      <MemoryRouter>
        <SharePlanButton
          plannerRows={ROWS}
          pullSources={{ tickets: true, paid: true }}
          bannerResources={bannerResources}
          umaBannerData={[]}
          supportBannerData={[]}
          userStepUpSelectionData={[]}
        />
      </MemoryRouter>
    )
  }

  it('makes the picture when the panel opens, then downloads it on click', async () => {
    renderButton()
    fireEvent.click(screen.getByRole('button', { name: 'Share picture' }))

    expect(screen.getByRole('button', { name: 'Download' })).toBeDisabled()
    await waitFor(() => expect(screen.getByRole('button', { name: 'Download' })).toBeEnabled())
    expect(renderNodeToPng).toHaveBeenCalledTimes(1)

    fireEvent.click(screen.getByRole('button', { name: 'Download' }))
    expect(downloadImage).toHaveBeenCalledWith(expect.any(Blob), expect.stringMatching(/^uma-plan-\d{4}-\d{2}-\d{2}-\d{4}\.png$/))
  })

  it('makes one picture for boxes ticked in a row, not one each', async () => {
    renderButton()
    fireEvent.click(screen.getByRole('button', { name: 'Share picture' }))
    await waitFor(() => expect(screen.getByRole('button', { name: 'Download' })).toBeEnabled())

    const box = screen.getByRole('checkbox', { name: 'Hide paid carats' })
    fireEvent.click(box)
    fireEvent.click(box)
    fireEvent.click(box)
    // The picture no longer matches the boxes, so the actions wait for it.
    expect(screen.getByRole('button', { name: 'Download' })).toBeDisabled()
    await waitFor(() => expect(screen.getByRole('button', { name: 'Download' })).toBeEnabled())
    expect(renderNodeToPng).toHaveBeenCalledTimes(2)
  })

  it('offers to hide paid carats only on a plan that spends some', async () => {
    renderButton([resources(20_000, 15_000, 3_000), resources(5_000, 7_500)])
    fireEvent.click(screen.getByRole('button', { name: 'Share picture' }))
    await waitFor(() => expect(screen.getByRole('button', { name: 'Download' })).toBeEnabled())

    expect(screen.queryByRole('checkbox', { name: 'Hide paid carats' })).not.toBeInTheDocument()
  })

  it('offers the name only to an account that has one, off by default', async () => {
    displayName = 'MooncakeMile'
    renderButton()
    fireEvent.click(screen.getByRole('button', { name: 'Share picture' }))

    expect(screen.getByRole('checkbox', { name: 'Show my name (MooncakeMile)' })).not.toBeChecked()
    await waitFor(() => expect(screen.getByRole('button', { name: 'Download' })).toBeEnabled())
  })

  it('says the picture comes with the name when the account has one', async () => {
    displayName = 'MooncakeMile'
    avatarUrl = 'https://example.com/oguri.png'
    renderButton()
    fireEvent.click(screen.getByRole('button', { name: 'Share picture' }))

    expect(screen.getByRole('checkbox', { name: 'Show my name and picture (MooncakeMile)' })).not.toBeChecked()
    await waitFor(() => expect(screen.getByRole('button', { name: 'Download' })).toBeEnabled())
  })

  it('says so when some art did not load', async () => {
    vi.mocked(renderNodeToPng).mockResolvedValueOnce({ blob: new Blob(['png'], { type: 'image/png' }), missingArt: 2 })
    renderButton()
    fireEvent.click(screen.getByRole('button', { name: 'Share picture' }))

    expect(await screen.findByText(/Some art didn't load/)).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Download' })).toBeEnabled()
  })

  it('leads with Save or share on an iPhone, and leaves Download out', async () => {
    vi.mocked(shareSupport).mockReturnValueOnce({ copy: true, share: true, preferShare: true })
    renderButton()
    fireEvent.click(screen.getByRole('button', { name: 'Share picture' }))

    await waitFor(() => expect(screen.getByRole('button', { name: 'Save or share' })).toBeEnabled())
    expect(screen.getByRole('button', { name: 'Copy' })).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Share' })).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Download' })).not.toBeInTheDocument()
  })

  it('closes on Escape and takes the hidden picture with it', async () => {
    renderButton()
    fireEvent.click(screen.getByRole('button', { name: 'Share picture' }))
    await waitFor(() => expect(screen.getByRole('button', { name: 'Download' })).toBeEnabled())

    act(() => {
      fireEvent.keyDown(document, { key: 'Escape' })
    })
    expect(screen.queryByRole('button', { name: 'Download' })).not.toBeInTheDocument()
    expect(screen.queryByText('Kitasan Black')).not.toBeInTheDocument()
  })
})
