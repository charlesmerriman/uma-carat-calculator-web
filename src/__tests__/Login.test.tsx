import { render, screen } from '@testing-library/react'
import { MemoryRouter, Route, Routes, useLocation } from 'react-router-dom'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { Login } from '../components/auth/Login'

vi.mock('../components/footer/Footer', () => ({ Footer: () => null }))

const auth = vi.hoisted(() => ({ isLoggedIn: false, status: 'anonymous' }))
vi.mock('../services/AuthContext', () => ({ useAccount: () => auth }))

const Landed = () => {
  const { pathname, search } = useLocation()
  return <p>landed on {pathname + search}</p>
}

function page(state?: unknown) {
  return (
    <MemoryRouter initialEntries={[{ pathname: '/login', state }]}>
      <Routes>
        <Route path="/login" element={<Login />} />
        <Route path="*" element={<Landed />} />
      </Routes>
    </MemoryRouter>
  )
}

const renderLogin = (state?: unknown) => render(page(state))

beforeEach(() => {
  auth.isLoggedIn = false
  auth.status = 'anonymous'
})

describe('Login', () => {
  // "loading" too: the token may turn out dead, and that person needs the form.
  it.each(['anonymous', 'loading'])('shows the form while the account is %s', (status) => {
    auth.isLoggedIn = status !== 'anonymous'
    auth.status = status
    renderLogin()
    expect(screen.getByRole('button', { name: /continue with discord/i })).toBeInTheDocument()
  })

  // "error" is a check that got no answer, not a refused token.
  it.each(['ready', 'error'])('sends someone already signed in to the app when the account is %s', (status) => {
    auth.isLoggedIn = true
    auth.status = status
    renderLogin()
    expect(screen.getByText('landed on /app')).toBeInTheDocument()
  })

  it('sends them to the page that asked for the sign-in', () => {
    auth.isLoggedIn = true
    auth.status = 'ready'
    renderLogin({ returnTo: '/app/pvp?view=gallery' })
    expect(screen.getByText('landed on /app/pvp?view=gallery')).toBeInTheDocument()
  })

  // Two tabs reaching /app together would each import the device's guest plan.
  it('stays put when another tab signs in', () => {
    const { rerender } = renderLogin()
    auth.isLoggedIn = true
    auth.status = 'ready'
    rerender(page())
    expect(screen.getByRole('button', { name: /continue with discord/i })).toBeInTheDocument()
  })
})
