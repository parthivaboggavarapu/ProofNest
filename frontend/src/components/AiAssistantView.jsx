import { useState } from 'react'
import { KeyRound, Loader2, RotateCcw, Send, Sparkles } from 'lucide-react'
import { aiApi } from '../api/client'

const QUICK_QUESTIONS = [
  'Show my products.',
  'Which warranty expires next?',
  'Show active warranties.',
  'Calculate my purchase value.',
  'Which products need attention?',
]

function renderInlineBold(text) {
  const parts = text.split(/(\*\*[^*]+\*\*)/g)
  return parts.map((part, i) => {
    if (part.startsWith('**') && part.endsWith('**') && part.length > 4) {
      return <strong key={i}>{part.slice(2, -2)}</strong>
    }
    return <span key={i}>{part}</span>
  })
}

function FormattedReply({ content }) {
  const lines = String(content || '').split('\n')
  return (
    <div className="space-y-1.5 leading-relaxed">
      {lines.map((rawLine, idx) => {
        const line = rawLine.trim()
        if (!line) return <div key={idx} className="h-1" />
        if (line.startsWith('### ')) {
          return (
            <p key={idx} className="font-display text-sm font-bold text-[#171717]">
              {renderInlineBold(line.slice(4))}
            </p>
          )
        }
        if (line.startsWith('- ')) {
          return (
            <div key={idx} className="flex items-start gap-2">
              <span className="mt-1.5 h-1.5 w-1.5 shrink-0 rounded-full bg-[#171717]" />
              <span>{renderInlineBold(line.slice(2))}</span>
            </div>
          )
        }
        return <p key={idx}>{renderInlineBold(line)}</p>
      })}
    </div>
  )
}

function AiAssistantView({
  documents = [],
  products = [],
  openRouterConfigured,
  onOpenSettings,
}) {
  const [selectedType, setSelectedType] = useState('product')
  const [selectedId, setSelectedId] = useState('')
  const [input, setInput] = useState('')
  const [messages, setMessages] = useState([])
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState('')
  const [lastFailedMessage, setLastFailedMessage] = useState('')

  const sendMessage = async (rawText, { appendUserMessage = true } = {}) => {
    const userText = rawText.trim()
    if (loading || !userText) return

    setError('')
    setLastFailedMessage('')
    const historySnapshot = messages.slice(-6)
    const nextHistory = appendUserMessage
      ? [...messages, { role: 'user', content: userText }]
      : messages

    if (appendUserMessage) {
      setInput('')
      setMessages(nextHistory)
    }
    setLoading(true)

    try {
      const payload = {
        message: userText,
        history: historySnapshot,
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
          sourceDetails: res.source_details || [],
          usedFallback: Boolean(res.used_fallback),
          providerStatus: res.provider_status || (res.used_fallback ? 'fallback' : 'llm'),
          warnings: res.warnings || [],
        },
      ])
    } catch (err) {
      setLastFailedMessage(userText)
      setError(err.message || 'Unable to get AI response.')
    } finally {
      setLoading(false)
    }
  }

  const handleSend = async (e) => {
    e.preventDefault()
    await sendMessage(input, { appendUserMessage: true })
  }

  return (
    <div className="mx-auto max-w-5xl space-y-6 p-5 md:p-8 pn-animate-in">
      <div className="pn-card p-6 sm:p-7">
        <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-center">
          <div>
            <span className="inline-flex items-center gap-1.5 rounded-lg border border-[#171717] bg-[#B8FF3B] px-3 py-1 text-xs font-bold uppercase tracking-wider">
              <Sparkles className="h-3.5 w-3.5" />
              ProofNest AI Assistant
            </span>
            <h2 className="mt-3 font-display text-2xl font-bold text-[#171717]">
              Grounded Vault Intelligence
            </h2>
            <p className="mt-1 text-sm text-[#666666]">
              Connected to your {products.length} saved{' '}
              {products.length === 1 ? 'product' : 'products'} and {documents.length}{' '}
              {documents.length === 1 ? 'document' : 'documents'}.
            </p>
          </div>

          {!openRouterConfigured ? (
            <button
              type="button"
              onClick={onOpenSettings}
              className="pn-btn-lime inline-flex items-center gap-2 rounded-xl px-4 py-2.5 text-xs"
            >
              <KeyRound className="h-4 w-4" />
              Add OpenRouter Key
            </button>
          ) : (
            <span className="inline-flex items-center gap-2 rounded-xl border-2 border-[#171717] bg-[#ECEDE8] px-3.5 py-2 text-xs font-bold">
              <KeyRound className="h-4 w-4" />
              OpenRouter Key Configured
            </span>
          )}
        </div>

        {!openRouterConfigured && (
          <div className="mt-4 rounded-xl border-2 border-[#171717] bg-[#ECEDE8] p-4 text-sm text-[#171717]">
            Add your own OpenRouter API key in{' '}
            <button
              type="button"
              onClick={onOpenSettings}
              className="font-bold underline decoration-[#171717] underline-offset-2"
            >
              Settings
            </button>{' '}
            to enable live LLM answers. Your key is encrypted and usage is billed to your
            own OpenRouter account.
          </div>
        )}

        <div className="mt-5 grid gap-3 sm:grid-cols-2">
          <div>
            <label
              htmlFor="ai-ground-type"
              className="mb-1 block text-xs font-bold uppercase tracking-wider text-[#666666]"
            >
              Optional Focus Scope
            </label>
            <select
              id="ai-ground-type"
              value={selectedType}
              onChange={(e) => {
                setSelectedType(e.target.value)
                setSelectedId('')
              }}
              className="w-full rounded-xl border-2 border-[#171717] bg-white px-3.5 py-2.5 text-sm outline-none focus:ring-2 focus:ring-[#B8FF3B]"
            >
              <option value="product">Focus a Specific Product</option>
              <option value="document">Focus an Attached Document</option>
            </select>
          </div>

          <div>
            <label
              htmlFor="ai-ground-item"
              className="mb-1 block text-xs font-bold uppercase tracking-wider text-[#666666]"
            >
              Target Record
            </label>
            <select
              id="ai-ground-item"
              value={selectedId}
              onChange={(e) => setSelectedId(e.target.value)}
              className="w-full rounded-xl border-2 border-[#171717] bg-white px-3.5 py-2.5 text-sm outline-none focus:ring-2 focus:ring-[#B8FF3B]"
            >
              <option value="">All saved products (automatic)</option>
              {(selectedType === 'document' ? documents : products).map((item) => (
                <option key={item._id} value={item._id}>
                  {item.title || item.name}
                </option>
              ))}
            </select>
          </div>
        </div>

        {/* SUGGESTED QUESTIONS */}
        <div className="mt-4 flex flex-wrap gap-2">
          {QUICK_QUESTIONS.map((q) => (
            <button
              key={q}
              type="button"
              disabled={loading}
              onClick={() => sendMessage(q, { appendUserMessage: true })}
              className="rounded-full border-2 border-[#171717] bg-[#F7F7F2] px-3.5 py-1.5 text-xs font-bold text-[#171717] transition hover:bg-[#B8FF3B] disabled:cursor-not-allowed disabled:opacity-50"
            >
              {q}
            </button>
          ))}
        </div>

        {/* CHAT WINDOW */}
        <div className="mt-5 max-h-[26rem] min-h-60 space-y-3 overflow-y-auto rounded-2xl border-2 border-[#171717] bg-[#F7F7F2] p-4">
          {messages.length === 0 ? (
            <div className="mx-auto max-w-lg py-6 text-center">
              <p className="font-display text-lg font-bold text-[#171717]">
                Welcome to your ProofNest AI Assistant.
              </p>
              <p className="mt-2 text-sm leading-relaxed text-[#666666]">
                Ask me about your products, purchase history, warranties and maintenance.
                I&apos;ll use your saved product information to help you.
              </p>
              {products.length === 0 && (
                <p className="mt-3 inline-block rounded-xl border border-[#171717] bg-white px-4 py-2 text-xs font-semibold text-[#171717]">
                  You don&apos;t have any saved products yet—add one in My Products to get
                  personalized answers.
                </p>
              )}
            </div>
          ) : (
            messages.map((m, idx) => (
              <div
                key={idx}
                className={`rounded-2xl border-2 border-[#171717] p-4 text-sm pn-animate-in ${
                  m.role === 'user'
                    ? 'ml-auto max-w-xl bg-[#171717] text-white'
                    : 'mr-auto max-w-xl bg-white text-[#171717] shadow-[3px_3px_0_#171717]'
                }`}
              >
                {m.role === 'assistant' ? (
                  <>
                    <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
                      <span
                        className={`inline-flex items-center rounded-full border border-[#171717] px-2.5 py-0.5 text-[10px] font-bold uppercase tracking-wider ${
                          m.providerStatus === 'llm' && !m.usedFallback
                            ? 'bg-[#B8FF3B] text-[#171717]'
                            : 'bg-[#ECEDE8] text-[#171717]'
                        }`}
                      >
                        {m.providerStatus === 'llm' && !m.usedFallback
                          ? 'OpenRouter LLM'
                          : 'Local Grounded Fallback'}
                      </span>
                    </div>
                    <FormattedReply content={m.content} />
                    {m.sources && m.sources.length > 0 && (
                      <div className="mt-3 border-t border-[#ECEDE8] pt-2.5">
                        <p className="text-[11px] font-bold uppercase tracking-wider text-[#666666]">
                          Sources
                        </p>
                        <div className="mt-1.5 flex flex-wrap gap-1.5">
                          {m.sources.map((src, sIdx) => (
                            <span
                              key={sIdx}
                              className="rounded-lg border border-[#171717] bg-[#F7F7F2] px-2 py-0.5 text-[11px] font-semibold text-[#171717]"
                            >
                              {src}
                            </span>
                          ))}
                        </div>
                      </div>
                    )}
                    {m.warnings && m.warnings.length > 0 && (
                      <p className="mt-2 border-t border-[#ECEDE8] pt-2 text-xs text-[#666666]">
                        {m.warnings[0]}
                      </p>
                    )}
                  </>
                ) : (
                  <p className="whitespace-pre-wrap leading-relaxed">{m.content}</p>
                )}
              </div>
            ))
          )}

          {loading && (
            <div className="mr-auto flex max-w-xs items-center gap-2 rounded-2xl border-2 border-[#171717] bg-[#B8FF3B] p-3.5 text-xs font-bold text-[#171717]">
              <Loader2 className="h-4 w-4 animate-spin" />
              <span>Checking your saved vault...</span>
            </div>
          )}
        </div>

        {error && (
          <div
            role="alert"
            className="mt-3 flex flex-wrap items-center justify-between gap-3 rounded-xl border-2 border-[#171717] bg-red-50 p-3 text-sm font-medium text-red-800"
          >
            <span>{error}</span>
            {lastFailedMessage && (
              <button
                type="button"
                onClick={() => sendMessage(lastFailedMessage, { appendUserMessage: false })}
                disabled={loading}
                className="inline-flex items-center gap-1.5 rounded-lg border-2 border-[#171717] bg-white px-3 py-1 text-xs font-bold text-[#171717] hover:bg-[#ECEDE8]"
              >
                <RotateCcw className="h-3.5 w-3.5" />
                Retry
              </button>
            )}
          </div>
        )}

        <form onSubmit={handleSend} className="mt-4 flex flex-col gap-3 sm:flex-row">
          <input
            type="text"
            value={input}
            onChange={(e) => setInput(e.target.value)}
            placeholder="Ask about warranties, purchase value, or any saved product..."
            aria-label="Ask AI Assistant"
            className="flex-1 rounded-xl border-2 border-[#171717] bg-white px-4 py-3 text-sm outline-none focus:ring-2 focus:ring-[#B8FF3B]"
          />
          <button
            type="submit"
            disabled={loading || !input.trim()}
            className="pn-btn-lime inline-flex items-center justify-center gap-2 rounded-xl px-6 py-3 text-sm disabled:cursor-not-allowed disabled:opacity-50"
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
