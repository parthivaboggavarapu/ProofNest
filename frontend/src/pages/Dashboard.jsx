
import {
  LayoutDashboard,
  Package,
  Plus,
  Bell,
  Wrench,
  Settings,
  LogOut,
  ShieldCheck,
  Clock,
  ArrowUpRight,
  FileText,
  Menu,
  Sparkles,
} from 'lucide-react'

import { useEffect, useState } from 'react'
import MyProducts from './MyProducts'

const defaultProducts = [
  {
    id: 1,
    name: 'MacBook Air M2',
    brand: 'Apple',
    category: 'Electronics',
    date: 'Purchased: 12 Jan 2026',
    purchaseDate: '2026-01-12',
    warranty: '1 year',
    status: 'Active',
    color: 'bg-blue-50 text-blue-700',
  },
  {
    id: 2,
    name: 'Samsung Galaxy S24',
    brand: 'Samsung',
    category: 'Smartphone',
    date: 'Purchased: 05 Feb 2026',
    purchaseDate: '2026-02-05',
    warranty: '1 year',
    status: 'Active',
    color: 'bg-emerald-50 text-emerald-700',
  },
  {
    id: 3,
    name: 'Sony Headphones',
    brand: 'Sony',
    category: 'Accessories',
    date: 'Purchased: 20 Mar 2026',
    purchaseDate: '2026-03-20',
    warranty: '1 year',
    status: 'Expiring Soon',
    color: 'bg-orange-50 text-orange-700',
  },
]

function Dashboard({ onNavigate }) {
  const [sidebarOpen, setSidebarOpen] = useState(false)
  const [activePage, setActivePage] = useState('Dashboard')

  // Load saved products when Dashboard opens
  const [products, setProducts] = useState(() => {
    try {
      const savedProducts = localStorage.getItem('proofnest_products')

      return savedProducts
        ? JSON.parse(savedProducts)
        : defaultProducts
    } catch (error) {
      console.error('Unable to load products:', error)
      return defaultProducts
    }
  })

  // Automatically save products whenever products change
  useEffect(() => {
    localStorage.setItem('proofnest_products', JSON.stringify(products))
  }, [products])

  // Add a new product
  const handleAddProduct = (newProduct) => {
    const formattedDate = new Date(
      newProduct.purchaseDate
    ).toLocaleDateString('en-IN', {
      day: '2-digit',
      month: 'short',
      year: 'numeric',
    })

    const productToAdd = {
      ...newProduct,
      id: Date.now(),
      date: `Purchased: ${formattedDate}`,
      status: 'Active',
      color: 'bg-emerald-50 text-emerald-700',
    }

    setProducts((previousProducts) => [
      productToAdd,
      ...previousProducts,
    ])
  }

  const stats = [
    {
      title: 'Total Products',
      value: String(products.length),
      icon: Package,
      color: 'bg-emerald-50 text-emerald-700',
      note: 'Products registered',
    },
    {
      title: 'Active Warranties',
      value: '08',
      icon: ShieldCheck,
      color: 'bg-blue-50 text-blue-700',
      note: 'Currently protected',
    },
    {
      title: 'Expiring Soon',
      value: '03',
      icon: Bell,
      color: 'bg-orange-50 text-orange-700',
      note: 'Within 30 days',
    },
    {
      title: 'Total Repairs',
      value: '04',
      icon: Wrench,
      color: 'bg-purple-50 text-purple-700',
      note: 'Repair records',
    },
  ]

  const menuItems = [
    { name: 'Dashboard', icon: LayoutDashboard },
    { name: 'My Products', icon: Package },
    { name: 'Add Product', icon: Plus },
    { name: 'Warranty Alerts', icon: Bell },
    { name: 'Repair History', icon: Wrench },
    { name: 'AI Assistant', icon: Sparkles },
    { name: 'Settings', icon: Settings },
  ]

  return (
    <div className="flex min-h-screen bg-slate-50 text-slate-800">

      {/* MOBILE OVERLAY */}
      {sidebarOpen && (
        <div
          className="fixed inset-0 z-40 bg-black/40 lg:hidden"
          onClick={() => setSidebarOpen(false)}
        />
      )}

      {/* SIDEBAR */}
      <aside
        className={`fixed inset-y-0 left-0 z-50 flex w-64 flex-col border-r border-slate-200 bg-white transition-transform duration-300 lg:static lg:translate-x-0 ${
          sidebarOpen ? 'translate-x-0' : '-translate-x-full'
        }`}
      >
        <div className="flex items-center gap-3 border-b border-slate-100 px-6 py-6">
          <div className="rounded-xl bg-emerald-900 p-2">
            <ShieldCheck className="h-6 w-6 text-white" />
          </div>
          <span className="text-xl font-extrabold text-emerald-950">
            ProofNest
          </span>
        </div>

        <div className="px-4 py-6">
          <p className="mb-4 px-3 text-xs font-bold uppercase tracking-wider text-slate-400">
            Workspace
          </p>

          <nav className="space-y-2">
            {menuItems.map((item) => {
              const Icon = item.icon

              const isActive =
                activePage === item.name ||
                (item.name === 'Add Product' && activePage === 'My Products')

              return (
                <button
                  key={item.name}
                  onClick={() => {
                    setSidebarOpen(false)

                    if (item.name === 'Dashboard') {
                      setActivePage('Dashboard')
                    } else if (
                      item.name === 'My Products' ||
                      item.name === 'Add Product'
                    ) {
                      setActivePage('My Products')
                    } else {
                      alert(`${item.name} page is coming next!`)
                    }
                  }}
                  className={`flex w-full items-center gap-3 rounded-xl px-4 py-3 text-left text-sm font-semibold transition ${
                    isActive
                      ? 'bg-emerald-900 text-white shadow-md shadow-emerald-900/10'
                      : 'text-slate-600 hover:bg-emerald-50 hover:text-emerald-900'
                  }`}
                >
                  <Icon className="h-5 w-5" />
                  {item.name}
                </button>
              )
            })}
          </nav>
        </div>

        <div className="mt-auto border-t border-slate-100 p-4">
          <button
            onClick={() => onNavigate('home')}
            className="flex w-full items-center gap-3 rounded-xl px-4 py-3 text-sm font-semibold text-slate-600 transition hover:bg-red-50 hover:text-red-600"
          >
            <LogOut className="h-5 w-5" />
            Back to Home
          </button>
        </div>
      </aside>

      {/* MAIN CONTENT */}
      <main className="min-w-0 flex-1">

        {/* TOP BAR */}
        <header className="sticky top-0 z-30 flex items-center justify-between border-b border-slate-200 bg-white/90 px-5 py-4 backdrop-blur-lg md:px-8">
          <div className="flex items-center gap-3">
            <button
              onClick={() => setSidebarOpen(true)}
              className="rounded-lg p-2 hover:bg-slate-100 lg:hidden"
              aria-label="Open sidebar"
            >
              <Menu className="h-6 w-6" />
            </button>

            <div>
              <p className="text-sm text-slate-500">
                Workspace / {activePage}
              </p>
              <h1 className="text-lg font-bold text-emerald-950 md:text-xl">
                {activePage}
              </h1>
            </div>
          </div>

          <div className="flex items-center gap-3">
            <button
              className="relative rounded-xl border border-slate-200 p-2.5 hover:bg-emerald-50"
              aria-label="Notifications"
            >
              <Bell className="h-5 w-5 text-slate-600" />
              <span className="absolute right-2 top-2 h-2 w-2 rounded-full bg-red-500" />
            </button>

            <div className="flex h-10 w-10 items-center justify-center rounded-full bg-emerald-100 font-bold text-emerald-900">
              H
            </div>
          </div>
        </header>

        {/* PAGE CONTENT */}
        {activePage === 'My Products' ? (
          <MyProducts
            products={products}
            onAddProduct={handleAddProduct}
          />
        ) : (

          /* DASHBOARD BODY */
          <div className="mx-auto max-w-7xl space-y-8 p-5 md:p-8">

            {/* WELCOME */}
            <section className="flex flex-col justify-between gap-5 rounded-3xl bg-gradient-to-r from-emerald-950 to-emerald-700 p-7 text-white md:flex-row md:items-center md:p-10">
              <div>
                <div className="mb-3 inline-flex items-center gap-2 rounded-full bg-white/10 px-3 py-1.5 text-xs font-semibold text-emerald-100">
                  <Sparkles className="h-4 w-4" />
                  Your personal product vault
                </div>

                <h2 className="text-3xl font-extrabold md:text-4xl">
                  Welcome back!
                </h2>

                <p className="mt-3 max-w-lg text-sm leading-7 text-emerald-100 md:text-base">
                  Everything you own, organized in one place.
                  Keep track of your products, warranties and important documents.
                </p>
              </div>

              <button
                onClick={() => setActivePage('My Products')}
                className="flex shrink-0 items-center justify-center gap-2 rounded-xl bg-white px-6 py-3.5 font-bold text-emerald-950 transition hover:bg-emerald-50"
              >
                <Plus className="h-5 w-5" />
                Add Product
              </button>
            </section>

            {/* STATISTICS */}
            <section>
              <div className="mb-5">
                <h2 className="text-xl font-bold text-slate-900">
                  Your Overview
                </h2>
                <p className="mt-1 text-sm text-slate-500">
                  A quick look at your registered purchases.
                </p>
              </div>

              <div className="grid gap-5 sm:grid-cols-2 xl:grid-cols-4">
                {stats.map((stat) => {
                  const Icon = stat.icon

                  return (
                    <div
                      key={stat.title}
                      className="rounded-2xl border border-slate-200 bg-white p-6 transition hover:-translate-y-1 hover:shadow-lg"
                    >
                      <div className="flex items-center justify-between">
                        <div className={`rounded-xl p-3 ${stat.color}`}>
                          <Icon className="h-6 w-6" />
                        </div>
                        <ArrowUpRight className="h-5 w-5 text-slate-300" />
                      </div>

                      <p className="mt-5 text-3xl font-extrabold text-slate-900">
                        {stat.value}
                      </p>

                      <h3 className="mt-1 font-semibold text-slate-700">
                        {stat.title}
                      </h3>

                      <p className="mt-2 text-xs text-slate-500">
                        {stat.note}
                      </p>
                    </div>
                  )
                })}
              </div>
            </section>

            {/* PRODUCTS AND ALERTS */}
            <section className="grid gap-6 xl:grid-cols-3">

              {/* RECENT PRODUCTS */}
              <div className="rounded-2xl border border-slate-200 bg-white p-6 xl:col-span-2">
                <div className="flex items-center justify-between">
                  <div>
                    <h2 className="text-lg font-bold text-slate-900">
                      Recent Products
                    </h2>
                    <p className="mt-1 text-sm text-slate-500">
                      Your recently registered items.
                    </p>
                  </div>

                  <button
                    onClick={() => setActivePage('My Products')}
                    className="text-sm font-bold text-emerald-700 hover:text-emerald-900"
                  >
                    View All
                  </button>
                </div>

                <div className="mt-6 space-y-4">
                  {products.slice(0, 3).map((product, index) => (
                    <div
                      key={product.id || `${product.name}-${index}`}
                      className="flex flex-col justify-between gap-4 rounded-xl border border-slate-100 p-4 sm:flex-row sm:items-center"
                    >
                      <div className="flex items-center gap-4">
                        <div className="rounded-xl bg-emerald-50 p-3">
                          <Package className="h-6 w-6 text-emerald-800" />
                        </div>

                        <div>
                          <h3 className="font-bold text-slate-800">
                            {product.name}
                          </h3>
                          <p className="mt-1 text-xs text-slate-500">
                            {product.category} · {product.date}
                          </p>
                        </div>
                      </div>

                      <span
                        className={`w-fit rounded-full px-3 py-1.5 text-xs font-bold ${
                          product.color || 'bg-emerald-50 text-emerald-700'
                        }`}
                      >
                        {product.status || 'Active'}
                      </span>
                    </div>
                  ))}
                </div>
              </div>

              {/* WARRANTY ALERTS */}
              <div className="rounded-2xl border border-slate-200 bg-white p-6">
                <div className="flex items-center gap-3">
                  <div className="rounded-xl bg-orange-50 p-3">
                    <Bell className="h-6 w-6 text-orange-600" />
                  </div>

                  <div>
                    <h2 className="font-bold text-slate-900">
                      Warranty Alerts
                    </h2>
                    <p className="text-xs text-slate-500">
                      Upcoming deadlines
                    </p>
                  </div>
                </div>

                <div className="mt-6 rounded-xl border border-orange-100 bg-orange-50/70 p-4">
                  <p className="text-sm font-bold text-slate-800">
                    Sony Headphones
                  </p>
                  <p className="mt-2 text-xs text-slate-600">
                    Warranty expires in 15 days.
                  </p>

                  <div className="mt-4 flex items-center gap-2 text-xs font-bold text-orange-700">
                    <Clock className="h-4 w-4" />
                    Action needed soon
                  </div>
                </div>

                <div className="mt-4 rounded-xl border border-slate-100 p-4">
                  <p className="text-sm font-bold text-slate-800">
                    Samsung Monitor
                  </p>
                  <p className="mt-2 text-xs text-slate-500">
                    Warranty expires in 28 days.
                  </p>
                </div>

                <button
                  onClick={() => alert('Warranty Alerts page is coming next!')}
                  className="mt-5 w-full rounded-xl border border-emerald-200 py-3 text-sm font-bold text-emerald-800 transition hover:bg-emerald-50"
                >
                  View All Alerts
                </button>
              </div>
            </section>

            {/* QUICK ACTIONS */}
            <section className="rounded-2xl border border-slate-200 bg-white p-6">
              <h2 className="text-lg font-bold text-slate-900">
                Quick Actions
              </h2>
              <p className="mt-1 text-sm text-slate-500">
                Get things done faster.
              </p>

              <div className="mt-5 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
                <button
                  onClick={() => setActivePage('My Products')}
                  className="flex items-center gap-3 rounded-xl border border-slate-200 p-4 text-left transition hover:border-emerald-300 hover:bg-emerald-50"
                >
                  <Plus className="h-6 w-6 text-emerald-700" />
                  <span className="font-semibold">Add New Product</span>
                </button>

                <button
                  onClick={() => setActivePage('My Products')}
                  className="flex items-center gap-3 rounded-xl border border-slate-200 p-4 text-left transition hover:border-emerald-300 hover:bg-emerald-50"
                >
                  <FileText className="h-6 w-6 text-emerald-700" />
                  <span className="font-semibold">Upload Invoice</span>
                </button>

                <button
                  onClick={() => alert('AI Assistant page is coming next!')}
                  className="flex items-center gap-3 rounded-xl border border-slate-200 p-4 text-left transition hover:border-emerald-300 hover:bg-emerald-50"
                >
                  <Sparkles className="h-6 w-6 text-emerald-700" />
                  <span className="font-semibold">Ask AI Assistant</span>
                </button>
              </div>
            </section>

            <footer className="pb-4 text-center text-xs text-slate-400">
              © 2026 ProofNest. Every Purchase, Safely Organized.
            </footer>
          </div>
        )}
      </main>
    </div>
  )
}

export default Dashboard

