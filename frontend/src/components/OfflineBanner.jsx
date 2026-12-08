import { WifiOff } from 'lucide-react'

export default function OfflineBanner({ isOnline }) {
  if (isOnline) return null

  return (
    <div
      role="status"
      aria-live="polite"
      className="flex items-center justify-center gap-2 border-b-2 border-[#171717] bg-amber-200 px-4 py-2 text-xs font-bold text-[#171717]"
    >
      <WifiOff className="h-4 w-4 shrink-0" />
      <span>
        You are offline. Live OCR, document uploads, and database saves require an internet connection.
      </span>
    </div>
  )
}
