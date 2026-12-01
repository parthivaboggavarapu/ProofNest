import { useState } from 'react'
import { KeyRound, Send, Sparkles } from 'lucide-react'
import { aiApi } from '../api/client'

function AiAssistantView({
  documents,
  products,
  openRouterConfigured,
  onOpenSettings,
}) {
  const [selectedType, setSelectedType] = useState('document')
  const [selectedId, setSelectedId] = useState('')
  const [input, setInput] = useState('')
  const [messages, setMessages] = useState([])
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState('')

  const handleSend = async (e) => {
    e.preventDefault()
    if (loading || !input.trim()) return

    const userText = input.trim()
    setInput('')
    setError('')
    const nextHistory = [...messages, { role: 'user', content: userText }]
    setMessages(nextHistory)
    setLoading(true)

    try {
      const payload = {
        message: userText,
        history: messages.slice(-6),
      }
      if (selectedId) {
        if (selectedType === 'document') {
          payload.documentId = selectedId
        } else {
          payload.productId = selectedId
        }
      }

      const res = await aiApi.chat(payload)
      setMessages([
        ...nextHistory,
        {
          role: 'assistant',
          content: res.reply || 'No response received.',
          sources: res.sources || [],
        },
      ])
    } catch (err) {
      setError(err.message || 'Unable to get AI response.')
    } finally {
      setLoading(false)
    }
  }

  return (
    <div className="mx-auto max-w-5xl space-y-6 p-5 md:p-8">
      <div className="rounded-2xl border border-slate-200 bg-white p-6">
        <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-center">
          <div>
            <h2 className="flex items-center gap-2 text-xl font-bold text-slate-900">
              <Sparkles className="h-5 w-5 text-emerald-700" />
              ProofNest AI Assistant
            </h2>
            <p className="mt-1 text-sm text-slate-500">
              Ask grounded questions about your uploaded invoices, warranties, and products.
            </p>
          </div>

          {!openRouterConfigured && (
            <button
              type="button"
              onClick={onOpenSettings}
              className="inline-flex items-center gap-2 rounded-xl bg-amber-50 px-4 py-2 text-xs font-bold text-amber-800 hover:bg-amber-100"
            >
              <KeyRound className="h-4 w-4" />
              Add OpenRouter Key in Settings
            </button>
          )}
        </div>

        {!openRouterConfigured && (
          <div className="mt-4 rounded-xl border border-amber-200 bg-amber-50/70 p-4 text-sm text-amber-900">
            Add your own OpenRouter API key to use ProofNest AI features. Your AI usage is
            charged to your own OpenRouter account, not ProofNest.
          </div>
        )}

        <div className="mt-5 grid gap-3 sm:grid-cols-2">
          <select
            value={selectedType}
            onChange={(e) => {
              setSelectedType(e.target.value)
              setSelectedId('')
            }}
            className="rounded-xl border border-slate-200 px-3.5 py-2.5 text-sm outline-none focus:border-emerald-600"
          >
            <option value="document">Ground with Document</option>
            <option value="product">Ground with Product</option>
          </select>

          <select
            value={selectedId}
            onChange={(e) => setSelectedId(e.target.value)}
            className="rounded-xl border border-slate-200 px-3.5 py-2.5 text-sm outline-none focus:border-emerald-600"
          >
            <option value="">
              {selectedType === 'document'
                ? 'Select a document (optional)'
                : 'Select a product (optional)'}
            </option>
            {(selectedType === 'document' ? documents : products).map((item) => (
              <option key={item._id} value={item._id}>
                {item.title || item.name}
              </option>
            ))}
          </select>
        </div>

        <div className="mt-5 max-h-96 min-h-56 space-y-3 overflow-y-auto rounded-xl border border-slate-100 bg-slate-50 p-4">
          {messages.length === 0 ? (
            <p className="text-center text-sm text-slate-400">
              Select a document or product above and ask a question about warranty dates,
              purchase amounts, or invoice details.
            </p>
          ) : (
            messages.map((m, idx) => (
              <div
                key={idx}
                className={`rounded-xl p-3.5 text-sm ${
                  m.role === 'user'
                    ? 'ml-auto max-w-xl bg-emerald-900 text-white'
                    : 'mr-auto max-w-xl border border-slate-200 bg-white text-slate-800'
                }`}
              >
                <p className="whitespace-pre-wrap">{m.content}</p>
              </div>
            ))
          )}
        </div>

        {error && (
          <p className="mt-3 rounded-xl bg-red-50 p-3 text-sm text-red-700">{error}</p>
        )}

        <form onSubmit={handleSend} className="mt-4 flex gap-3">
          <input
            type="text"
            value={input}
            onChange={(e) => setInput(e.target.value)}
            placeholder="Ask a question about your document or warranty..."
            className="flex-1 rounded-xl border border-slate-200 px-4 py-2.5 text-sm outline-none focus:border-emerald-600"
          />
          <button
            type="submit"
            disabled={loading || !input.trim()}
            className="inline-flex items-center gap-2 rounded-xl bg-emerald-900 px-5 py-2.5 text-sm font-bold text-white transition hover:bg-emerald-700 disabled:cursor-not-allowed disabled:opacity-50"
          >
            <Send className="h-4 w-4" />
            {loading ? 'Sending...' : 'Send'}
          </button>
        </form>
      </div>
    </div>
  )
}

export default AiAssistantView
