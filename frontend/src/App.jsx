import { useEffect, useState } from 'react'
import {
  ArrowRight,
  Bell,
  CheckCircle2,
  FileText,
  Menu,
  Package,
  ShieldCheck,
  Sparkles,
  Wrench,
  X,
} from 'lucide-react'

import { authApi } from './api/client'
import Login from './pages/Login'
import Signup from './pages/Signup'
import Dashboard from './pages/Dashboard'
import OfflineBanner from './components/OfflineBanner'
import { HeroVaultIllustration, ProofNestLogo } from './components/ProofNestLogo'
import { useNetworkStatus } from './hooks/useNetworkStatus'
import { initNativeShell, isCapacitorNative } from './utils/platform'

function App() {
  const [menuOpen, setMenuOpen] = useState(false)
  const [user, setUser] = useState(null)
  const [authChecked, setAuthChecked] = useState(false)
  const { isOnline } = useNetworkStatus()

  const [currentPage, setCurrentPage] = useState(
    () => localStorage.getItem('proofnest_currentPage') || (isCapacitorNative() ? 'login' : 'home')
  )

  const handleNavigate = (page) => {
    localStorage.setItem('proofnest_currentPage', page)
    setCurrentPage(page)
    setMenuOpen(false)
    window.scrollTo({ top: 0, behavior: 'smooth' })
  }

  useEffect(() => {
    const cleanup = initNativeShell({
      onBackPress: () => {
        if (menuOpen) {
          setMenuOpen(false)
          return true
        }
        if (currentPage === 'signup') {
          handleNavigate('login')
          return true
        }
        if (currentPage === 'login' && !isCapacitorNative()) {
          handleNavigate('home')
          return true
        }
        return false
      },
      onDeepLink: (url) => {
        const lower = String(url || '').toLowerCase()
        if (lower.includes('products')) {
          localStorage.setItem('proofnest_activeTab', 'My Products')
        } else if (lower.includes('vault') || lower.includes('documents')) {
          localStorage.setItem('proofnest_activeTab', 'Documents')
        } else if (lower.includes('repairs')) {
          localStorage.setItem('proofnest_activeTab', 'Repair History')
        } else if (lower.includes('alerts') || lower.includes('warranty')) {
          localStorage.setItem('proofnest_activeTab', 'Warranty Alerts')
        } else if (lower.includes('assistant')) {
          localStorage.setItem('proofnest_activeTab', 'AI Assistant')
        }
        if (user) {
          handleNavigate('dashboard')
        }
      },
    })
    return cleanup
  }, [currentPage, menuOpen, user])

  useEffect(() => {
    let cancelled = false
    authApi
      .me()
      .then((data) => {
        if (cancelled) return
        if (data && data.user) {
          setUser(data.user)
          if (isCapacitorNative() && currentPage === 'login') {
            handleNavigate('dashboard')
          }
        } else {
          setUser(null)
          if (currentPage === 'dashboard') {
            handleNavigate('login')
          }
        }
      })
      .catch(() => {
        if (cancelled) return
        setUser(null)
        if (currentPage === 'dashboard') {
          handleNavigate('login')
        }
      })
      .finally(() => {
        if (!cancelled) setAuthChecked(true)
      })
    return () => {
      cancelled = true
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  const handleAuthSuccess = (authenticatedUser) => {
    setUser(authenticatedUser)
    handleNavigate('dashboard')
  }

  const handleLogout = async () => {
    try {
      await authApi.logout()
    } catch {
      // Clear local session state even if network fails
    }
    setUser(null)
    handleNavigate('login')
  }

  if (currentPage === 'login') {
    return (
      <>
        <OfflineBanner isOnline={isOnline} />
        <Login onNavigate={handleNavigate} onAuthSuccess={handleAuthSuccess} />
      </>
    )
  }

  if (currentPage === 'signup') {
    return (
      <>
        <OfflineBanner isOnline={isOnline} />
        <Signup onNavigate={handleNavigate} onAuthSuccess={handleAuthSuccess} />
      </>
    )
  }

  if (currentPage === 'dashboard') {
    if (!authChecked) {
      return (
        <div className="flex min-h-screen items-center justify-center bg-[#F7F7F2] px-5">
          <div className="pn-card px-6 py-4 text-sm font-bold text-[#171717]">
            Loading your ProofNest workspace...
          </div>
        </div>
      )
    }
    if (!user) {
      return (
        <>
          <OfflineBanner isOnline={isOnline} />
          <Login onNavigate={handleNavigate} onAuthSuccess={handleAuthSuccess} />
        </>
      )
    }
    return (
      <>
        <OfflineBanner isOnline={isOnline} />
        <Dashboard user={user} onLogout={handleLogout} isOnline={isOnline} />
      </>
    )
  }

  const primaryCtaAction = () => handleNavigate(user ? 'dashboard' : 'signup')

  return (
    <div className="min-h-screen bg-[#F7F7F2] text-[#171717]">
      <OfflineBanner isOnline={isOnline} />
      {/* NAVBAR */}
      <header className="sticky top-0 z-40 border-b-2 border-[#171717] bg-[#F7F7F2]/95 backdrop-blur-sm">
        <div className="mx-auto flex max-w-7xl items-center justify-between px-5 py-4 md:px-8">
          <button
            type="button"
            onClick={() => handleNavigate('home')}
            className="text-left"
            aria-label="ProofNest Home"
          >
            <ProofNestLogo />
          </button>

          <nav className="hidden items-center gap-7 text-sm font-semibold md:flex">
            <a href="#features" className="hover:underline">
              Features
            </a>
            <a href="#ai-assistant" className="hover:underline">
              AI Assistant
            </a>
            <a href="#warranty" className="hover:underline">
              Warranty Protection
            </a>
            <a href="#documents" className="hover:underline">
              Documents
            </a>
          </nav>

          <div className="hidden items-center gap-3 md:flex">
            {user ? (
              <button
                type="button"
                onClick={() => handleNavigate('dashboard')}
                className="pn-btn-lime rounded-xl px-5 py-2.5 text-sm"
              >
                Open Dashboard
              </button>
            ) : (
              <>
                <button
                  type="button"
                  onClick={() => handleNavigate('login')}
                  className="pn-btn-outline rounded-xl px-4 py-2 text-sm"
                >
                  Log In
                </button>
                <button
                  type="button"
                  onClick={() => handleNavigate('signup')}
                  className="pn-btn-lime rounded-xl px-5 py-2 text-sm"
                >
                  Get Started
                </button>
              </>
            )}
          </div>

          <button
            type="button"
            onClick={() => setMenuOpen(!menuOpen)}
            className="rounded-xl border-2 border-[#171717] bg-white p-2 md:hidden"
            aria-label={menuOpen ? 'Close navigation menu' : 'Open navigation menu'}
          >
            {menuOpen ? <X className="h-5 w-5" /> : <Menu className="h-5 w-5" />}
          </button>
        </div>

        {menuOpen && (
          <div className="border-t-2 border-[#171717] bg-white px-5 py-4 md:hidden">
            <div className="flex flex-col gap-3 text-sm font-semibold">
              <a href="#features" onClick={() => setMenuOpen(false)}>
                Features
              </a>
              <a href="#ai-assistant" onClick={() => setMenuOpen(false)}>
                AI Assistant
              </a>
              <a href="#warranty" onClick={() => setMenuOpen(false)}>
                Warranty Protection
              </a>
              <a href="#documents" onClick={() => setMenuOpen(false)}>
                Documents
              </a>
              <div className="mt-2 flex flex-col gap-2 pt-2 border-t border-[#ECEDE8]">
                {user ? (
                  <button
                    type="button"
                    onClick={() => handleNavigate('dashboard')}
                    className="pn-btn-lime rounded-xl px-4 py-2.5 text-sm"
                  >
                    Open Dashboard
                  </button>
                ) : (
                  <>
                    <button
                      type="button"
                      onClick={() => handleNavigate('login')}
                      className="pn-btn-outline rounded-xl px-4 py-2.5 text-sm"
                    >
                      Log In
                    </button>
                    <button
                      type="button"
                      onClick={() => handleNavigate('signup')}
                      className="pn-btn-lime rounded-xl px-4 py-2.5 text-sm"
                    >
                      Get Started
                    </button>
                  </>
                )}
              </div>
            </div>
          </div>
        )}
      </header>

      {/* HERO SECTION */}
      <section className="mx-auto grid max-w-7xl items-center gap-12 px-5 py-14 md:grid-cols-12 md:px-8 md:py-20">
        <div className="md:col-span-7 pn-animate-in">
          <div className="inline-flex items-center gap-2 rounded-full border-2 border-[#171717] bg-[#B8FF3B] px-4 py-1.5 text-xs font-bold uppercase tracking-wider">
            <ShieldCheck className="h-4 w-4" />
            Personal Product Lifecycle Vault
          </div>

          <h1 className="mt-6 font-display text-4xl font-bold leading-[1.05] text-[#171717] sm:text-5xl lg:text-6xl">
            Every product.
            <br />
            Every warranty.
            <br />
            <span className="inline-block rounded-xl bg-[#B8FF3B] px-3 py-0.5 border-2 border-[#171717] mt-1">
              One place.
            </span>
          </h1>

          <p className="mt-6 max-w-xl text-base leading-relaxed text-[#666666] sm:text-lg">
            Take control of everything you own. Organize your purchases, protect your
            warranties and get intelligent product assistance with ProofNest.
          </p>

          <div className="mt-8 flex flex-wrap items-center gap-4">
            <button
              type="button"
              onClick={primaryCtaAction}
              className="pn-btn-lime inline-flex items-center gap-2 rounded-xl px-6 py-3.5 text-base"
            >
              {user ? 'Go to Dashboard' : 'Get Started'}
              <ArrowRight className="h-5 w-5" />
            </button>

            <a
              href="#features"
              className="pn-btn-outline inline-flex items-center gap-2 rounded-xl px-6 py-3.5 text-base"
            >
              Explore Features
            </a>
          </div>

          <div className="mt-8 flex flex-wrap gap-3 text-xs font-semibold text-[#171717]">
            <span className="rounded-lg border border-[#171717] bg-white px-3 py-1.5">
              Manual Product Registry
            </span>
            <span className="rounded-lg border border-[#171717] bg-white px-3 py-1.5">
              GridFS Document Storage
            </span>
            <span className="rounded-lg border border-[#171717] bg-white px-3 py-1.5">
              BYOK OpenRouter AI
            </span>
          </div>
        </div>

        <div className="md:col-span-5">
          <HeroVaultIllustration />
        </div>
      </section>

      {/* FEATURE OVERVIEW GRID */}
      <section id="features" className="mx-auto max-w-7xl px-5 py-14 md:px-8">
        <div className="flex flex-col justify-between gap-4 md:flex-row md:items-end">
          <div>
            <p className="text-xs font-bold uppercase tracking-widest text-[#666666]">
              Platform Overview
            </p>
            <h2 className="mt-2 font-display text-3xl font-bold sm:text-4xl">
              Built for real product ownership.
            </h2>
          </div>
          <p className="max-w-md text-sm text-[#666666]">
            No scattered PDFs, no forgotten expiry dates, and no guesswork when a device
            needs service.
          </p>
        </div>

        <div className="mt-10 grid gap-6 md:grid-cols-12">
          {/* Card 1 - Dark */}
          <div className="pn-card-dark pn-card-hover p-7 md:col-span-7">
            <div className="inline-flex rounded-xl bg-[#B8FF3B] p-3 text-[#171717]">
              <Package className="h-6 w-6" />
            </div>
            <h3 className="mt-5 font-display text-2xl font-bold">
              Structured Product Management
            </h3>
            <p className="mt-3 max-w-xl text-sm leading-relaxed text-white/75">
              Register laptops, appliances, phones, and electronics with purchase dates,
              prices, brands, categories, and warranty durations in seconds.
            </p>
          </div>

          {/* Card 2 - Lime */}
          <div className="pn-card-lime pn-card-hover p-7 md:col-span-5">
            <div className="inline-flex rounded-xl border-2 border-[#171717] bg-white p-3">
              <Sparkles className="h-6 w-6 text-[#171717]" />
            </div>
            <h3 className="mt-5 font-display text-2xl font-bold">
              Grounded AI Assistant
            </h3>
            <p className="mt-3 text-sm leading-relaxed text-[#171717]/80">
              Ask about expiring warranties, total purchase value, or specific devices—answered
              directly from your saved ProofNest portfolio.
            </p>
          </div>

          {/* Card 3 - White */}
          <div className="pn-card pn-card-hover p-7 md:col-span-4">
            <div className="inline-flex rounded-xl border-2 border-[#171717] bg-[#ECEDE8] p-3">
              <Bell className="h-6 w-6" />
            </div>
            <h3 className="mt-5 font-display text-xl font-bold">
              Warranty Alerts
            </h3>
            <p className="mt-2.5 text-sm leading-relaxed text-[#666666]">
              Track active, expiring-soon, and expired warranties using consistent
              Asia/Kolkata calendar calculations.
            </p>
          </div>

          {/* Card 4 - Muted Grey */}
          <div className="pn-card-muted pn-card-hover p-7 md:col-span-4">
            <div className="inline-flex rounded-xl border-2 border-[#171717] bg-white p-3">
              <FileText className="h-6 w-6" />
            </div>
            <h3 className="mt-5 font-display text-xl font-bold">
              Secure Document Vault
            </h3>
            <p className="mt-2.5 text-sm leading-relaxed text-[#666666]">
              Attach PDF and image invoices directly to products and download them anytime
              with strict user-ownership enforcement.
            </p>
          </div>

          {/* Card 5 - White */}
          <div className="pn-card pn-card-hover p-7 md:col-span-4">
            <div className="inline-flex rounded-xl border-2 border-[#171717] bg-[#B8FF3B] p-3">
              <Wrench className="h-6 w-6" />
            </div>
            <h3 className="mt-5 font-display text-xl font-bold">
              Repair & Claim Log
            </h3>
            <p className="mt-2.5 text-sm leading-relaxed text-[#666666]">
              Record service tickets, repair costs, status updates, and claim notes alongside
              each registered item.
            </p>
          </div>
        </div>
      </section>

      {/* DEEP DIVE SECTIONS */}
      <section className="mx-auto max-w-7xl space-y-8 px-5 py-8 md:px-8">
        {/* Product Management & Warranty */}
        <div
          id="warranty"
          className="pn-card grid items-center gap-8 p-7 md:grid-cols-2 md:p-10"
        >
          <div>
            <span className="inline-block rounded-lg border border-[#171717] bg-[#ECEDE8] px-3 py-1 text-xs font-bold uppercase tracking-wider">
              Warranty Protection
            </span>
            <h3 className="mt-4 font-display text-3xl font-bold">
              Know what&apos;s covered before it&apos;s too late.
            </h3>
            <p className="mt-3 text-sm leading-relaxed text-[#666666]">
              ProofNest calculates remaining warranty days accurately, flags products
              expiring within 30 days, and surfaces your closest upcoming deadline right on
              your dashboard.
            </p>
            <ul className="mt-5 space-y-2.5 text-sm font-medium">
              <li className="flex items-center gap-2.5">
                <CheckCircle2 className="h-4 w-4 shrink-0 text-[#171717]" />
                Active, expiring soon, expired, and no-warranty breakdown
              </li>
              <li className="flex items-center gap-2.5">
                <CheckCircle2 className="h-4 w-4 shrink-0 text-[#171717]" />
                Visual warranty timeline across your registered products
              </li>
              <li className="flex items-center gap-2.5">
                <CheckCircle2 className="h-4 w-4 shrink-0 text-[#171717]" />
                In-app milestone reminders (30d, 7d, 3d, 1d, 0d)
              </li>
            </ul>
          </div>

          <div className="pn-card-muted p-6">
            <div className="space-y-3">
              <div className="flex items-center justify-between rounded-xl border-2 border-[#171717] bg-white p-4">
                <div>
                  <p className="font-bold">Active Coverage</p>
                  <p className="text-xs text-[#666666]">More than 30 days remaining</p>
                </div>
                <span className="rounded-full border border-[#171717] bg-[#B8FF3B] px-3 py-1 text-xs font-bold">
                  Active
                </span>
              </div>
              <div className="flex items-center justify-between rounded-xl border-2 border-[#171717] bg-white p-4">
                <div>
                  <p className="font-bold">Expiring Soon</p>
                  <p className="text-xs text-[#666666]">Within the next 30 days</p>
                </div>
                <span className="rounded-full border border-[#171717] bg-amber-200 px-3 py-1 text-xs font-bold">
                  Action Needed
                </span>
              </div>
              <div className="flex items-center justify-between rounded-xl border-2 border-[#171717] bg-[#171717] p-4 text-white">
                <div>
                  <p className="font-bold">Expired</p>
                  <p className="text-xs text-white/70">Historical record preserved</p>
                </div>
                <span className="rounded-full bg-white/15 px-3 py-1 text-xs font-bold">
                  Archived
                </span>
              </div>
            </div>
          </div>
        </div>

        {/* AI Assistant & Document Storage */}
        <div className="grid gap-8 md:grid-cols-2">
          <div id="ai-assistant" className="pn-card-dark p-7 md:p-9">
            <span className="inline-block rounded-lg bg-[#B8FF3B] px-3 py-1 text-xs font-bold uppercase tracking-wider text-[#171717]">
              AI Assistant (BYOK)
            </span>
            <h3 className="mt-4 font-display text-2xl font-bold">
              Ask questions across your entire vault.
            </h3>
            <p className="mt-3 text-sm leading-relaxed text-white/75">
              Connect your own OpenRouter API key in Settings—or rely on ProofNest&apos;s
              deterministic grounded fallback—to query warranties, purchase spending, and
              product details without leaving your workspace.
            </p>
            <button
              type="button"
              onClick={primaryCtaAction}
              className="pn-btn-lime mt-6 inline-flex items-center gap-2 rounded-xl px-5 py-2.5 text-sm"
            >
              Try AI Assistant
              <ArrowRight className="h-4 w-4" />
            </button>
          </div>

          <div id="documents" className="pn-card p-7 md:p-9">
            <span className="inline-block rounded-lg border border-[#171717] bg-[#ECEDE8] px-3 py-1 text-xs font-bold uppercase tracking-wider">
              Document Storage
            </span>
            <h3 className="mt-4 font-display text-2xl font-bold">
              Original invoices, safely attached.
            </h3>
            <p className="mt-3 text-sm leading-relaxed text-[#666666]">
              Upload PDF invoices and receipt images directly to MongoDB GridFS, link them
              to any registered product, and download them whenever you need proof of
              purchase.
            </p>
            <button
              type="button"
              onClick={primaryCtaAction}
              className="pn-btn-dark mt-6 inline-flex items-center gap-2 rounded-xl px-5 py-2.5 text-sm"
            >
              Open Document Vault
              <ArrowRight className="h-4 w-4" />
            </button>
          </div>
        </div>
      </section>

      {/* FINAL CTA */}
      <section className="mx-auto max-w-7xl px-5 py-14 md:px-8">
        <div className="pn-card-lime flex flex-col justify-between gap-6 p-8 md:flex-row md:items-center md:p-12">
          <div className="max-w-xl">
            <h2 className="font-display text-3xl font-bold sm:text-4xl">
              Ready to organize everything you own?
            </h2>
            <p className="mt-3 text-sm leading-relaxed text-[#171717]/80 sm:text-base">
              Create your private ProofNest vault and keep your products, warranties,
              repairs, and invoices in one place.
            </p>
          </div>
          <div className="flex flex-wrap gap-3">
            <button
              type="button"
              onClick={primaryCtaAction}
              className="pn-btn-dark inline-flex items-center gap-2 rounded-xl px-6 py-3.5 text-base"
            >
              {user ? 'Open Dashboard' : 'Create Free Account'}
              <ArrowRight className="h-5 w-5" />
            </button>
          </div>
        </div>
      </section>

      {/* FOOTER */}
      <footer className="border-t-2 border-[#171717] bg-white">
        <div className="mx-auto flex max-w-7xl flex-col justify-between gap-6 px-5 py-8 sm:flex-row sm:items-center md:px-8">
          <ProofNestLogo size="sm" />
          <div className="flex flex-wrap items-center gap-6 text-sm font-medium text-[#666666]">
            <a href="#features" className="hover:text-[#171717]">
              Features
            </a>
            <a href="#warranty" className="hover:text-[#171717]">
              Warranties
            </a>
            <a href="#ai-assistant" className="hover:text-[#171717]">
              AI Assistant
            </a>
            <button
              type="button"
              onClick={() => handleNavigate(user ? 'dashboard' : 'login')}
              className="font-semibold text-[#171717] hover:underline"
            >
              {user ? 'Dashboard' : 'Log In'}
            </button>
          </div>
        </div>
      </footer>
    </div>
  )
}

export default App
