import { useState } from 'react'
import { Link } from 'react-router-dom'

const inputClass =
  'mt-2 w-full rounded-lg border border-slate-300 px-3 py-2 outline-none focus:ring-2 focus:ring-indigo-600'

export default function AuthForm({ mode, onAuth, notice = '' }) {
  const registering = mode === 'register'
  const [error, setError] = useState('')
  const [isSubmitting, setIsSubmitting] = useState(false)

  async function handleSubmit(event) {
    event.preventDefault()
    const form = new FormData(event.currentTarget)
    const body = {
      email: form.get('email').trim().toLowerCase(),
      password: form.get('password'),
    }

    setError('')

    if (registering) {
      body.name = form.get('name').trim()
      if (!body.name) {
        setError('Enter your name.')
        return
      }
    }

    setIsSubmitting(true)

    try {
      const response = await fetch(`/api/auth/${mode}`, {
        method: 'POST',
        credentials: 'omit',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body),
      })

      if (response.status === 429) {
        const seconds = response.headers.get('Retry-After')
        setError(seconds
          ? `Too many attempts. Try again in ${seconds} seconds.`
          : 'Too many attempts. Try again shortly.')
        return
      }

      if (!registering && response.status === 401) {
        setError('Email or password is incorrect.')
        return
      }

      if (registering && (response.status === 400 || response.status === 422)) {
        const { message } = await response.json()
        setError(message || 'Check your registration details and try again.')
        return
      }

      if (!response.ok) {
        throw new Error('Authentication request failed')
      }

      onAuth(await response.json())
    } catch {
      setError(registering
        ? 'Could not create your profile right now. Try again shortly.'
        : 'Could not sign in right now. Try again shortly.')
    } finally {
      setIsSubmitting(false)
    }
  }

  const heading = registering ? 'Register' : 'Sign in'
  const pendingLabel = registering ? 'Registering…' : 'Signing in…'

  return (
    <>
      <h2 className="mt-6 font-semibold">{heading}</h2>
      {notice && !error && <p role="status" className="mt-2 text-sm text-slate-600">{notice}</p>}
      <form onSubmit={handleSubmit} className="mt-4 space-y-4">
        {registering && (
          <label className="block text-sm font-medium">
            Name
            <input name="name" autoComplete="name" required className={inputClass} />
          </label>
        )}

        <label className="block text-sm font-medium">
          Email
          <input name="email" type="email" autoComplete="username" required className={inputClass} />
        </label>

        <label className="block text-sm font-medium">
          Password
          <input name="password" type="password" required className={inputClass}
            minLength={registering ? 6 : undefined}
            autoComplete={registering ? 'new-password' : 'current-password'}
            aria-describedby={registering ? 'password-hint' : undefined} />
          {registering && (
            <span id="password-hint" className="mt-1 block font-normal text-slate-600">
              Use at least six characters.
            </span>
          )}
        </label>

        {error && <p role="alert" className="text-sm text-red-700">{error}</p>}

        <button type="submit" disabled={isSubmitting}
          className="w-full rounded-lg bg-indigo-600 px-4 py-2.5 font-medium text-white hover:bg-indigo-700 disabled:opacity-60">
          {isSubmitting ? pendingLabel : heading}
        </button>
      </form>
      <p className="mt-5 text-sm text-slate-600">
        {registering ? 'Already registered?' : 'New to LedgerLock?'}{' '}
        <Link to={registering ? '/login' : '/register'} className="font-medium text-indigo-700 hover:underline">
          {registering ? 'Sign in' : 'Register'}
        </Link>
      </p>
    </>
  )
}
