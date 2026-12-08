import { useState } from 'react'
import Accounts from './Accounts'

export default function App() {
  const [session, setSession] = useState(null)
  const [error, setError] = useState('')
  const [isSubmitting, setIsSubmitting] = useState(false)

  async function handleLogin(event) {
    event.preventDefault()
    const form = new FormData(event.currentTarget)

    setError('')
    setIsSubmitting(true)

    try {
      const response = await fetch('/api/auth/login', {
        method: 'POST',
        credentials: 'omit',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          email: form.get('email').trim().toLowerCase(),
          password: form.get('password'),
        }),
      })

      if (response.status === 429) {
        const seconds = response.headers.get('Retry-After')
        setError(seconds
          ? `Too many attempts. Try again in ${seconds} seconds.`
          : 'Too many attempts. Try again shortly.')
        return
      }

      if (response.status === 401) {
        setError('Email or password is incorrect.')
        return
      }

      if (!response.ok) {
        throw new Error('Login unavailable')
      }

      const data = await response.json()
      setSession({ user: data.user, token: data.token })
    } catch {
      setError('Could not sign in right now. Try again shortly.')
    } finally {
      setIsSubmitting(false)
    }
  }

  const inputClass =
    'mt-2 w-full rounded-lg border border-slate-300 px-3 py-2 outline-none focus:ring-2 focus:ring-indigo-600'

  return (
    <main className="grid min-h-screen place-items-center bg-slate-100 p-6 text-slate-900">
      <section className="w-full max-w-sm rounded-2xl border border-slate-200 bg-white p-8 shadow-sm">
        <h1 className="text-2xl font-semibold tracking-tight">LedgerLock</h1>

        {session ? (
          <>
            <p className="mt-4">Signed in as {session.user.name}.</p>
            <Accounts token={session.token} />
          </>
        ) : (
          <form onSubmit={handleLogin} className="mt-6 space-y-4">
            <label className="block text-sm font-medium">
              Email
              <input name="email" type="email" autoComplete="username"
                required className={inputClass} />
            </label>

            <label className="block text-sm font-medium">
              Password
              <input name="password" type="password" autoComplete="current-password"
                required className={inputClass} />
            </label>

            {error && <p role="alert" className="text-sm text-red-700">{error}</p>}

            <button type="submit" disabled={isSubmitting}
              className="w-full rounded-lg bg-indigo-600 px-4 py-2.5 font-medium text-white hover:bg-indigo-700 disabled:opacity-60">
              {isSubmitting ? 'Signing in…' : 'Sign in'}
            </button>
          </form>
        )}
      </section>
    </main>
  )
}