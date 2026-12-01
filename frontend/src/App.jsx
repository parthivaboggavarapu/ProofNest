
import { useEffect, useState } from 'react'
import {
  ShieldCheck,
  Package,
  FileText,
  Bell,
  ArrowRight,
  Menu,
  X,
  CheckCircle2,
  Sparkles,
  Clock,
  Wrench,
  Moon,
  Sun,
} from 'lucide-react'

import { authApi } from './api/client'
import Login from './pages/Login'
import Signup from './pages/Signup'
import Dashboard from './pages/Dashboard'
import './App.css'

function App() {
  const [menuOpen, setMenuOpen] = useState(false)
  const [user, setUser] = useState(null)
  const [authChecked, setAuthChecked] = useState(false)

  // Remember the last visited page
  const [currentPage, setCurrentPage] = useState(
    () => localStorage.getItem('proofnest_currentPage') || 'home'
  )

  // Remember the selected theme
  const [isDark, setIsDark] = useState(
    () => localStorage.getItem('proofnest_theme') === 'dark'
  )

  // Save page navigation
  const handleNavigate = (page) => {
    localStorage.setItem('proofnest_currentPage', page)
    setCurrentPage(page)
  }

  useEffect(() => {
    let cancelled = false
    authApi
      .me()
      .then((data) => {
        if (cancelled) return
        if (data && data.user) {
          setUser(data.user)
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

  // Switch between Light and Dark themes
  const toggleTheme = () => {
    const newTheme = !isDark
    setIsDark(newTheme)
    localStorage.setItem(
      'proofnest_theme',
      newTheme ? 'dark' : 'light'
    )
  }

  const features = [
    {
      icon: Package,
      title: 'All Products in One Place',
      description:
        'Keep all your purchases organized in one simple, secure dashboard.',
    },
    {
      icon: FileText,
      title: 'Digital Receipts',
      description:
        'Store invoices and important purchase documents without the paperwork.',
    },
    {
      icon: Bell,
      title: 'Warranty Reminders',
      description:
        'Never miss a warranty deadline with timely reminders and alerts.',
    },
    {
      icon: Wrench,
      title: 'Repair History',
      description:
        'Track repairs, service records and product maintenance effortlessly.',
    },
  ]

  // Shared theme information for other pages
  const themeProps = {
    isDark,
    toggleTheme,
  }

  // PAGE NAVIGATION
  if (currentPage === 'login') {
    return (
      <Login
        onNavigate={handleNavigate}
        onAuthSuccess={handleAuthSuccess}
        {...themeProps}
      />
    )
  }

  if (currentPage === 'signup') {
    return (
      <Signup
        onNavigate={handleNavigate}
        onAuthSuccess={handleAuthSuccess}
        {...themeProps}
      />
    )
  }

  if (currentPage === 'dashboard') {
    if (!authChecked) {
      return (
        <div className="flex min-h-screen items-center justify-center bg-slate-50 text-slate-600">
          Loading your ProofNest workspace...
        </div>
      )
    }
    if (!user) {
      return (
        <Login
          onNavigate={handleNavigate}
          onAuthSuccess={handleAuthSuccess}
          {...themeProps}
        />
      )
    }
    return (
      <Dashboard
        user={user}
        onNavigate={handleNavigate}
        onLogout={handleLogout}
        {...themeProps}
      />
    )
  }

  return (
    <div
      className={`proofnest-app min-h-screen ${
        isDark ? 'dark-theme' : 'light-theme'
      }`}
      data-theme={isDark ? 'dark' : 'light'}
    >

      {/* NAVBAR */}
      <nav className="sticky top-0 z-50 border-b border-slate-200 bg-white/90 backdrop-blur-lg">
        <div className="mx-auto flex max-w-7xl items-center justify-between px-6 py-4">

          <a href="#home" className="flex items-center gap-2">
            <div className="rounded-xl bg-emerald-900 p-2">
              <ShieldCheck className="h-6 w-6 text-white" />
            </div>
            <span className="text-2xl font-extrabold tracking-tight text-emerald-950">
              ProofNest
            </span>
          </a>

          <div className="hidden items-center gap-8 md:flex">
            <a href="#home" className="text-sm font-medium hover:text-emerald-700">
              Home
            </a>
            <a href="#features" className="text-sm font-medium hover:text-emerald-700">
              Features
            </a>
            <a href="#about" className="text-sm font-medium hover:text-emerald-700">
              About
            </a>
          </div>

          <div className="hidden items-center gap-3 md:flex">

            {/* THEME TOGGLE */}
            <button
              onClick={toggleTheme}
              className="rounded-xl border border-slate-200 p-2.5 transition hover:bg-slate-100"
              aria-label={isDark ? 'Switch to light theme' : 'Switch to dark theme'}
              title={isDark ? 'Switch to Light Mode' : 'Switch to Dark Mode'}
            >
              {isDark ? (
                <Sun className="h-5 w-5 text-amber-400" />
              ) : (
                <Moon className="h-5 w-5 text-slate-700" />
              )}
            </button>

            <button
              onClick={() => handleNavigate('login')}
              className="rounded-xl px-5 py-2.5 font-semibold text-emerald-900 hover:bg-emerald-50"
            >
              Log In
            </button>

            <button
              onClick={() => handleNavigate('signup')}
              className="rounded-xl bg-emerald-900 px-5 py-2.5 font-semibold text-white transition hover:bg-emerald-700"
            >
              Get Started
            </button>
          </div>

          {/* MOBILE MENU BUTTON */}
          <div className="flex items-center gap-3 md:hidden">

            <button
              onClick={toggleTheme}
              className="rounded-xl border border-slate-200 p-2"
              aria-label="Toggle theme"
            >
              {isDark ? (
                <Sun className="h-5 w-5 text-amber-400" />
              ) : (
                <Moon className="h-5 w-5" />
              )}
            </button>

            <button
              onClick={() => setMenuOpen(!menuOpen)}
              aria-label="Toggle menu"
            >
              {menuOpen ? <X /> : <Menu />}
            </button>

          </div>
        </div>

        {menuOpen && (
          <div className="flex flex-col gap-4 border-t border-slate-100 bg-white px-6 py-5 md:hidden">

            <a href="#home" onClick={() => setMenuOpen(false)}>
              Home
            </a>

            <a href="#features" onClick={() => setMenuOpen(false)}>
              Features
            </a>

            <a href="#about" onClick={() => setMenuOpen(false)}>
              About
            </a>

            <button
              onClick={() => {
                handleNavigate('login')
                setMenuOpen(false)
              }}
              className="rounded-xl border border-emerald-900 px-5 py-3 text-emerald-900"
            >
              Log In
            </button>

            <button
              onClick={() => {
                handleNavigate('signup')
                setMenuOpen(false)
              }}
              className="rounded-xl bg-emerald-900 px-5 py-3 text-white"
            >
              Get Started
            </button>

          </div>
        )}
      </nav>

      {/* HERO */}
      <section id="home" className="relative overflow-hidden">

        <div className="absolute -right-32 -top-32 h-96 w-96 rounded-full bg-emerald-100 blur-3xl" />

        <div className="absolute -bottom-32 -left-32 h-96 w-96 rounded-full bg-green-100 blur-3xl" />

        <div className="relative mx-auto grid max-w-7xl items-center gap-16 px-6 py-24 md:grid-cols-2 md:py-32">

          <div>

            <div className="mb-7 inline-flex items-center gap-2 rounded-full border border-emerald-200 bg-emerald-50 px-4 py-2 text-sm font-semibold text-emerald-800">
              <Sparkles className="h-4 w-4" />
              Your personal product vault
            </div>

            <h1 className="text-5xl font-extrabold leading-tight tracking-tight text-emerald-950 md:text-6xl">
              Every Purchase,
              <span className="block text-emerald-600">
                Safely Organized.
              </span>
            </h1>

            <p className="mt-7 max-w-xl text-lg leading-8 text-slate-600">
              Your products, invoices and warranties — all in one place.
              Stay organized, protect your purchases and never miss an
              important reminder.
            </p>

            <div className="mt-9 flex flex-wrap gap-4">

              <button
                onClick={() => handleNavigate('signup')}
                className="flex items-center gap-2 rounded-xl bg-emerald-900 px-7 py-4 font-bold text-white shadow-lg shadow-emerald-900/20 transition hover:-translate-y-1 hover:bg-emerald-700"
              >
                Get Started
                <ArrowRight className="h-5 w-5" />
              </button>

              <a
                href="#features"
                className="rounded-xl border border-slate-300 bg-white px-7 py-4 font-bold text-slate-700 transition hover:border-emerald-500 hover:text-emerald-800"
              >
                Explore Features
              </a>

            </div>

            <div className="mt-10 flex flex-wrap gap-6 text-sm text-slate-600">

              <span className="flex items-center gap-2">
                <CheckCircle2 className="h-5 w-5 text-emerald-600" />
                Easy to organize
              </span>

              <span className="flex items-center gap-2">
                <CheckCircle2 className="h-5 w-5 text-emerald-600" />
                All in one place
              </span>

            </div>
          </div>

          {/* DASHBOARD PREVIEW */}
          <div className="relative">

            <div className="rounded-3xl border border-slate-200 bg-white p-6 shadow-2xl shadow-emerald-950/10 md:p-8">

              <div className="flex items-center justify-between">

                <div>
                  <p className="text-sm text-slate-500">Your Overview</p>
                  <h2 className="mt-1 text-2xl font-bold text-emerald-950">
                    Welcome Back!
                  </h2>
                </div>

                <div className="rounded-xl bg-emerald-50 p-3">
                  <Package className="h-7 w-7 text-emerald-700" />
                </div>

              </div>

              <div className="mt-8 grid grid-cols-2 gap-4">

                <div className="rounded-2xl bg-emerald-50 p-5">
                  <Package className="h-6 w-6 text-emerald-700" />

                  <p className="mt-4 text-3xl font-extrabold text-emerald-950">
                    12
                  </p>

                  <p className="mt-1 text-sm text-slate-600">
                    Total Products
                  </p>
                </div>

                <div className="rounded-2xl bg-blue-50 p-5">
                  <ShieldCheck className="h-6 w-6 text-blue-700" />

                  <p className="mt-4 text-3xl font-extrabold text-blue-950">
                    08
                  </p>

                  <p className="mt-1 text-sm text-slate-600">
                    Active Warranties
                  </p>
                </div>

              </div>

              <div className="mt-5 rounded-2xl border border-slate-100 p-5">

                <div className="flex items-center justify-between">
                  <h3 className="font-bold text-slate-800">
                    Upcoming Alerts
                  </h3>

                  <Bell className="h-5 w-5 text-emerald-700" />
                </div>

                <div className="mt-5 flex items-center gap-4">

                  <div className="rounded-xl bg-orange-50 p-3">
                    <Clock className="h-6 w-6 text-orange-600" />
                  </div>

                  <div>
                    <p className="font-semibold">Laptop Warranty</p>
                    <p className="text-sm text-slate-500">
                      Expires in 30 days
                    </p>
                  </div>

                  <span className="ml-auto rounded-full bg-orange-50 px-3 py-1 text-xs font-bold text-orange-700">
                    Soon
                  </span>

                </div>

                <div className="mt-5 flex items-center gap-4">

                  <div className="rounded-xl bg-green-50 p-3">
                    <FileText className="h-6 w-6 text-green-700" />
                  </div>

                  <div>
                    <p className="font-semibold">Invoice Stored</p>
                    <p className="text-sm text-slate-500">
                      Smartphone purchase
                    </p>
                  </div>

                  <CheckCircle2 className="ml-auto h-5 w-5 text-emerald-600" />

                </div>
              </div>
            </div>

            <div className="absolute -bottom-6 -left-6 hidden rounded-2xl border border-emerald-100 bg-white p-4 shadow-xl sm:block">

              <div className="flex items-center gap-3">

                <div className="rounded-xl bg-emerald-100 p-2">
                  <ShieldCheck className="h-6 w-6 text-emerald-800" />
                </div>

                <div>
                  <p className="text-sm font-bold text-emerald-950">
                    Your purchases
                  </p>

                  <p className="text-xs text-slate-500">
                    Protected & Organized
                  </p>
                </div>

              </div>
            </div>

          </div>
        </div>
      </section>

      {/* FEATURES */}
      <section id="features" className="bg-white px-6 py-24">

        <div className="mx-auto max-w-7xl">

          <div className="mx-auto max-w-2xl text-center">

            <p className="font-bold uppercase tracking-widest text-emerald-700">
              Everything in one place
            </p>

            <h2 className="mt-4 text-4xl font-extrabold tracking-tight text-emerald-950">
              Take Control of Your Purchases
            </h2>

            <p className="mt-5 leading-7 text-slate-600">
              No more searching through emails, folders or old receipts.
              ProofNest keeps everything organized and accessible.
            </p>

          </div>

          <div className="mt-16 grid gap-6 sm:grid-cols-2 lg:grid-cols-4">

            {features.map((feature, index) => {
              const Icon = feature.icon

              return (
                <div
                  key={index}
                  className="group rounded-2xl border border-slate-200 bg-white p-7 transition duration-300 hover:-translate-y-2 hover:border-emerald-200 hover:shadow-xl hover:shadow-emerald-900/5"
                >

                  <div className="inline-flex rounded-2xl bg-emerald-50 p-4 transition group-hover:bg-emerald-900">
                    <Icon className="h-7 w-7 text-emerald-800 group-hover:text-white" />
                  </div>

                  <h3 className="mt-6 text-lg font-bold text-emerald-950">
                    {feature.title}
                  </h3>

                  <p className="mt-3 text-sm leading-7 text-slate-600">
                    {feature.description}
                  </p>

                </div>
              )
            })}

          </div>
        </div>
      </section>

      {/* ABOUT / CTA */}
      <section id="about" className="bg-emerald-950 px-6 py-24">

        <div className="mx-auto max-w-4xl text-center">

          <ShieldCheck className="mx-auto h-12 w-12 text-emerald-300" />

          <h2 className="mt-6 text-4xl font-extrabold text-white md:text-5xl">
            Your Purchases Deserve Better.
          </h2>

          <p className="mx-auto mt-6 max-w-2xl leading-8 text-emerald-100/80">
            From the moment you buy a product to the day you need its warranty
            or repair details, ProofNest keeps your important information ready.
          </p>

          <button
            onClick={() => handleNavigate('signup')}
            className="mt-9 inline-flex items-center gap-2 rounded-xl bg-white px-8 py-4 font-bold text-emerald-950 transition hover:-translate-y-1 hover:bg-emerald-50"
          >
            Get Started
            <ArrowRight className="h-5 w-5" />
          </button>

        </div>
      </section>

      {/* FOOTER */}
      <footer className="bg-white px-6 py-8">

        <div className="mx-auto flex max-w-7xl flex-col items-center justify-between gap-4 sm:flex-row">

          <div className="flex items-center gap-2">
            <ShieldCheck className="h-6 w-6 text-emerald-800" />
            <span className="font-extrabold text-emerald-950">
              ProofNest
            </span>
          </div>

          <p className="text-sm text-slate-500">
            © 2026 ProofNest. Every Purchase, Safely Organized.
          </p>

        </div>
      </footer>

    </div>
  )
}

export default App
