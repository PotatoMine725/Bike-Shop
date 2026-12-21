import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'

import { messages } from '@/lib/messages'

import { FacebookSignInButton } from './FacebookSignInButton'

afterEach(() => {
  vi.unstubAllEnvs()
  vi.unstubAllGlobals()
})

it('requests only the public profile permission and passes the Facebook token to the handler', async () => {
  vi.stubEnv('VITE_FACEBOOK_APP_ID', 'test-facebook-app-id')
  const onAccessToken = vi.fn()
  const login = vi.fn((callback: (response: { authResponse: { accessToken: string } }) => void) => {
    callback({ authResponse: { accessToken: 'facebook-access-token' } })
  })
  vi.stubGlobal('FB', {
    init: vi.fn(),
    login,
  })

  render(<FacebookSignInButton busy={false} onAccessToken={onAccessToken} />)
  await userEvent.click(screen.getByRole('button', { name: messages.facebookLogin }))

  expect(login).toHaveBeenCalledWith(expect.any(Function), { scope: 'public_profile' })
  expect(onAccessToken).toHaveBeenCalledWith('facebook-access-token')
})
