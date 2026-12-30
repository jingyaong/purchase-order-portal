import { useEffect, useState } from 'react'
import { LogOut, PackageCheck } from 'lucide-react'
import '@fontsource-variable/dm-sans'
import { createRoot } from 'react-dom/client'
import { BrowserRouter, useNavigate } from 'react-router'
import { readSession, readSuppliers, signIn, signOut } from './api'
import type { Account, Supplier } from './api'
import { RequestWorkspace } from './RequestWorkspace'
import { SignInPanel } from './SignInPanel'
import warehouse from './warehouse.webp'
import './styles.css'

type View =
  | { screen: 'loading' | 'signed-out' | 'unavailable' }
  | { screen: 'workspace'; account: Account; suppliers: Supplier[] }

const roleLabels: Record<Account['role'], string> = {
  REQUESTER: 'Requester',
  APPROVER: 'Approver',
}

function App() {
  const navigate = useNavigate()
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

  async function handleSignIn(email: string, password: string) {
    setBusy(true)
    setError('')
    try {
      await signIn(email, password)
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
      navigate('/', { replace: true })
    } catch {
      setError('Could not sign out. Try again.')
    } finally {
      setBusy(false)
    }
  }

  const brand = <div className="brand"><span className="brand-mark"><PackageCheck /></span>Purchase Order Portal</div>

  if (view.screen === 'signed-out') {
    return (
      <main className="login">
        <div className="login-art">
          {brand}
          <img src={warehouse} alt="" width="1254" height="1254" />
          <div className="login-copy">
            <h2>From request to approval.</h2>
            <p>Create requests, track decisions and view your purchase orders in one place.</p>
          </div>
        </div>
        <SignInPanel onSignIn={handleSignIn} busy={busy} error={error} />
      </main>
    )
  }

  return (
    <>
      <header className="topbar">
        <div className="topbar-content">
          {brand}
          {view.screen === 'workspace' && (
            <div className="account">
              <span className="avatar" aria-hidden="true">
                {view.account.displayName.split(/\s+/).slice(0, 2).map(name => name[0]).join('')}
              </span>
              <div className="identity">
                <strong>{view.account.displayName}</strong>
                <span>{roleLabels[view.account.role]}</span>
              </div>
              <button className="sign-out" onClick={handleSignOut} disabled={busy} aria-label="Sign out">
                <LogOut /><span>{busy ? 'Signing out…' : 'Sign out'}</span>
              </button>
            </div>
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
        {view.screen === 'workspace' && (
          <>
            {error && <p className="error" role="alert">{error}</p>}
            <RequestWorkspace role={view.account.role} suppliers={view.suppliers} />
          </>
        )}
      </main>
    </>
  )
}

createRoot(document.getElementById('root')!).render(<BrowserRouter><App /></BrowserRouter>)
