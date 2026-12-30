import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, expect, it, vi } from 'vitest'
import { SignInPanel } from './SignInPanel'

afterEach(cleanup)

it('toggles password visibility without submitting or losing the entered credentials', () => {
  const onSignIn = vi.fn()
  render(<SignInPanel onSignIn={onSignIn} busy={false} error="" />)
  const password = screen.getByLabelText<HTMLInputElement>('Password')
  fireEvent.change(screen.getByLabelText('Email address'), { target: { value: 'user@example.test' } })
  fireEvent.change(password, { target: { value: 'sample' } })
  fireEvent.click(screen.getByRole('button', { name: 'Show password' }))
  expect(password.type).toBe('text')
  fireEvent.click(screen.getByRole('button', { name: 'Hide password' }))
  expect(password.type).toBe('password')
  expect(onSignIn).not.toHaveBeenCalled()
  fireEvent.click(screen.getByRole('button', { name: 'Sign in' }))
  expect(onSignIn).toHaveBeenCalledWith('user@example.test', 'sample')
})

it.each(['Requester', 'Approver'])('signs in as the shared %s and prevents repeated clicks while busy', role => {
  const onSignIn = vi.fn()
  const { rerender } = render(<SignInPanel onSignIn={onSignIn} busy={false} error="" />)
  const shortcut = screen.getByRole('button', { name: role })
  fireEvent.click(shortcut)
  expect(onSignIn).toHaveBeenCalledWith(`${role.toLowerCase()}@example.test`, 'PortalDemo123!')
  rerender(<SignInPanel onSignIn={onSignIn} busy error="" />)
  fireEvent.click(shortcut)
  expect(onSignIn).toHaveBeenCalledTimes(1)
})
