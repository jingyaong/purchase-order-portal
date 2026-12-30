import { useState } from 'react'
import type { SubmitEvent } from 'react'
import { ArrowRight, ClipboardCheck, Eye, EyeOff, FilePlus2, LockKeyhole, Mail } from 'lucide-react'

type Props = {
  onSignIn: (email: string, password: string) => Promise<void>
  busy: boolean
  error: string
}

// These are the shared fictional accounts published in the portfolio README.
const demoRoles = [
  { title: 'Requester', email: 'requester@example.test', icon: FilePlus2 },
  { title: 'Approver', email: 'approver@example.test', icon: ClipboardCheck },
]

export function SignInPanel({ onSignIn, busy, error }: Props) {
  const [visible, setVisible] = useState(false)

  function submit(event: SubmitEvent<HTMLFormElement>) {
    event.preventDefault()
    const data = new FormData(event.currentTarget)
    void onSignIn(String(data.get('email')), String(data.get('password')))
  }

  return (
    <section className="sign-in" aria-labelledby="sign-in-title">
      <h1 id="sign-in-title">Welcome back</h1>
      <p className="muted">Sign in to your purchase order workspace.</p>
      <form onSubmit={submit}>
        <div className="field">
          <label htmlFor="email">Email address</label>
          <div className="input-wrap">
            <Mail />
            <input id="email" name="email" type="email" placeholder="you@company.com" autoComplete="username" required />
          </div>
        </div>
        <div className="field">
          <label htmlFor="password">Password</label>
          <div className="input-wrap">
            <LockKeyhole />
            <input id="password" name="password" type={visible ? 'text' : 'password'}
              placeholder="Enter your password" autoComplete="current-password" required />
            <button type="button" className="icon-button" aria-label={visible ? 'Hide password' : 'Show password'}
              onClick={() => setVisible(!visible)}>
              {visible ? <EyeOff /> : <Eye />}
            </button>
          </div>
        </div>
        {error && <p className="error" role="alert">{error}</p>}
        <button className="button primary" type="submit" disabled={busy}>
          {busy ? 'Signing in…' : 'Sign in'} <ArrowRight />
        </button>
      </form>
      <h2 className="demo-heading">Or try a demo account</h2>
      <div className="demo-roles">
        {demoRoles.map(({ title, email, icon: Icon }) => (
          <button key={email} className="button outline" disabled={busy}
            onClick={() => void onSignIn(email, 'PortalDemo123!')}>
            <Icon /> {title}
          </button>
        ))}
      </div>
      <p className="demo-note">Demo accounts are shared. Use fictional data only.</p>
    </section>
  )
}
