/** The tabs inside a page (components/PageTabs.tsx): the keyboard, and the tie between a tab and its panel. */
import { useState } from 'react'
import { fireEvent, render, screen } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import { PageTabPanel, PageTabs } from '../components/PageTabs'

const TABS = [
	{ id: 'one', label: 'One' },
	{ id: 'two', label: 'Two', count: 4 },
	{ id: 'three', label: 'Three' },
] as const

function Page() {
	const [open, setOpen] = useState<'one' | 'two' | 'three'>('one')
	return (
		<>
			<PageTabs idBase="demo" label="Demo" tabs={TABS} open={open} onOpen={setOpen} />
			<PageTabPanel idBase="demo" open={open}>{`Panel ${open}`}</PageTabPanel>
		</>
	)
}

const tab = (name: RegExp) => screen.getByRole('tab', { name })

describe('PageTabs', () => {
	it('opens a tab on a press and names the panel after it', () => {
		render(<Page />)
		fireEvent.click(tab(/Two/))
		expect(tab(/Two/)).toHaveAttribute('aria-selected', 'true')
		expect(tab(/Two/)).toHaveTextContent('4')
		expect(screen.getByRole('tabpanel', { name: /Two/ })).toHaveTextContent('Panel two')
	})

	it('moves with the arrows, round the ends, and with Home and End', () => {
		render(<Page />)
		tab(/One/).focus()
		const press = (key: string) => fireEvent.keyDown(document.activeElement!, { key })
		press('ArrowRight')
		expect(tab(/Two/)).toHaveFocus()
		expect(tab(/Two/)).toHaveAttribute('aria-selected', 'true')
		press('End')
		expect(tab(/Three/)).toHaveFocus()
		press('ArrowRight')
		expect(tab(/One/)).toHaveFocus()
		press('ArrowLeft')
		expect(tab(/Three/)).toHaveFocus()
		press('Home')
		expect(tab(/One/)).toHaveFocus()
	})

	it('leaves one stop for the Tab key: the open tab', () => {
		render(<Page />)
		fireEvent.click(tab(/Three/))
		expect(screen.getAllByRole('tab').map((el) => el.tabIndex)).toEqual([-1, -1, 0])
	})
})
