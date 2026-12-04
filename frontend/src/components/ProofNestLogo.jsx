export function ProofNestLogo({ dark = false, size = 'md', collapsed = false }) {
  const boxSize = size === 'sm' ? 'h-8 w-8' : 'h-9 w-9'
  const textSize = size === 'sm' ? 'text-lg' : 'text-xl'

  return (
    <div className="inline-flex items-center gap-2.5 select-none">
      <div
        className={`flex ${boxSize} shrink-0 items-center justify-center rounded-xl border-[1.5px] border-[#171717] bg-[#C8FF3B]`}
      >
        <svg
          viewBox="0 0 24 24"
          className="h-4.5 w-4.5 text-[#171717]"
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
      {!collapsed && (
        <span
          className={`font-display ${textSize} font-bold tracking-tight ${
            dark ? 'text-white' : 'text-[#171717]'
          }`}
        >
          ProofNest
        </span>
      )}
    </div>
  )
}

export function ProductVaultIllustration() {
  return (
    <svg
      viewBox="0 0 220 170"
      className="h-36 w-48 shrink-0 select-none sm:h-40 sm:w-52"
      fill="none"
      aria-hidden="true"
    >
      <circle cx="118" cy="84" r="68" fill="#E9FF9E" opacity="0.55" />
      <path d="M22 72h26M14 96h22M176 52h22" stroke="#D8E5B8" strokeWidth="3" strokeLinecap="round" />
      {/* Isometric product box */}
      <path
        d="M52 60 108 38 164 60 164 122 108 144 52 122Z"
        fill="#FFFFFF"
        stroke="#171717"
        strokeWidth="2.4"
        strokeLinejoin="round"
      />
      <path d="M52 60 108 82 164 60" stroke="#171717" strokeWidth="2.4" strokeLinejoin="round" />
      <path d="M108 82v62" stroke="#171717" strokeWidth="2.4" />
      <path d="m78 49 56 22" stroke="#171717" strokeWidth="2.2" strokeLinecap="round" />
      <path d="m108 82 56-22v62l-56 22Z" fill="#ECEDE8" opacity="0.7" />
      {/* Protective warranty shield */}
      <path
        d="M154 78c13 5 24 6 24 6v21c0 17-10.5 29-24 35-13.5-6-24-18-24-35V84s11-1 24-6Z"
        fill="#C8FF3B"
        stroke="#171717"
        strokeWidth="2.4"
        strokeLinejoin="round"
      />
      <path
        d="m145 109 6.5 6.5L164 102"
        stroke="#171717"
        strokeWidth="2.8"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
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
