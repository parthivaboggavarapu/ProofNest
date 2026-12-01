import { useState } from 'react'
import { CheckCircle2, KeyRound, ShieldCheck, Trash2 } from 'lucide-react'
import { aiApi } from '../api/client'

function SettingsView({ user, credentialStatus, onCredentialChange }) {
  const [apiKeyInput, setApiKeyInput] = useState('')
  const [saving, setSaving] = useState(false)
  const [verifying, setVerifying] = useState(false)
  const [removing, setRemoving] = useState(false)
  const [feedback, setFeedback] = useState({ type: '', text: '' })

  const handleSave = async (e) => {
    e.preventDefault()
    if (saving || !apiKeyInput.trim()) return

    setSaving(true)
    setFeedback({ type: '', text: '' })
    try {
      const data = await aiApi.saveOpenRouterKey(apiKeyInput.trim())
      setApiKeyInput('')
      onCredentialChange(data)
      setFeedback({
        type: 'success',
        text: 'OpenRouter API key encrypted and saved to your account.',
      })
    } catch (err) {
      setFeedback({
        type: 'error',
        text: err.message || 'Unable to save OpenRouter API key.',
      })
    } finally {
      setSaving(false)
    }
  }

  const handleVerify = async () => {
    if (verifying) return
    setVerifying(true)
    setFeedback({ type: '', text: '' })
    try {
      const res = await aiApi.verifyOpenRouterKey(apiKeyInput.trim() || undefined)
      setFeedback({
        type: res.valid ? 'success' : 'error',
        text: res.message,
      })
    } catch (err) {
      setFeedback({
        type: 'error',
        text: err.message || 'Verification failed.',
      })
    } finally {
      setVerifying(false)
    }
  }

  const handleRemove = async () => {
    if (removing) return
    setRemoving(true)
    setFeedback({ type: '', text: '' })
    try {
      const data = await aiApi.deleteOpenRouterKey()
      setApiKeyInput('')
      onCredentialChange(data)
      setFeedback({
        type: 'success',
        text: 'Your OpenRouter API key has been removed.',
      })
    } catch (err) {
      setFeedback({
        type: 'error',
        text: err.message || 'Unable to remove OpenRouter API key.',
      })
    } finally {
      setRemoving(false)
    }
  }

  return (
    <div className="mx-auto max-w-4xl space-y-6 p-5 md:p-8">
      <div className="rounded-2xl border border-slate-200 bg-white p-6">
        <h2 className="text-xl font-bold text-slate-900">Account</h2>
        <div className="mt-4 grid gap-4 sm:grid-cols-2">
          <div>
            <p className="text-xs font-bold uppercase text-slate-400">Name</p>
            <p className="mt-1 font-semibold text-slate-800">{user?.name || 'User'}</p>
          </div>
          <div>
            <p className="text-xs font-bold uppercase text-slate-400">Email</p>
            <p className="mt-1 font-semibold text-slate-800">{user?.email || ''}</p>
          </div>
        </div>
      </div>

      <div className="rounded-2xl border border-slate-200 bg-white p-6">
        <div className="flex items-start justify-between gap-4">
          <div>
            <h2 className="flex items-center gap-2 text-xl font-bold text-slate-900">
              <KeyRound className="h-5 w-5 text-emerald-700" />
              AI Provider Settings
            </h2>
            <p className="mt-1 text-sm text-slate-500">Provider: OpenRouter (Bring Your Own Key)</p>
          </div>

          <span
            className={`inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-xs font-bold ${
              credentialStatus?.configured
                ? 'bg-emerald-50 text-emerald-800'
                : 'bg-slate-100 text-slate-600'
            }`}
          >
            <CheckCircle2 className="h-3.5 w-3.5" />
            {credentialStatus?.configured ? 'Configured' : 'Not Configured'}
          </span>
        </div>

        {!credentialStatus?.configured ? (
          <p className="mt-4 rounded-xl border border-amber-200 bg-amber-50/70 p-4 text-sm text-amber-900">
            Add your own OpenRouter API key to use ProofNest AI features. Your AI usage is
            charged to your own OpenRouter account, not ProofNest.
          </p>
        ) : (
          <div className="mt-4 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-200 bg-slate-50 p-4">
            <div>
              <p className="text-xs font-bold uppercase text-slate-500">Saved API Key</p>
              <p className="mt-1 font-mono text-sm font-semibold text-slate-800">
                ••••••••••••••••{credentialStatus.maskedSuffix || ''}
              </p>
            </div>
            <button
              type="button"
              onClick={handleRemove}
              disabled={removing}
              className="inline-flex items-center gap-1.5 rounded-xl border border-red-200 px-3.5 py-2 text-xs font-bold text-red-700 transition hover:bg-red-50 disabled:opacity-50"
            >
              <Trash2 className="h-4 w-4" />
              {removing ? 'Removing...' : 'Remove API Key'}
            </button>
          </div>
        )}

        <form onSubmit={handleSave} className="mt-5 space-y-4">
          <div>
            <label className="mb-1.5 block text-sm font-semibold text-slate-700">
              {credentialStatus?.configured ? 'Replace OpenRouter API Key' : 'OpenRouter API Key'}
            </label>
            <input
              type="password"
              value={apiKeyInput}
              onChange={(e) => setApiKeyInput(e.target.value)}
              placeholder="sk-or-v1-..."
              autoComplete="off"
              className="w-full rounded-xl border border-slate-200 px-4 py-3 text-sm outline-none focus:border-emerald-600"
            />
          </div>

          {feedback.text && (
            <p
              className={`rounded-xl p-3 text-sm ${
                feedback.type === 'success'
                  ? 'bg-emerald-50 text-emerald-800'
                  : 'bg-red-50 text-red-700'
              }`}
            >
              {feedback.text}
            </p>
          )}

          <div className="flex flex-wrap gap-3">
            <button
              type="submit"
              disabled={saving || !apiKeyInput.trim()}
              className="inline-flex items-center gap-2 rounded-xl bg-emerald-900 px-5 py-2.5 text-sm font-bold text-white transition hover:bg-emerald-700 disabled:cursor-not-allowed disabled:opacity-50"
            >
              <ShieldCheck className="h-4 w-4" />
              {saving
                ? 'Encrypting & Saving...'
                : credentialStatus?.configured
                ? 'Update API Key'
                : 'Save API Key'}
            </button>

            <button
              type="button"
              onClick={handleVerify}
              disabled={verifying || (!apiKeyInput.trim() && !credentialStatus?.configured)}
              className="rounded-xl border border-slate-200 px-4 py-2.5 text-sm font-semibold text-slate-700 transition hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-50"
            >
              {verifying ? 'Verifying...' : 'Verify Key'}
            </button>
          </div>
        </form>
      </div>
    </div>
  )
}

export default SettingsView
