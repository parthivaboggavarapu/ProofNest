import { useState } from 'react'
import { CheckCircle2, KeyRound, LogOut, ShieldCheck, Trash2 } from 'lucide-react'
import { aiApi } from '../api/client'

function SettingsView({ user, credentialStatus, onCredentialChange, onLogout }) {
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
    <div className="mx-auto max-w-4xl space-y-6 p-5 md:p-8 pn-animate-in">
      <div className="pn-card p-6">
        <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-center">
          <div>
            <span className="inline-block rounded-lg border border-[#171717] bg-[#ECEDE8] px-3 py-1 text-xs font-bold uppercase tracking-wider">
              Profile & Session
            </span>
            <h2 className="mt-3 font-display text-2xl font-bold text-[#171717]">Account</h2>
          </div>

          {onLogout && (
            <button
              type="button"
              onClick={onLogout}
              className="pn-btn-outline inline-flex items-center gap-2 rounded-xl px-4 py-2 text-xs"
            >
              <LogOut className="h-4 w-4" />
              Log Out
            </button>
          )}
        </div>

        <div className="mt-5 grid gap-4 sm:grid-cols-2">
          <div className="rounded-xl border-2 border-[#171717] bg-[#F7F7F2] p-4">
            <p className="text-xs font-bold uppercase tracking-wider text-[#666666]">Name</p>
            <p className="mt-1 font-display text-base font-bold text-[#171717]">
              {user?.name || 'User'}
            </p>
          </div>
          <div className="rounded-xl border-2 border-[#171717] bg-[#F7F7F2] p-4">
            <p className="text-xs font-bold uppercase tracking-wider text-[#666666]">Email</p>
            <p className="mt-1 font-display text-base font-bold text-[#171717]">
              {user?.email || ''}
            </p>
          </div>
        </div>
      </div>

      <div className="pn-card p-6">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div>
            <h2 className="flex items-center gap-2 font-display text-xl font-bold text-[#171717]">
              <KeyRound className="h-5 w-5" />
              AI Provider Settings
            </h2>
            <p className="mt-1 text-sm text-[#666666]">
              Provider: OpenRouter (Bring Your Own Key)
            </p>
          </div>

          <span
            className={`inline-flex items-center gap-1.5 rounded-full border-2 border-[#171717] px-3.5 py-1 text-xs font-bold ${
              credentialStatus?.configured
                ? 'bg-[#B8FF3B] text-[#171717]'
                : 'bg-[#ECEDE8] text-[#171717]'
            }`}
          >
            <CheckCircle2 className="h-3.5 w-3.5" />
            {credentialStatus?.configured ? 'Configured' : 'Not Configured'}
          </span>
        </div>

        {!credentialStatus?.configured ? (
          <p className="mt-4 rounded-xl border-2 border-[#171717] bg-[#F7F7F2] p-4 text-sm text-[#171717]">
            Add your own OpenRouter API key to use live ProofNest AI Assistant features. Your AI
            usage is billed to your own OpenRouter account, never to ProofNest.
          </p>
        ) : (
          <div className="mt-4 flex flex-wrap items-center justify-between gap-3 rounded-xl border-2 border-[#171717] bg-[#F7F7F2] p-4">
            <div>
              <p className="text-xs font-bold uppercase tracking-wider text-[#666666]">
                Saved API Key (Encrypted)
              </p>
              <p className="mt-1 font-mono text-sm font-bold text-[#171717]">
                ••••••••••••••••{credentialStatus.maskedSuffix || ''}
              </p>
            </div>
            <button
              type="button"
              onClick={handleRemove}
              disabled={removing}
              className="inline-flex items-center gap-1.5 rounded-xl border-2 border-[#171717] bg-white px-3.5 py-2 text-xs font-bold text-red-700 hover:bg-red-50 disabled:opacity-50"
            >
              <Trash2 className="h-4 w-4" />
              {removing ? 'Removing...' : 'Remove API Key'}
            </button>
          </div>
        )}

        <form onSubmit={handleSave} className="mt-5 space-y-4">
          <div>
            <label
              htmlFor="openrouter-api-key"
              className="mb-1.5 block text-xs font-bold uppercase tracking-wider text-[#171717]"
            >
              {credentialStatus?.configured
                ? 'Replace OpenRouter API Key'
                : 'OpenRouter API Key'}
            </label>
            <input
              id="openrouter-api-key"
              type="password"
              value={apiKeyInput}
              onChange={(e) => setApiKeyInput(e.target.value)}
              placeholder="sk-or-v1-..."
              autoComplete="off"
              className="w-full rounded-xl border-2 border-[#171717] bg-white px-4 py-2.5 text-sm outline-none focus:ring-2 focus:ring-[#B8FF3B]"
            />
          </div>

          {feedback.text && (
            <div
              role="status"
              className={`rounded-xl border-2 border-[#171717] p-3 text-sm font-medium ${
                feedback.type === 'success'
                  ? 'bg-[#B8FF3B]/40 text-[#171717]'
                  : 'bg-red-50 text-red-800'
              }`}
            >
              {feedback.text}
            </div>
          )}

          <div className="flex flex-wrap gap-3">
            <button
              type="submit"
              disabled={saving || !apiKeyInput.trim()}
              className="pn-btn-lime rounded-xl px-5 py-2.5 text-sm disabled:cursor-not-allowed disabled:opacity-50"
            >
              {saving ? 'Saving...' : 'Save API Key'}
            </button>

            <button
              type="button"
              onClick={handleVerify}
              disabled={verifying || (!apiKeyInput.trim() && !credentialStatus?.configured)}
              className="pn-btn-outline inline-flex items-center gap-2 rounded-xl px-4 py-2.5 text-sm disabled:cursor-not-allowed disabled:opacity-50"
            >
              <ShieldCheck className="h-4 w-4" />
              {verifying ? 'Verifying...' : 'Verify Key'}
            </button>
          </div>
        </form>
      </div>
    </div>
  )
}

export default SettingsView
