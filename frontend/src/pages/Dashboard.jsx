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

import { useCallback, useEffect, useMemo, useState } from 'react'
import MyProducts from './MyProducts'
import WarrantyAlertsView from '../components/WarrantyAlertsView'
import RepairHistoryView from '../components/RepairHistoryView'
import AiAssistantView from '../components/AiAssistantView'
import SettingsView from '../components/SettingsView'
import {
  aiApi,
  documentsApi,
  notificationsApi,
  productsApi,
  repairsApi,
} from '../api/client'

function computeWarrantyExpiry(purchaseDate, warrantyDuration) {
  if (!purchaseDate || !warrantyDuration || warrantyDuration === 'No') {
    return undefined
  }
  const base = new Date(purchaseDate)
  if (Number.isNaN(base.getTime())) return undefined

  const lower = warrantyDuration.toLowerCase().trim()
  const monthsMatch = lower.match(/(\d+)\s*month/)
  const yearsMatch = lower.match(/(\d+)\s*year/)

  if (monthsMatch) {
    base.setMonth(base.getMonth() + Number(monthsMatch[1]))
    return base.toISOString()
  }
  if (yearsMatch) {
    base.setFullYear(base.getFullYear() + Number(yearsMatch[1]))
    return base.toISOString()
  }
  return undefined
}

function formatProductForUi(product) {
  const purchaseLabel = product.purchaseDate
    ? `Purchased: ${new Date(product.purchaseDate).toLocaleDateString('en-IN', {
        day: '2-digit',
        month: 'short',
        year: 'numeric',
      })}`
    : 'Purchase date not added'

  let warrantyLabel = ''
  let daysRemaining = null
  if (product.warrantyExpiry) {
    const diffMs = new Date(product.warrantyExpiry).getTime() - Date.now()
    daysRemaining = Math.ceil(diffMs / 86400000)
    warrantyLabel = `Expires ${new Date(product.warrantyExpiry).toLocaleDateString(
      'en-IN',
      { day: '2-digit', month: 'short', year: 'numeric' }
    )}`
  }

  let displayStatus = 'Active'
  let color = 'bg-emerald-50 text-emerald-700'
  if (product.status === 'repair') {
    displayStatus = 'Repair'
    color = 'bg-purple-50 text-purple-700'
  } else if (product.status === 'expired' || (daysRemaining !== null && daysRemaining < 0)) {
    displayStatus = 'Expired'
    color = 'bg-red-50 text-red-700'
  } else if (daysRemaining !== null && daysRemaining <= 30) {
    displayStatus = 'Expiring Soon'
    color = 'bg-orange-50 text-orange-700'
  }

  return {
    ...product,
    id: product._id,
    productType: product.model || product.productType || '',
    date: purchaseLabel,
    warranty: warrantyLabel,
    status: displayStatus,
    daysRemaining,
    color,
  }
}

function Dashboard({ user, onNavigate, onLogout }) {
  const [sidebarOpen, setSidebarOpen] = useState(false)
  const [activePage, setActivePage] = useState('Dashboard')

  const [rawProducts, setRawProducts] = useState([])
  const [documents, setDocuments] = useState([])
  const [repairs, setRepairs] = useState([])
  const [notifications, setNotifications] = useState([])
  const [unreadCount, setUnreadCount] = useState(0)
  const [unreadOnly, setUnreadOnly] = useState(false)
  const [credentialStatus, setCredentialStatus] = useState({
    configured: false,
    provider: 'openrouter',
    maskedSuffix: null,
  })
  const [loading, setLoading] = useState(true)
  const [errorBanner, setErrorBanner] = useState('')

  const loadWorkspaceData = useCallback(async (filterUnread = unreadOnly) => {
    setLoading(true)
    setErrorBanner('')
    try {
      const [prodRes, docRes, repRes, notifRes, unreadRes, credRes] =
        await Promise.all([
          productsApi.list({ limit: 100 }),
          documentsApi.list({ limit: 100 }),
          repairsApi.list({ limit: 100 }),
          notificationsApi.list({
            limit: 50,
            unreadOnly: filterUnread ? 'true' : undefined,
          }),
          notificationsApi.unreadCount(),
          aiApi.getOpenRouterStatus().catch(() => ({
            configured: false,
            provider: 'openrouter',
            maskedSuffix: null,
          })),
        ])

      setRawProducts(prodRes?.products || [])
      setDocuments(docRes?.documents || [])
      setRepairs(repRes?.repairs || [])
      setNotifications(notifRes?.notifications || [])
      setUnreadCount(unreadRes?.unreadCount || 0)
      setCredentialStatus(credRes)
    } catch (err) {
      setErrorBanner(err.message || 'Unable to load workspace data.')
    } finally {
      setLoading(false)
    }
  }, [unreadOnly])

  useEffect(() => {
    let active = true
    Promise.resolve().then(() => {
      if (active) {
        loadWorkspaceData(unreadOnly)
      }
    })
    return () => {
      active = false
    }
  }, [loadWorkspaceData, unreadOnly])

  const products = useMemo(
    () => rawProducts.map(formatProductForUi),
    [rawProducts]
  )

  const handleAddProduct = async (newProduct, invoiceFile, uploadedDocumentId) => {
    const warrantyExpiry = computeWarrantyExpiry(
      newProduct.purchaseDate,
      newProduct.warranty
    )

    const createdRes = await productsApi.create({
      name: newProduct.name,
      brand: newProduct.brand,
      model: newProduct.productType || '',
      category: newProduct.category,
      purchaseDate: newProduct.purchaseDate || undefined,
      purchasePrice: newProduct.purchasePrice,
      warrantyExpiry,
    })
    const createdProduct = createdRes.product

    if (uploadedDocumentId) {
      await documentsApi.update(uploadedDocumentId, {
        productId: createdProduct._id,
        title: `${createdProduct.name} Invoice`,
        type: 'invoice',
      })
    } else if (invoiceFile) {
      const formData = new FormData()
      formData.append('file', invoiceFile)
      formData.append('title', `${createdProduct.name} Invoice`)
      formData.append('type', 'invoice')
      formData.append('productId', createdProduct._id)
      const docRes = await documentsApi.upload(formData)
      if (docRes?.document?._id) {
        aiApi.extractByDocumentId(docRes.document._id).catch(() => {})
      }
    }

    await loadWorkspaceData(unreadOnly)
  }

  const handleDeleteProduct = async (productId) => {
    await productsApi.remove(productId)
    await loadWorkspaceData(unreadOnly)
  }

  const handleDeleteDocument = async (documentId) => {
    await documentsApi.remove(documentId)
    await loadWorkspaceData(unreadOnly)
  }

  const handleMarkRead = async (id) => {
    await notificationsApi.markRead(id)
    await loadWorkspaceData(unreadOnly)
  }

  const handleMarkAllRead = async () => {
    await notificationsApi.markAllRead()
    await loadWorkspaceData(unreadOnly)
  }

  const handleCreateRepair = async (payload) => {
    await repairsApi.create(payload)
    await loadWorkspaceData(unreadOnly)
  }

  const handleUpdateRepairStatus = async (id, status) => {
    await repairsApi.update(id, { status })
    await loadWorkspaceData(unreadOnly)
  }

  const handleDeleteRepair = async (id) => {
    await repairsApi.remove(id)
    await loadWorkspaceData(unreadOnly)
  }

  const activeWarrantiesCount = products.filter(
    (p) => p.status === 'Active' || p.status === 'Expiring Soon'
  ).length
  const expiringSoonCount = products.filter(
    (p) => p.status === 'Expiring Soon'
  ).length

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
      value: String(activeWarrantiesCount),
      icon: ShieldCheck,
      color: 'bg-blue-50 text-blue-700',
      note: 'Currently protected',
    },
    {
      title: 'Expiring Soon',
      value: String(expiringSoonCount),
      icon: Bell,
      color: 'bg-orange-50 text-orange-700',
      note: 'Within 30 days',
    },
    {
      title: 'Total Repairs',
      value: String(repairs.length),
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

  const userInitial = (user?.name || 'U').trim().charAt(0).toUpperCase()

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
                    if (item.name === 'Add Product') {
                      setActivePage('My Products')
                    } else {
                      setActivePage(item.name)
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
                  {item.name === 'Warranty Alerts' && unreadCount > 0 && (
                    <span className="ml-auto rounded-full bg-orange-500 px-2 py-0.5 text-xs font-bold text-white">
                      {unreadCount}
                    </span>
                  )}
                </button>
              )
            })}
          </nav>
        </div>

        <div className="mt-auto border-t border-slate-100 p-4">
          <button
            onClick={onLogout || (() => onNavigate('home'))}
            className="flex w-full items-center gap-3 rounded-xl px-4 py-3 text-sm font-semibold text-slate-600 transition hover:bg-red-50 hover:text-red-600"
          >
            <LogOut className="h-5 w-5" />
            Log Out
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
              <p className="text-sm text-slate-500">Workspace / {activePage}</p>
              <h1 className="text-lg font-bold text-emerald-950 md:text-xl">
                {activePage}
              </h1>
            </div>
          </div>

          <div className="flex items-center gap-3">
            <button
              onClick={() => setActivePage('Warranty Alerts')}
              className="relative rounded-xl border border-slate-200 p-2.5 hover:bg-emerald-50"
              aria-label="Notifications"
            >
              <Bell className="h-5 w-5 text-slate-600" />
              {unreadCount > 0 && (
                <span className="absolute right-2 top-2 h-2 w-2 rounded-full bg-red-500" />
              )}
            </button>

            <div
              title={user?.name || 'User'}
              className="flex h-10 w-10 items-center justify-center rounded-full bg-emerald-100 font-bold text-emerald-900"
            >
              {userInitial}
            </div>
          </div>
        </header>

        {errorBanner && (
          <div className="mx-auto mt-4 max-w-7xl px-5 md:px-8">
            <div className="rounded-xl border border-red-200 bg-red-50 p-3 text-sm text-red-700">
              {errorBanner}
            </div>
          </div>
        )}

        {/* PAGE CONTENT */}
        {activePage === 'My Products' ? (
          <MyProducts
            products={products}
            documents={documents}
            onAddProduct={handleAddProduct}
            onDeleteProduct={handleDeleteProduct}
            onDeleteDocument={handleDeleteDocument}
          />
        ) : activePage === 'Warranty Alerts' ? (
          <WarrantyAlertsView
            notifications={notifications}
            unreadCount={unreadCount}
            unreadOnly={unreadOnly}
            onToggleUnreadOnly={setUnreadOnly}
            onMarkRead={handleMarkRead}
            onMarkAllRead={handleMarkAllRead}
            loading={loading}
          />
        ) : activePage === 'Repair History' ? (
          <RepairHistoryView
            products={rawProducts}
            repairs={repairs}
            onCreateRepair={handleCreateRepair}
            onUpdateRepairStatus={handleUpdateRepairStatus}
            onDeleteRepair={handleDeleteRepair}
            loading={loading}
          />
        ) : activePage === 'AI Assistant' ? (
          <AiAssistantView
            documents={documents}
            products={rawProducts}
            openRouterConfigured={credentialStatus?.configured}
            onOpenSettings={() => setActivePage('Settings')}
          />
        ) : activePage === 'Settings' ? (
          <SettingsView
            user={user}
            credentialStatus={credentialStatus}
            onCredentialChange={setCredentialStatus}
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
                  Welcome back{user?.name ? `, ${user.name.split(' ')[0]}` : ''}!
                </h2>

                <p className="mt-3 max-w-lg text-sm leading-7 text-emerald-100 md:text-base">
                  Everything you own, organized in one place. Keep track of your
                  products, warranties and important documents.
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
                <h2 className="text-xl font-bold text-slate-900">Your Overview</h2>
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

                      <p className="mt-2 text-xs text-slate-500">{stat.note}</p>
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
                  {products.length === 0 ? (
                    <p className="text-sm text-slate-500">
                      No products registered yet. Click &ldquo;Add Product&rdquo; to get started.
                    </p>
                  ) : (
                    products.slice(0, 3).map((product, index) => (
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
                    ))
                  )}
                </div>
              </div>

              {/* WARRANTY ALERTS */}
              <div className="rounded-2xl border border-slate-200 bg-white p-6">
                <div className="flex items-center gap-3">
                  <div className="rounded-xl bg-orange-50 p-3">
                    <Bell className="h-6 w-6 text-orange-600" />
                  </div>

                  <div>
                    <h2 className="font-bold text-slate-900">Warranty Alerts</h2>
                    <p className="text-xs text-slate-500">Upcoming deadlines</p>
                  </div>
                </div>

                <div className="mt-6 space-y-3">
                  {notifications.length === 0 ? (
                    <p className="rounded-xl border border-slate-100 p-4 text-xs text-slate-500">
                      No warranty reminders yet.
                    </p>
                  ) : (
                    notifications.slice(0, 2).map((n) => (
                      <div
                        key={n._id}
                        className="rounded-xl border border-orange-100 bg-orange-50/70 p-4"
                      >
                        <p className="text-sm font-bold text-slate-800">
                          {n.title}
                        </p>
                        <p className="mt-1 text-xs text-slate-600">{n.message}</p>
                        <div className="mt-3 flex items-center gap-2 text-xs font-bold text-orange-700">
                          <Clock className="h-4 w-4" />
                          {n.isRead ? 'Read' : 'Unread alert'}
                        </div>
                      </div>
                    ))
                  )}
                </div>

                <button
                  onClick={() => setActivePage('Warranty Alerts')}
                  className="mt-5 w-full rounded-xl border border-emerald-200 py-3 text-sm font-bold text-emerald-800 transition hover:bg-emerald-50"
                >
                  View All Alerts
                </button>
              </div>
            </section>

            {/* QUICK ACTIONS */}
            <section className="rounded-2xl border border-slate-200 bg-white p-6">
              <h2 className="text-lg font-bold text-slate-900">Quick Actions</h2>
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
                  onClick={() => setActivePage('AI Assistant')}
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
