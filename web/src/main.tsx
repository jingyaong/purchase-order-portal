import { useEffect, useState } from 'react'
import type { SubmitEvent } from 'react'
import { createRoot } from 'react-dom/client'
import { readSession, readSuppliers, signIn, signOut } from './api'
import type { Account, Supplier } from './api'
import { RequestWorkspace } from './RequestWorkspace'
import './styles.css'

type View =
  | { screen: 'loading' | 'signed-out' | 'unavailable' }
  | { screen: 'workspace'; account: Account; suppliers: Supplier[] }

const roleLabels: Record<Account['role'], string> = {
  REQUESTER: 'Requester',
  APPROVER: 'Approver',
}

function App() {
  const [view, setView] = useState<View>({ screen: 'loading' })
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')

  async function loadWorkspace(signal?: AbortSignal) {
    setView({ screen: 'loading' })
    try {
      const account = await readSession(signal)
      if (!account) {
        setView({ screen: 'signed-out' })
        return
      }
      const suppliers = account.role === 'REQUESTER' ? await readSuppliers(signal) : []
      setView({ screen: 'workspace', account, suppliers })
    } catch {
      if (!signal?.aborted) setView({ screen: 'unavailable' })
    }
  }

  useEffect(() => {
    const controller = new AbortController()
    void loadWorkspace(controller.signal)
    return () => controller.abort()
  }, [])

  async function handleSignIn(event: SubmitEvent<HTMLFormElement>) {
    event.preventDefault()
    const data = new FormData(event.currentTarget)
    setBusy(true)
    setError('')
    try {
      await signIn(String(data.get('email')), String(data.get('password')))
      await loadWorkspace()
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : 'Could not sign in. Try again.')
    } finally {
      setBusy(false)
    }
  }

  async function handleSignOut() {
    setBusy(true)
    setError('')
    try {
      await signOut()
      setView({ screen: 'signed-out' })
    } catch {
      setError('Could not sign out. Try again.')
    } finally {
      setBusy(false)
    }
  }

  return (
    <>
      <header className="topbar">
        <div className="topbar-content">
          <div className="brand"><span className="brand-mark" aria-hidden="true">PO</span>Purchase Order Portal</div>
          {view.screen === 'workspace' && (
            <button className="button secondary" onClick={handleSignOut} disabled={busy}>
              {busy ? 'Signing out…' : 'Sign out'}
            </button>
          )}
        </div>
      </header>
      <main className={view.screen === 'workspace' ? 'main workspace' : 'main'}>
        {view.screen === 'loading' && <p role="status">Loading the portal…</p>}
        {view.screen === 'unavailable' && (
          <section className="panel">
            <h1>Portal unavailable</h1>
            <p role="alert">Check your connection and try again.</p>
            <button className="button primary" onClick={() => void loadWorkspace()}>Try again</button>
          </section>
        )}
        {view.screen === 'signed-out' && (
          <section className="panel" aria-labelledby="sign-in-title">
            <h1 id="sign-in-title">Sign in to the portal</h1>
            <form onSubmit={handleSignIn}>
              <label htmlFor="email">Email</label>
              <input id="email" name="email" type="email" autoComplete="username" required />
              <label htmlFor="password">Password</label>
              <input id="password" name="password" type="password" autoComplete="current-password" required />
              {error && <p className="error" role="alert">{error}</p>}
              <button className="button primary" type="submit" disabled={busy}>{busy ? 'Signing in…' : 'Sign in'}</button>
            </form>
          </section>
        )}
        {view.screen === 'workspace' && (
          <>
            <p className="account">{view.account.displayName} · {roleLabels[view.account.role]}</p>
            {error && <p className="error" role="alert">{error}</p>}
            <RequestWorkspace role={view.account.role} suppliers={view.suppliers} />
          </>
        )}
      </main>
    </>
  )
}

createRoot(document.getElementById('root')!).render(<App />)
