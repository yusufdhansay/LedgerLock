import { useEffect, useState } from 'react'

async function getAccountData(path, token, signal) {
  const response = await fetch(path, {
    credentials: 'omit',
    headers: { Authorization: `Bearer ${token}` },
    cache: 'no-store',
    signal,
  })

  if (response.status === 401) {
    throw new Error('Your session is no longer valid. Refresh and sign in again.')
  }

  if (!response.ok) {
    throw new Error('Could not load account details. Please try again.')
  }

  return response.json()
}

export default function Accounts({ token }) {
  const [accounts, setAccounts] = useState(null)
  const [error, setError] = useState('')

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
          setError(error.message)
        }
      }
    }

    loadAccounts()
    return () => controller.abort()
  }, [token])

  return (
    <section className="mt-6 border-t border-slate-200 pt-5">
      <h2 className="font-semibold">My Accounts</h2>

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
    </section>
  )
}