export function ProofNestLogo({ dark = false, size = 'md' }) {
  const boxSize = size === 'sm' ? 'h-9 w-9' : 'h-10 w-10'
  const textSize = size === 'sm' ? 'text-lg' : 'text-xl'

  return (
    <div className="inline-flex items-center gap-2.5 select-none">
      <div
        className={`flex ${boxSize} items-center justify-center rounded-xl border-2 border-[#171717] bg-[#B8FF3B] shadow-[2px_2px_0_#171717]`}
      >
        <svg
          viewBox="0 0 24 24"
          className="h-5 w-5 text-[#171717]"
          fill="none"
          stroke="currentColor"
          strokeWidth="2.3"
          strokeLinecap="round"
          strokeLinejoin="round"
          aria-hidden="true"
        >
          <path d="M12 2.5 4.5 6v6c0 5 3.2 8.7 7.5 9.8 4.3-1.1 7.5-4.8 7.5-9.8V6L12 2.5Z" />
          <path d="m9 12.2 2 2 4-4.2" />
        </svg>
      </div>
      <span
        className={`font-display ${textSize} font-bold tracking-tight ${
          dark ? 'text-white' : 'text-[#171717]'
        }`}
      >
        ProofNest
      </span>
    </div>
  )
}

export function HeroVaultIllustration() {
  return (
    <div className="relative mx-auto w-full max-w-lg pn-float">
      <div className="pn-card-dark p-6 sm:p-7">
        <div className="flex items-center justify-between border-b border-white/15 pb-4">
          <div className="flex items-center gap-2">
            <span className="h-3 w-3 rounded-full bg-[#B8FF3B]" />
            <span className="text-xs font-semibold uppercase tracking-wider text-white/70">
              Product & Warranty Vault
            </span>
          </div>
          <span className="rounded-full bg-[#B8FF3B] px-3 py-0.5 text-xs font-bold text-[#171717]">
            Protected
          </span>
        </div>

        <div className="mt-5 grid gap-3 sm:grid-cols-2">
          <div className="rounded-xl border-2 border-white/15 bg-white/5 p-4">
            <p className="text-xs font-semibold uppercase tracking-wide text-white/60">
              Registered Asset
            </p>
            <p className="mt-1 font-display text-lg font-bold text-white">
              Laptop Pro 14
            </p>
            <p className="mt-2 inline-flex items-center gap-1.5 rounded-full bg-[#B8FF3B]/20 px-2.5 py-0.5 text-xs font-semibold text-[#B8FF3B]">
              Warranty Active
            </p>
          </div>

          <div className="rounded-xl border-2 border-[#171717] bg-[#B8FF3B] p-4 text-[#171717]">
            <p className="text-xs font-bold uppercase tracking-wide text-[#171717]/70">
              Reminder Rule
            </p>
            <p className="mt-1 font-display text-lg font-bold">
              30d / 7d / 1d
            </p>
            <p className="mt-2 text-xs font-semibold text-[#171717]/80">
              Asia/Kolkata calendar alerts
            </p>
          </div>
        </div>

        <div className="mt-4 rounded-xl border border-white/15 bg-white/5 p-4">
          <div className="flex items-center justify-between text-xs text-white/70">
            <span>AI Assistant</span>
            <span className="font-semibold text-[#B8FF3B]">Grounded in your vault</span>
          </div>
          <p className="mt-2 text-sm text-white/90">
            &ldquo;Which warranties are expiring soon?&rdquo;
          </p>
          <div className="mt-2 rounded-lg bg-white/10 px-3 py-2 text-xs text-white/80">
            Answers directly from your saved products, purchase dates, and attached invoices.
          </div>
        </div>
      </div>
    </div>
  )
}
