import { fireEvent, render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { toast } from 'sonner'
import { PickerSelect } from '../components/PickerSelect'
import { BannerRow } from '../components/carat-calculator/BannerRow'
import { DEFAULT_CONSTANTS } from '../constants/gameConstants'
import { EMPTY_BANNER_RESOURCES } from '../hooks/bannerResources'
import type { BannerUma, UserPlannedBanner, UserStats } from '../types'
import { ownedCopiesOf } from '../test/ownedCopies'

vi.mock('sonner', () => ({ toast: { error: vi.fn(), success: vi.fn() } }))

/** jsdom has no pointer and no IntersectionObserver: `touch` is the first, and every row counts as far off screen. */
let touch = true
beforeEach(() => {
  touch = true
  vi.stubGlobal('matchMedia', (query: string) => ({
    matches: touch && query === '(pointer: coarse)',
    media: query,
    addEventListener: () => {},
    removeEventListener: () => {},
  }))
  vi.stubGlobal('IntersectionObserver', class {
    observe() {}
    disconnect() {}
  })
})
afterEach(() => {
  vi.unstubAllGlobals()
  vi.mocked(toast.error).mockClear()
})

interface Fruit { value: number; label: string }
const FRUIT: Fruit[] = Array.from({ length: 40 }, (_, i) => ({ value: i, label: i === 7 ? 'Mango' : `Apple ${i}` }))

function renderFruit(props: Partial<Parameters<typeof PickerSelect<Fruit>>[0]> = {}) {
  const onChange = vi.fn()
  render(
    <PickerSelect<Fruit>
      sheetTitle="Fruit"
      placeholder="Pick one"
      options={FRUIT}
      value={FRUIT[3]}
      onChange={onChange}
      {...props}
    />,
  )
  return onChange
}

const trigger = () => screen.getByRole('button', { name: /^Fruit:/ })
const names = () => screen.queryAllByRole('option').map((option) => option.textContent)

describe('PickerSelect with a mouse', () => {
  it('is react-select, with its floating menu', async () => {
    touch = false
    const onChange = renderFruit()
    expect(screen.queryByRole('button', { name: /^Fruit:/ })).toBeNull()

    await userEvent.type(screen.getByRole('combobox'), 'mango{Enter}')
    expect(document.querySelector('dialog')).toBeNull()
    expect(onChange).toHaveBeenCalledWith(FRUIT[7], expect.objectContaining({ action: 'select-option' }))
  })
})

describe('PickerSelect on a touch screen', () => {
  it('opens a named sheet with the current choice marked, and no field focused', () => {
    renderFruit()
    expect(trigger()).toHaveTextContent('Apple 3')
    fireEvent.click(trigger())

    expect(screen.getByRole('dialog', { name: 'Fruit' })).toBeInTheDocument()
    expect(screen.getAllByRole('option')).toHaveLength(40)
    expect(screen.getByRole('option', { selected: true })).toHaveTextContent('Apple 3')
    // The list, not the search box, or the keyboard would cover half of it.
    expect(screen.getByRole('listbox')).toHaveFocus()
  })

  it('picks a value, closes and gives the focus back', () => {
    const onChange = renderFruit()
    fireEvent.click(trigger())
    fireEvent.click(screen.getByRole('option', { name: 'Mango' }))

    expect(onChange).toHaveBeenCalledTimes(1)
    expect(onChange).toHaveBeenCalledWith(FRUIT[7], expect.objectContaining({ action: 'select-option' }))
    expect(screen.queryByRole('dialog')).toBeNull()
    expect(trigger()).toHaveFocus()
  })

  it('searches, and says so when nothing is left', async () => {
    renderFruit()
    fireEvent.click(trigger())
    const search = screen.getByRole('combobox', { name: 'Search fruit' })
    await userEvent.type(search, 'man')
    expect(names()).toEqual(['Mango'])

    await userEvent.type(search, 'zzz')
    expect(names()).toEqual([])
    expect(screen.getByText('No options')).toBeInTheDocument()
  })

  it('asks the caller’s own filter, in react-select’s shape', async () => {
    const filterOption = vi.fn((option: { data: Fruit }, input: string) => String(option.data.value) === input)
    renderFruit({ filterOption })
    fireEvent.click(trigger())
    fireEvent.change(screen.getByRole('combobox'), { target: { value: '12' } })

    expect(names()).toEqual(['Apple 12'])
    expect(filterOption).toHaveBeenCalledWith({ label: 'Apple 12', value: '12', data: FRUIT[12] }, '12')
  })

  it.each([
    ['the close button', () => fireEvent.click(screen.getByRole('button', { name: 'Close' }))],
    ['the scrim', () => fireEvent.click(screen.getByRole('dialog'))],
    // What the browser sends the top dialog for Escape; jsdom doesn't.
    ['Escape', () => fireEvent(screen.getByRole('dialog'), new Event('cancel', { cancelable: true }))],
  ])('closes on %s without picking, and gives the focus back', (_how, close) => {
    const onChange = renderFruit()
    fireEvent.click(trigger())
    close()

    expect(screen.queryByRole('dialog')).toBeNull()
    expect(trigger()).toHaveFocus()
    expect(onChange).not.toHaveBeenCalled()
  })

  it.each([
    ['let go far down', 300, true],
    ['let go too soon', 60, false],
  ])('pulled down by its head and %s', (_how, far, closes) => {
    vi.stubGlobal('DOMMatrixReadOnly', class { m42 = 0 })
    Object.assign(HTMLElement.prototype, { getAnimations: () => [], setPointerCapture: () => {} })
    vi.spyOn(HTMLElement.prototype, 'offsetHeight', 'get').mockReturnValue(600)
    const onChange = renderFruit()
    fireEvent.click(trigger())
    const head = screen.getByRole('button', { name: 'Close' }).parentElement!
    const sheet = head.parentElement!
    const finger = { pointerId: 1, isPrimary: true, button: 0, pointerType: 'touch' }
    fireEvent.pointerDown(head, { ...finger, clientY: 100 })
    fireEvent.pointerMove(head, { ...finger, clientY: 110 })
    fireEvent.pointerMove(head, { ...finger, clientY: 110 + far })
    expect(sheet.style.transform).toBe(`translateY(${far}px)`)
    // Held there a moment: how far it is counts, not how quick it went.
    const later = new PointerEvent('pointerup', { ...finger, bubbles: true, clientY: 110 + far })
    Object.defineProperty(later, 'timeStamp', { value: performance.now() + 5000 })
    fireEvent(head, later)

    expect(screen.queryByRole('dialog') === null).toBe(closes)
    if (!closes) expect(sheet.style.transform).toBe('')
    expect(onChange).not.toHaveBeenCalled()
    vi.restoreAllMocks()
  })

  it('stays open on a tap inside it', () => {
    renderFruit()
    fireEvent.click(trigger())
    fireEvent.click(screen.getByRole('listbox'))
    expect(screen.getByRole('dialog')).toBeInTheDocument()
  })

  it('holds the page still while open, and lets go after', () => {
    renderFruit()
    fireEvent.click(trigger())
    expect(document.documentElement.style.overflow).toBe('hidden')
    fireEvent.click(screen.getByRole('button', { name: 'Close' }))
    expect(document.documentElement.style.overflow).toBe('')
  })

  it('works from a keyboard: arrows from the current choice, Enter to pick', async () => {
    const onChange = renderFruit()
    fireEvent.click(trigger())
    await userEvent.keyboard('{ArrowDown}{ArrowDown}{Enter}')
    expect(onChange).toHaveBeenCalledWith(FRUIT[5], expect.anything())
  })

  it('Enter in the search box puts the keyboard away and picks nothing', async () => {
    const onChange = renderFruit()
    fireEvent.click(trigger())
    const search = screen.getByRole('combobox')
    await userEvent.type(search, 'man{Enter}')
    expect(onChange).not.toHaveBeenCalled()
    expect(search).not.toHaveFocus()
  })

  it('a short list has a title and no search box', () => {
    renderFruit({ options: FRUIT.slice(0, 11) })
    fireEvent.click(trigger())
    expect(screen.getByRole('heading', { name: 'Fruit' })).toBeInTheDocument()
    expect(screen.queryByRole('combobox')).toBeNull()
  })

  it('keeps group headings, and drops one the search has emptied', () => {
    renderFruit({ options: [{ label: 'Red', options: FRUIT.slice(0, 20) }, { label: 'Green', options: FRUIT.slice(20) }] })
    fireEvent.click(trigger())
    expect(within(screen.getByRole('group', { name: 'Green' })).getAllByRole('option')).toHaveLength(20)

    fireEvent.change(screen.getByRole('combobox'), { target: { value: 'mango' } })
    expect(screen.getByRole('group', { name: 'Red' })).toBeInTheDocument()
    expect(screen.queryByRole('group', { name: 'Green' })).toBeNull()
  })

  it('draws pictures only for the rows near the current choice', () => {
    renderFruit({ sheetOption: (_option, label, near) => <>{label}{near && <i data-testid="art" />}</> })
    fireEvent.click(trigger())
    expect(screen.getAllByRole('option')).toHaveLength(40)
    expect(screen.getAllByTestId('art')).toHaveLength(14)
  })
})

describe('PickerSelect over the visible part of the page', () => {
  /** A visualViewport: the keyboard and a pinch both only show up here. */
  function stubViewport(size: { width: number; height: number; offsetLeft: number; offsetTop: number; scale: number }) {
    const viewport = Object.assign(new EventTarget(), size)
    vi.stubGlobal('visualViewport', viewport)
    return (next: Partial<typeof size>) => {
      Object.assign(viewport, next)
      viewport.dispatchEvent(new Event('resize'))
    }
  }
  const frame = () => screen.getByRole('dialog').lastElementChild as HTMLElement

  it('ends above the keyboard', () => {
    const change = stubViewport({ width: 402, height: 874, offsetLeft: 0, offsetTop: 0, scale: 1 })
    renderFruit()
    fireEvent.click(trigger())
    expect(frame().style.height).toBe('874px')
    change({ height: 540 })
    expect(frame().style.height).toBe('540px')
    expect(frame().style.transform).toBe('')
  })

  it('opened on a zoomed page, fills what is on screen at its normal size', () => {
    const change = stubViewport({ width: 201, height: 437, offsetLeft: 90, offsetTop: 300, scale: 2 })
    renderFruit()
    fireEvent.click(trigger())
    expect(frame().style.width).toBe('402px')
    expect(frame().style.transform).toBe('translate(90px, 300px) scale(0.5)')
    // Zooming in on the open sheet magnifies it: the frame stays as it was.
    change({ width: 134, height: 291, scale: 3 })
    expect(frame().style.width).toBe('402px')
    expect(frame().style.transform).toBe('translate(90px, 300px) scale(0.5)')
  })
})

describe('a banner row’s select on a touch screen', () => {
  const banner = (id: number, name: string): BannerUma => ({
    id, name, admin_comments: '', umas: [], free_pulls: 0, is_recommended: id === 1,
    banner_timeline: {
      id, name, start_date: '2099-01-01T22:00:00Z', end_date: '2099-02-01T21:59:59Z', is_predicted: false,
      banner_category: 'standard', schedule_offset_days: 0, applied_offset_days: 0, jp_start_date: null, jp_end_date: null,
      global_start_date: '2099-01-01T22:00:00Z', global_end_date: '2099-02-01T21:59:59Z', image: '',
    },
  })
  const taken = banner(1, 'Rice Shower')
  const free = banner(2, 'Super Creek')

  function renderRow() {
    const planned: UserPlannedBanner = { tempId: 1, number_of_pulls: 0, reserved_copies: 0, banner_uma: taken, initialBannerType: 'Uma' }
    const empty: UserPlannedBanner = { tempId: 2, number_of_pulls: 0, reserved_copies: 0, initialBannerType: 'Uma' }
    const setBanners = vi.fn()
    render(
      <BannerRow
        plannedBanner={empty}
        userPlannedBannerData={[planned, empty]}
        clubRankData={[]}
        teamTrialsRankData={[]}
        championsMeetingRankData={[]}
        userStatsData={{} as UserStats}
        umaBannerData={[taken, free]}
        supportBannerData={[]}
        stepUpBannerData={[]}
        userStepUpSelectionData={[]}
        constants={DEFAULT_CONSTANTS}
        setUserPlannedBannerData={setBanners}
        onDelete={vi.fn()}
        pullSources={{ tickets: true, paid: true }}
        ownedCopies={ownedCopiesOf()}
        resources={EMPTY_BANNER_RESOURCES}
        initialBannerType="Uma"
      />,
    )
    // The row draws twice (card and table, split by CSS alone): the first is the card.
    fireEvent.click(screen.getAllByRole('button', { name: /^Uma Banners:/ })[0])
    return setBanners
  }

  it('sets the banner', () => {
    const setBanners = renderRow()
    fireEvent.click(screen.getByRole('option', { name: /Super Creek/ }))
    const rows = setBanners.mock.calls[0][0] as UserPlannedBanner[]
    expect(rows.find((row) => row.tempId === 2)?.banner_uma?.id).toBe(2)
  })

  it('marks a banner already in the calculator, and still refuses it with the sheet out of the toast’s way', () => {
    const setBanners = renderRow()
    const option = screen.getByRole('option', { name: /Rice Shower/ })
    expect(option).toHaveTextContent('Recommended:')
    expect(option).toHaveTextContent('(in calculator)')
    fireEvent.click(option)
    expect(toast.error).toHaveBeenCalledWith('This banner is already in your calculator.')
    expect(setBanners).not.toHaveBeenCalled()
    expect(screen.queryByRole('dialog')).toBeNull()
  })
})
