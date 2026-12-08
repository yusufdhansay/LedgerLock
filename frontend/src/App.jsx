import { useCallback, useState } from 'react'
import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom'
import Accounts from './accounts/Accounts'
import AuthForm from './auth/AuthForm'

const SESSION_KEY = 'ledgerlock.session'

function readSession() {
  try {
    const session = JSON.parse(sessionStorage.getItem(SESSION_KEY))

    if (typeof session?.token === 'string' && typeof session?.user?.name === 'string') {
      return session
    }
  } catch {
    // Storage may be unavailable or contain invalid JSON.
  }

  return null
}

export default function App() {
  const [session, setSession] = useState(readSession)
  const [sessionNotice, setSessionNotice] = useState('')
  const [signOutError, setSignOutError] = useState('')
  const [isSigningOut, setIsSigningOut] = useState(false)

  const clearSession = useCallback((message) => {
    try {
      sessionStorage.removeItem(SESSION_KEY)
    } catch {
      // The in-memory session can still be cleared.
    }

    setSession(null)
    setSessionNotice(message)
    setSignOutError('')
  }, [])

  const handleSessionExpired = useCallback(() => {
    clearSession('Your session is no longer valid. Please sign in again.')
  }, [clearSession])

  function handleAuth({ user, token }) {
    const nextSession = { user: { name: user.name }, token }

    try {
      sessionStorage.setItem(SESSION_KEY, JSON.stringify(nextSession))
    } catch {
      // The current page can still use the session.
    }

    setSessionNotice('')
    setSession(nextSession)
  }

  async function handleSignOut() {
    setIsSigningOut(true)
    setSignOutError('')

    try {
      const response = await fetch('/api/auth/logout', {
        method: 'POST',
        credentials: 'omit',
        headers: { Authorization: `Bearer ${session.token}` },
      })

      if (!response.ok) {
        throw new Error('Sign-out failed')
      }

      clearSession('You’re signed out.')
    } catch {
      setSignOutError('Could not confirm sign-out. Please try again.')
    } finally {
      setIsSigningOut(false)
    }
  }

  const landingPage = session ? '/accounts' : '/login'

  return (
    <BrowserRouter>
      <main className="grid min-h-screen place-items-center bg-slate-100 p-6 text-slate-900">
        <section className="w-full max-w-sm rounded-2xl border border-slate-200 bg-white p-8 shadow-sm">
          <h1 className="text-2xl font-semibold tracking-tight">LedgerLock</h1>
          <Routes>
            <Route path="/login" element={session
              ? <Navigate to="/accounts" replace />
              : <AuthForm key="login" mode="login" onAuth={handleAuth} notice={sessionNotice} />}
            />
            <Route path="/register" element={session
              ? <Navigate to="/accounts" replace />
              : <AuthForm key="register" mode="register" onAuth={handleAuth} />}
            />
            <Route path="/accounts" element={session ? (
              <>
                <div className="mt-4 flex items-center justify-between gap-3">
                  <p className="min-w-0 wrap-break-word">Signed in as {session.user.name}.</p>
                  <button type="button" onClick={handleSignOut} disabled={isSigningOut}
                    className="shrink-0 rounded-lg border border-slate-300 px-3 py-2 text-sm font-medium hover:bg-slate-50 disabled:opacity-50">
                    {isSigningOut ? 'Signing out…' : 'Sign out'}
                  </button>
                </div>
                {signOutError && <p role="alert" className="mt-3 text-sm text-red-700">{signOutError}</p>}
                <Accounts token={session.token} onSessionExpired={handleSessionExpired} />
              </>
            ) : <Navigate to="/login" replace />}
            />
            <Route path="*" element={<Navigate to={landingPage} replace />} />
          </Routes>
        </section>
      </main>
    </BrowserRouter>
  )
}
