import { useState } from 'react'

const inputClass =
  'mt-2 w-full rounded-lg border border-slate-300 px-3 py-2 outline-none focus:ring-2 focus:ring-indigo-600'

export default function TransferForm({
  accounts, token, disabled, isSubmitting, onSubmittingChange, onSessionExpired, onTransferComplete,
}) {
  const [pending, setPending] = useState(null)
  const [error, setError] = useState('')

  async function handleTransfer(event) {
    event.preventDefault()
    if (disabled || isSubmitting) return

    const form = new FormData(event.currentTarget)
    setError('')

    const transfer = pending || {
      fromAccount: form.get('fromAccount'),
      toAccount: form.get('toAccount').trim(),
      amount: form.get('amount'),
      idempotencyKey: crypto.randomUUID(),
    }

    if (transfer.fromAccount === transfer.toAccount.toLowerCase()) {
      setError('Choose a different recipient account.')
      return
    }

    setPending(transfer)
    onSubmittingChange(true)

    try {
      const response = await fetch('/api/transactions', {
        method: 'POST',
        credentials: 'omit',
        headers: {
          Authorization: `Bearer ${token}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify(transfer),
      })

      if (response.status === 401) {
        if (pending) {
          setError('Sign-in expired before the result could be confirmed. Check your balances before sending again.')
        } else {
          onSessionExpired()
        }
        return
      }

      if (response.status >= 500 || response.status === 429) {
        throw new Error('Transfer result unavailable')
      }

      const result = await response.json()

      if (!response.ok) {
        setPending(null)
        setError(result.message || 'Could not send the transfer.')
        return
      }

      if (result.transaction?.status !== 'COMPLETED') {
        throw new Error('Transfer result unavailable')
      }

      onTransferComplete(result.message)
    } catch {
      setError('Could not confirm the transfer. Retry this same submission to avoid sending twice.')
    } finally {
      onSubmittingChange(false)
    }
  }

  return (
    <form onSubmit={handleTransfer} className="mt-6 space-y-4 border-t border-slate-200 pt-5">
      <h2 className="font-semibold">Transfer funds</h2>

      <fieldset disabled={Boolean(pending)} className="space-y-4 disabled:opacity-75">
        <label className="block text-sm font-medium">
          From account
          <select name="fromAccount" required defaultValue="" className={inputClass}>
            <option value="" disabled>Select an account</option>
            {accounts.filter((account) => account.status === 'ACTIVE').map((account) => (
              <option key={account._id} value={account._id}>
                {account._id} · {account.currency}
              </option>
            ))}
          </select>
        </label>

        <label className="block text-sm font-medium">
          Recipient account ID
          <input name="toAccount" pattern="[0-9a-fA-F]{24}" required className={inputClass} />
        </label>

        <label className="block text-sm font-medium">
          Amount
          <input name="amount" type="number" min="0.01" step="0.01"
            required className={inputClass} />
        </label>
      </fieldset>

      {error && <p role="alert" className="text-sm text-red-700">{error}</p>}

      <button type="submit" disabled={disabled || isSubmitting}
        className="w-full rounded-lg bg-indigo-600 px-4 py-2.5 font-medium text-white hover:bg-indigo-700 disabled:opacity-60">
        {isSubmitting ? 'Sending…' : pending ? 'Retry transfer' : 'Send transfer'}
      </button>
    </form>
  )
}
