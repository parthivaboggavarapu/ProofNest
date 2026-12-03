import { useCallback, useEffect, useMemo, useState } from 'react'
import {
  ArrowUpRight,
  Bell,
  Clock,
  FileText,
  LayoutDashboard,
  LogOut,
  Menu,
  Package,
  Plus,
  Settings,
  ShieldAlert,
  ShieldCheck,
  Sparkles,
  Wrench,
  X,
} from 'lucide-react'

import MyProducts from './MyProducts'
import WarrantyAlertsView from '../components/WarrantyAlertsView'
import DocumentsView from '../components/DocumentsView'
import RepairHistoryView from '../components/RepairHistoryView'
import AiAssistantView from '../components/AiAssistantView'
import SettingsView from '../components/SettingsView'
import { ProofNestLogo } from '../components/ProofNestLogo'
import {
  aiApi,
  documentsApi,
  notificationsApi,
  productsApi,
  repairsApi,
} from '../api/client'
import { IS_OCR_ENABLED } from '../utils/features'
import {
  computeWarrantyOverview,
  evaluateWarrantyStatus,
  toCalendarDateKey,
} from '../utils/warrantyDate'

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
  const purchaseKey = toCalendarDateKey(product.purchaseDate)
  const purchaseLabel = purchaseKey ? `Purchased ${purchaseKey}` : 'Purchase date not set'
  const warrantyInfo = evaluateWarrantyStatus(product)

  let displayStatus = warrantyInfo.label
  if (product.status === 'repair') {
    displayStatus = 'Repair'
  } else if (warrantyInfo.statusKey === 'no_warranty') {
    displayStatus = 'Active'
  }

  return {
    ...product,
    id: product._id,
    productType: product.model || product.productType || '',
    date: purchaseLabel,
    warranty: warrantyInfo.expiryKey ? `Expires ${warrantyInfo.expiryKey}` : '',
    status: displayStatus,
    daysRemaining: warrantyInfo.daysRemaining,
  }
}

function Dashboard({ user, onLogout }) {
  const [sidebarOpen, setSidebarOpen] = useState(false)
  const [activePage, setActivePage] = useState('Dashboard')

  const [rawProducts, setRawProducts] = useState([])
  const [documents, setDocuments] = useState([])
  const [repairs, setRepairs] = useState([])
  const [notifications, setNotifications] = useState([])
  const [unreadCount, setUnreadCount] = useState(0)
  const [unreadOnly, setUnreadOnly] = useState(false)
  const [credentialStatus, setCredentialStatus] = useState({ configured: false })
  const [loading, setLoading] = useState(true)
  const [loadError, setLoadError] = useState('')

  const loadWorkspaceData = useCallback(async (onlyUnread = unreadOnly) => {
    setLoading(true)
    setLoadError('')
    try {
      const [prodRes, docRes, repRes, notifRes, credRes] = await Promise.all([
        productsApi.list(),
        documentsApi.list(),
        repairsApi.list(),
        notificationsApi.list({ unreadOnly: onlyUnread ? 'true' : undefined }),
        aiApi.getOpenRouterStatus().catch(() => ({ configured: false })),
      ])
      setRawProducts(prodRes.products || [])
      setDocuments(docRes.documents || [])
      setRepairs(repRes.repairs || [])
      setNotifications(notifRes.notifications || [])
      setUnreadCount(notifRes.unreadCount || 0)
      setCredentialStatus(credRes || { configured: false })
    } catch (err) {
      setLoadError(err.message || 'Unable to load workspace data.')
    } finally {
      setLoading(false)
    }
  }, [unreadOnly])

  useEffect(() => {
    const timer = setTimeout(() => {
      loadWorkspaceData(unreadOnly)
    }, 0)
    return () => clearTimeout(timer)
  }, [loadWorkspaceData, unreadOnly])

  const products = useMemo(() => rawProducts.map(formatProductForUi), [rawProducts])
  const warrantyOverview = useMemo(() => computeWarrantyOverview(rawProducts), [rawProducts])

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
      if (IS_OCR_ENABLED && docRes?.document?._id) {
        aiApi.extractByDocumentId(docRes.document._id).catch(() => {})
      }
    }

    await loadWorkspaceData(unreadOnly)
  }

  const handleEditProduct = async (productId, updates) => {
    await productsApi.update(productId, updates)
    await loadWorkspaceData(unreadOnly)
  }

  const handleDeleteProduct = async (productId) => {
    await productsApi.remove(productId)
    await loadWorkspaceData(unreadOnly)
  }

  const handleUploadDocument = async (formData) => {
    await documentsApi.upload(formData)
    await loadWorkspaceData(unreadOnly)
  }

  const handleDeleteDocument = async (documentId) => {
    await documentsApi.remove(documentId)
    await loadWorkspaceData(unreadOnly)
  }

  const handleMarkRead = async (notificationId) => {
    await notificationsApi.markRead(notificationId)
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

  const handleUpdateRepairStatus = async (repairId, status) => {
    await repairsApi.update(repairId, { status })
    await loadWorkspaceData(unreadOnly)
  }

  const handleDeleteRepair = async (repairId) => {
    await repairsApi.remove(repairId)
    await loadWorkspaceData(unreadOnly)
  }

  const navItems = [
    { name: 'Dashboard', icon: LayoutDashboard },
    { name: 'My Products', icon: Package },
    { name: 'Warranty Alerts', icon: Bell, badge: unreadCount },
    { name: 'Documents', icon: FileText },
    { name: 'Repair History', icon: Wrench },
    { name: 'AI Assistant', icon: Sparkles },
    { name: 'Settings', icon: Settings },
  ]

  const firstName = user?.name ? user.name.split(' ')[0] : 'there'

  return (
    <div className="flex min-h-screen bg-[#F7F7F2] text-[#171717]">
      {/* MOBILE OVERLAY */}
      {sidebarOpen && (
        <div
          onClick={() => setSidebarOpen(false)}
          className="fixed inset-0 z-40 bg-black/45 md:hidden"
          aria-hidden="true"
        />
      )}

      {/* SIDEBAR */}
      <aside
        className={`fixed inset-y-0 left-0 z-50 flex w-72 flex-col justify-between border-r-2 border-[#171717] bg-[#171717] p-6 text-white transition-transform duration-200 md:static md:translate-x-0 ${
          sidebarOpen ? 'translate-x-0' : '-translate-x-full'
        }`}
      >
        <div>
          <div className="flex items-center justify-between pb-8">
            <ProofNestLogo dark size="sm" />
            <button
              type="button"
              onClick={() => setSidebarOpen(false)}
              className="rounded-lg border border-white/20 p-1.5 text-white md:hidden"
              aria-label="Close sidebar"
            >
              <X className="h-4 w-4" />
            </button>
          </div>

          <nav className="space-y-1.5" aria-label="Workspace navigation">
            {navItems.map((item) => {
              const Icon = item.icon
              const isActive = activePage === item.name
              return (
                <button
                  key={item.name}
                  type="button"
                  onClick={() => {
                    setActivePage(item.name)
                    setSidebarOpen(false)
                  }}
                  className={`flex w-full items-center justify-between rounded-xl px-4 py-3 text-left text-sm font-bold transition ${
                    isActive
                      ? 'bg-[#B8FF3B] text-[#171717] shadow-[2px_2px_0_#FFFFFF]'
                      : 'text-white/80 hover:bg-white/10 hover:text-white'
                  }`}
                >
                  <span className="flex items-center gap-3">
                    <Icon className="h-4 w-4" />
                    {item.name}
                  </span>
                  {item.badge > 0 && (
                    <span
                      className={`rounded-full px-2 py-0.5 text-xs font-bold ${
                        isActive
                          ? 'bg-[#171717] text-[#B8FF3B]'
                          : 'bg-[#B8FF3B] text-[#171717]'
                      }`}
                    >
                      {item.badge}
                    </span>
                  )}
                </button>
              )
            })}
          </nav>
        </div>

        <div className="space-y-4 border-t border-white/15 pt-5">
          <div className="rounded-xl border border-white/15 bg-white/5 p-3.5">
            <p className="truncate text-sm font-bold text-white">{user?.name || 'User'}</p>
            <p className="truncate text-xs text-white/60">{user?.email || ''}</p>
          </div>
          <button
            type="button"
            onClick={onLogout}
            className="flex w-full items-center justify-center gap-2 rounded-xl border border-white/25 px-4 py-2.5 text-xs font-bold text-white transition hover:bg-white/10"
          >
            <LogOut className="h-4 w-4" />
            Log Out
          </button>
        </div>
      </aside>

      {/* MAIN */}
      <div className="flex min-w-0 flex-1 flex-col">
        <header className="sticky top-0 z-30 flex items-center justify-between border-b-2 border-[#171717] bg-[#F7F7F2]/95 px-5 py-4 backdrop-blur-sm md:px-8">
          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={() => setSidebarOpen(true)}
              className="rounded-xl border-2 border-[#171717] bg-white p-2 md:hidden"
              aria-label="Open menu"
            >
              <Menu className="h-5 w-5" />
            </button>
            <h1 className="font-display text-xl font-bold text-[#171717] sm:text-2xl">
              {activePage}
            </h1>
          </div>

          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={() => setActivePage('AI Assistant')}
              className="hidden items-center gap-2 rounded-xl border-2 border-[#171717] bg-white px-3.5 py-2 text-xs font-bold hover:bg-[#ECEDE8] sm:inline-flex"
            >
              <Sparkles className="h-4 w-4" />
              Ask AI
            </button>
            <button
              type="button"
              onClick={() => setActivePage('My Products')}
              className="pn-btn-lime inline-flex items-center gap-1.5 rounded-xl px-4 py-2 text-xs"
            >
              <Plus className="h-4 w-4" />
              Add Product
            </button>
          </div>
        </header>

        {loadError && (
          <div className="mx-5 mt-5 rounded-xl border-2 border-[#171717] bg-red-50 p-4 text-sm font-medium text-red-800 md:mx-8">
            {loadError}
          </div>
        )}

        <main className="flex-1">
          {activePage === 'My Products' ? (
            <MyProducts
              products={products}
              documents={documents}
              repairs={repairs}
              onAddProduct={handleAddProduct}
              onEditProduct={handleEditProduct}
              onDeleteProduct={handleDeleteProduct}
              onDeleteDocument={handleDeleteDocument}
              onOpenAiAssistant={() => setActivePage('AI Assistant')}
            />
          ) : activePage === 'Warranty Alerts' ? (
            <WarrantyAlertsView
              notifications={notifications}
              products={rawProducts}
              unreadCount={unreadCount}
              unreadOnly={unreadOnly}
              onToggleUnreadOnly={setUnreadOnly}
              onMarkRead={handleMarkRead}
              onMarkAllRead={handleMarkAllRead}
              loading={loading}
            />
          ) : activePage === 'Documents' ? (
            <DocumentsView
              documents={documents}
              products={rawProducts}
              onUploadDocument={handleUploadDocument}
              onDeleteDocument={handleDeleteDocument}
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
              onLogout={onLogout}
            />
          ) : (
            /* OVERVIEW DASHBOARD */
            <div className="mx-auto max-w-7xl space-y-6 p-5 md:p-8 pn-animate-in">
              {/* HERO BANNER */}
              <section className="pn-card-dark flex flex-col justify-between gap-6 p-7 md:flex-row md:items-center md:p-9">
                <div>
                  <span className="inline-flex items-center gap-1.5 rounded-full bg-[#B8FF3B] px-3 py-1 text-xs font-bold text-[#171717]">
                    <ShieldCheck className="h-3.5 w-3.5" />
                    Vault Overview
                  </span>
                  <h2 className="mt-4 font-display text-3xl font-bold text-white sm:text-4xl">
                    Welcome back, {firstName}.
                  </h2>
                  <p className="mt-2 max-w-xl text-sm leading-relaxed text-white/75">
                    Track your registered products, monitor upcoming warranty deadlines,
                    and query your vault with the ProofNest AI Assistant.
                  </p>
                </div>

                <div className="flex flex-wrap gap-3">
                  <button
                    type="button"
                    onClick={() => setActivePage('My Products')}
                    className="pn-btn-lime inline-flex items-center gap-2 rounded-xl px-5 py-3 text-sm"
                  >
                    <Plus className="h-4 w-4" />
                    Register Product
                  </button>
                  <button
                    type="button"
                    onClick={() => setActivePage('AI Assistant')}
                    className="inline-flex items-center gap-2 rounded-xl border-2 border-white/30 bg-white/10 px-5 py-3 text-sm font-bold text-white hover:bg-white/20"
                  >
                    <Sparkles className="h-4 w-4 text-[#B8FF3B]" />
                    Open AI Assistant
                  </button>
                </div>
              </section>

              {/* REAL METRICS GRID */}
              <section className="grid gap-4 sm:grid-cols-2 lg:grid-cols-5">
                <div className="pn-card p-5">
                  <p className="text-xs font-bold uppercase tracking-wider text-[#666666]">
                    Total Products
                  </p>
                  <p className="mt-2 font-display text-3xl font-bold">
                    {rawProducts.length}
                  </p>
                  <p className="mt-1 text-xs text-[#666666]">Registered in vault</p>
                </div>

                <div className="pn-card-lime p-5">
                  <div className="flex items-center justify-between text-xs font-bold uppercase tracking-wider">
                    <span>Active Warranties</span>
                    <ShieldCheck className="h-4 w-4" />
                  </div>
                  <p className="mt-2 font-display text-3xl font-bold">
                    {warrantyOverview.active}
                  </p>
                  <p className="mt-1 text-xs text-[#171717]/75">Currently covered</p>
                </div>

                <div className="pn-card p-5">
                  <div className="flex items-center justify-between text-xs font-bold uppercase tracking-wider text-[#666666]">
                    <span>Expiring Soon</span>
                    <ShieldAlert className="h-4 w-4 text-amber-600" />
                  </div>
                  <p className="mt-2 font-display text-3xl font-bold">
                    {warrantyOverview.expiringSoon}
                  </p>
                  <p className="mt-1 text-xs text-[#666666]">Within 30 days</p>
                </div>

                <div className="pn-card-muted p-5">
                  <p className="text-xs font-bold uppercase tracking-wider text-[#666666]">
                    Expired
                  </p>
                  <p className="mt-2 font-display text-3xl font-bold">
                    {warrantyOverview.expired}
                  </p>
                  <p className="mt-1 text-xs text-[#666666]">Past expiry date</p>
                </div>

                <div className="pn-card p-5">
                  <div className="flex items-center justify-between text-xs font-bold uppercase tracking-wider text-[#666666]">
                    <span>Closest Expiry</span>
                    <Clock className="h-4 w-4" />
                  </div>
                  {warrantyOverview.closestUpcoming ? (
                    <>
                      <p
                        className="mt-2 truncate font-display text-base font-bold"
                        title={warrantyOverview.closestUpcoming.name}
                      >
                        {warrantyOverview.closestUpcoming.name}
                      </p>
                      <p className="mt-1 text-xs font-semibold text-[#666666]">
                        {warrantyOverview.closestUpcoming.expiryKey} ·{' '}
                        {warrantyOverview.closestUpcoming.daysRemaining}d left
                      </p>
                    </>
                  ) : (
                    <p className="mt-2 text-sm text-[#666666]">No active warranty</p>
                  )}
                </div>
              </section>

              {/* RECENT PRODUCTS & DOCUMENTS */}
              <section className="grid gap-6 lg:grid-cols-12">
                <div className="pn-card p-6 lg:col-span-7">
                  <div className="flex items-center justify-between">
                    <div>
                      <h3 className="font-display text-xl font-bold">Recent Products</h3>
                      <p className="text-xs text-[#666666]">
                        Latest items saved to your ProofNest inventory
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => setActivePage('My Products')}
                      className="inline-flex items-center gap-1 text-xs font-bold underline underline-offset-4"
                    >
                      View All <ArrowUpRight className="h-3.5 w-3.5" />
                    </button>
                  </div>

                  <div className="mt-5 space-y-3">
                    {products.length === 0 ? (
                      <div className="rounded-xl border-2 border-dashed border-[#171717] bg-[#F7F7F2] p-8 text-center">
                        <Package className="mx-auto h-10 w-10 text-[#171717]" />
                        <p className="mt-3 font-bold">Your vault is empty</p>
                        <p className="mt-1 text-xs text-[#666666]">
                          Add your first laptop, phone, or appliance to start tracking
                          warranties.
                        </p>
                        <button
                          type="button"
                          onClick={() => setActivePage('My Products')}
                          className="pn-btn-lime mt-4 inline-flex items-center gap-1.5 rounded-xl px-4 py-2 text-xs"
                        >
                          <Plus className="h-3.5 w-3.5" />
                          Add Product
                        </button>
                      </div>
                    ) : (
                      products.slice(0, 4).map((p) => (
                        <div
                          key={p.id}
                          className="flex flex-col justify-between gap-3 rounded-xl border-2 border-[#171717] bg-[#F7F7F2] p-4 sm:flex-row sm:items-center"
                        >
                          <div>
                            <p className="font-bold text-[#171717]">{p.name}</p>
                            <p className="text-xs text-[#666666]">
                              {p.brand || 'Brand not set'} · {p.category} · {p.date}
                            </p>
                          </div>
                          <span className="w-fit rounded-full border border-[#171717] bg-[#B8FF3B] px-3 py-1 text-xs font-bold">
                            {p.status}
                          </span>
                        </div>
                      ))
                    )}
                  </div>
                </div>

                <div className="pn-card p-6 lg:col-span-5">
                  <div className="flex items-center justify-between">
                    <div>
                      <h3 className="font-display text-xl font-bold">Recent Documents</h3>
                      <p className="text-xs text-[#666666]">
                        Stored invoices & warranty files
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => setActivePage('Documents')}
                      className="inline-flex items-center gap-1 text-xs font-bold underline underline-offset-4"
                    >
                      Open Vault <ArrowUpRight className="h-3.5 w-3.5" />
                    </button>
                  </div>

                  <div className="mt-5 space-y-3">
                    {documents.length === 0 ? (
                      <div className="rounded-xl border-2 border-dashed border-[#171717] bg-[#F7F7F2] p-6 text-center">
                        <FileText className="mx-auto h-8 w-8 text-[#171717]" />
                        <p className="mt-2 text-xs font-semibold text-[#666666]">
                          No documents attached yet.
                        </p>
                      </div>
                    ) : (
                      documents.slice(0, 4).map((doc) => (
                        <div
                          key={doc._id}
                          className="flex items-center justify-between gap-3 rounded-xl border-2 border-[#171717] bg-[#F7F7F2] p-3.5"
                        >
                          <div className="min-w-0">
                            <p className="truncate text-sm font-bold">
                              {doc.title || doc.fileName}
                            </p>
                            <p className="text-xs uppercase text-[#666666]">
                              {doc.type || 'document'}
                            </p>
                          </div>
                          <a
                            href={documentsApi.downloadUrl(doc._id)}
                            target="_blank"
                            rel="noreferrer"
                            className="shrink-0 rounded-lg border border-[#171717] bg-white px-2.5 py-1 text-xs font-bold hover:bg-[#B8FF3B]"
                          >
                            View
                          </a>
                        </div>
                      ))
                    )}
                  </div>
                </div>
              </section>
            </div>
          )}
        </main>
      </div>
    </div>
  )
}

export default Dashboard
