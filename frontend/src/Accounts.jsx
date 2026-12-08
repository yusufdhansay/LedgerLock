import { useEffect, useState } from 'react'
import TransferForm from './TransferForm'

async function getAccountData(path, token, signal) {
  const response = await fetch(path, {
    credentials: 'omit',
    headers: { Authorization: `Bearer ${token}` },
    cache: 'no-store',
    signal,
  })

  if (response.status === 401) {
    throw new Error('The API rejected the session.', { cause: 401 })
  }

  if (!response.ok) {
    throw new Error('Could not load account details. Please try again.')
  }

  return response.json()
}

export default function Accounts({ token, onSessionExpired }) {
  const [accounts, setAccounts] = useState(null)
  const [error, setError] = useState('')

  const [isCreating, setIsCreating] = useState(false)
  const [createMessage, setCreateMessage] = useState('')
  const [refreshCount, setRefreshCount] = useState(0)
  const [transferMessage, setTransferMessage] = useState('')
  const [isTransferring, setIsTransferring] = useState(false)

  useEffect(() => {
    const controller = new AbortController()

    async function loadAccounts() {
      try {
        const { accounts } = await getAccountData(
          '/api/accounts', token, controller.signal
        )

        const accountsWithBalances = await Promise.all(
          accounts.map(async (account) => {
            const { balance } = await getAccountData(
              `/api/accounts/balance/${account._id}`, token, controller.signal
            )

            return { ...account, balance }
          })
        )

        if (!controller.signal.aborted) {
          setAccounts(accountsWithBalances)
        }
      } catch (error) {
        if (!controller.signal.aborted) {
          if (error.cause === 401) {
            onSessionExpired()
          } else {
            setError(error.message)
          }
        }
      }
    }

    loadAccounts()
    return () => controller.abort()
  }, [token, onSessionExpired, refreshCount])

  function handleTransferComplete(message) {
    setTransferMessage(message)
    setError('')
    setAccounts(null)
    setRefreshCount((count) => count + 1)
  }

  async function handleCreateAccount() {
    setIsCreating(true)
    setCreateMessage('')

    try {
      const response = await fetch('/api/accounts', {
        method: 'POST',
        credentials: 'omit',
        headers: { Authorization: `Bearer ${token}` },
      })

      if (response.status === 401) {
        onSessionExpired()
        return
      }

      if (!response.ok) {
        throw new Error('Account creation failed')
      }

      const { account } = await response.json()
      setAccounts((currentAccounts) => [
        ...currentAccounts,
        { ...account, balance: 0 },
      ])
      setCreateMessage('Account created.')
    } catch {
      setCreateMessage('Could not confirm account creation. Refresh before trying again.')
    } finally {
      setIsCreating(false)
    }
  }

  return (
    <section className="mt-6 border-t border-slate-200 pt-5">
      <div className="flex items-center justify-between gap-3">
        <h2 className="font-semibold">My Accounts</h2>

        <button
          type="button"
          onClick={handleCreateAccount}
          disabled={accounts === null || isCreating || isTransferring}
          className="rounded-lg border border-slate-300 px-3 py-2 text-sm font-medium hover:bg-slate-50 disabled:opacity-50"
        >
          {isCreating ? 'Creating…' : 'Create account'}
        </button>
      </div>

      {createMessage && (
        <p role="status" className="mt-3 text-sm text-slate-700">{createMessage}</p>
      )}

      {error && <p role="alert" className="mt-3 text-sm text-red-700">{error}</p>}

      {!error && accounts === null && (
        <p role="status" className="mt-3 text-sm text-slate-600">
          Loading accounts…
        </p>
      )}

      {accounts?.length === 0 && (
        <p className="mt-3 text-sm text-slate-600">You have no accounts yet.</p>
      )}

      {accounts && accounts.length > 0 && (
        <ul className="mt-3 space-y-3">
          {accounts.map((account) => (
            <li key={account._id} className="rounded-lg border border-slate-200 p-4">
              <p className="break-all font-mono text-xs text-slate-600">
                {account._id}
              </p>
              <p className="mt-2 text-lg font-semibold">
                {new Intl.NumberFormat('en-IN', {
                  style: 'currency',
                  currency: account.currency,
                }).format(account.balance)}
              </p>
              <p className="mt-1 text-sm text-slate-600">{account.status}</p>
            </li>
          ))}
        </ul>
      )}

      {transferMessage && (
        <p role="status" className="mt-4 text-sm text-emerald-700">{transferMessage}</p>
      )}

      {accounts?.some((account) => account.status === 'ACTIVE') && (
        <TransferForm
          accounts={accounts}
          token={token}
          disabled={isCreating}
          isSubmitting={isTransferring}
          onSubmittingChange={setIsTransferring}
          onSessionExpired={onSessionExpired}
          onTransferComplete={handleTransferComplete}
        />
      )}
    </section>
  )
}
