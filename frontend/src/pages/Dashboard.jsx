import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import {
  ArrowRight,
  Award,
  Bell,
  Calendar,
  ChevronRight,
  ChevronsLeft,
  ChevronsRight,
  Clock,
  Download,
  FileImage,
  FileText,
  LayoutGrid,
  LogOut,
  Menu,
  Package,
  Plus,
  Search,
  Settings,
  ShieldCheck,
  Smartphone,
  Sparkles,
  Trash2,
  Wrench,
  X,
} from 'lucide-react'

import MyProducts from './MyProducts'
import WarrantyAlertsView from '../components/WarrantyAlertsView'
import DocumentsView from '../components/DocumentsView'
import RepairHistoryView from '../components/RepairHistoryView'
import AiAssistantView from '../components/AiAssistantView'
import SettingsView from '../components/SettingsView'
import {
  ProductVaultIllustration,
  ProofNestLogo,
} from '../components/ProofNestLogo'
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
import { isCapacitorNative, openDocumentDownload } from '../utils/platform'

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

function formatReadableDate(value) {
  if (!value) return 'Purchase date not set'
  const parsed = new Date(value)
  if (Number.isNaN(parsed.getTime())) return 'Purchase date not set'
  return parsed.toLocaleDateString('en-US', {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
  })
}

function formatFileSize(bytes) {
  if (!bytes || typeof bytes !== 'number' || bytes <= 0) return 'Stored'
  if (bytes < 1024) return `${bytes} B`
  if (bytes < 1024 * 1024) return `${Math.round(bytes / 1024)} KB`
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`
}

function formatProductForUi(product) {
  const purchaseKey = toCalendarDateKey(product.purchaseDate)
  const purchaseLabel = purchaseKey
    ? `Purchased: ${formatReadableDate(product.purchaseDate)}`
    : 'Purchase date not set'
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

const PAGE_SUBTITLES = {
  Dashboard: 'Your product vault, warranties and documents in one place.',
  'My Products': 'Search, organize, edit and protect your registered items.',
  'Warranty Alerts': 'Track active coverage, upcoming expirations and reminders.',
  Documents: 'All invoices, receipts and warranty files stored in GridFS.',
  'Repair History': 'Service tickets, warranty claims and repair expenses.',
  'AI Assistant': 'Ask grounded questions across your products, repairs and invoices.',
  Settings: 'Manage your profile, session and OpenRouter BYOK credentials.',
}

function Dashboard({ user, onLogout }) {
  const [sidebarOpen, setSidebarOpen] = useState(false)
  const [sidebarCollapsed, setSidebarCollapsed] = useState(false)
  const [activePage, setActivePage] = useState(() => {
    const seeded = localStorage.getItem('proofnest_activeTab')
    if (seeded) {
      localStorage.removeItem('proofnest_activeTab')
      return seeded
    }
    return 'Dashboard'
  })
  const [autoOpenAddProduct, setAutoOpenAddProduct] = useState(false)
  const [productSearchSeed, setProductSearchSeed] = useState('')
  const [globalQuery, setGlobalQuery] = useState('')
  const [searchOpen, setSearchOpen] = useState(false)
  const searchInputRef = useRef(null)
  const searchBoxRef = useRef(null)

  const [rawProducts, setRawProducts] = useState([])
  const [documents, setDocuments] = useState([])
  const [repairs, setRepairs] = useState([])
  const [notifications, setNotifications] = useState([])
  const [unreadCount, setUnreadCount] = useState(0)
  const [unreadOnly, setUnreadOnly] = useState(false)
  const [credentialStatus, setCredentialStatus] = useState({ configured: false })
  const [loading, setLoading] = useState(true)
  const [loadError, setLoadError] = useState('')

  const loadWorkspaceData = useCallback(
    async (onlyUnread = unreadOnly) => {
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
    },
    [unreadOnly]
  )

  useEffect(() => {
    const timer = setTimeout(() => {
      loadWorkspaceData(unreadOnly)
    }, 0)
    return () => clearTimeout(timer)
  }, [loadWorkspaceData, unreadOnly])

  useEffect(() => {
    const onKeyDown = (e) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault()
        searchInputRef.current?.focus()
        setSearchOpen(true)
      } else if (e.key === 'Escape') {
        setSearchOpen(false)
      }
    }
    const onClickOutside = (e) => {
      if (searchBoxRef.current && !searchBoxRef.current.contains(e.target)) {
        setSearchOpen(false)
      }
    }
    window.addEventListener('keydown', onKeyDown)
    document.addEventListener('mousedown', onClickOutside)
    return () => {
      window.removeEventListener('keydown', onKeyDown)
      document.removeEventListener('mousedown', onClickOutside)
    }
  }, [])

  const products = useMemo(() => rawProducts.map(formatProductForUi), [rawProducts])
  const warrantyOverview = useMemo(
    () => computeWarrantyOverview(rawProducts),
    [rawProducts]
  )

  const spendingAnalytics = useMemo(() => {
    let totalPurchaseValue = 0
    let pricedCount = 0
    let mostExpensive = null
    const byCategory = new Map()

    rawProducts.forEach((p) => {
      const price = typeof p.purchasePrice === 'number' && !Number.isNaN(p.purchasePrice) ? p.purchasePrice : null
      if (price !== null) {
        totalPurchaseValue += price
        pricedCount += 1
        if (!mostExpensive || price > mostExpensive.purchasePrice) {
          mostExpensive = p
        }
        const cat = (p.category || 'Uncategorized').trim() || 'Uncategorized'
        const prev = byCategory.get(cat) || { category: cat, total: 0, count: 0 }
        byCategory.set(cat, { category: cat, total: prev.total + price, count: prev.count + 1 })
      }
    })

    const totalRepairCost = repairs.reduce((sum, r) => sum + Number(r.repairCost || 0), 0)
    const categoryBreakdown = [...byCategory.values()].sort((a, b) => b.total - a.total)

    return {
      totalPurchaseValue,
      pricedCount,
      mostExpensive,
      totalRepairCost,
      categoryBreakdown,
    }
  }, [rawProducts, repairs])

  const searchResults = useMemo(() => {
    const q = globalQuery.trim().toLowerCase()
    if (!q) return { products: [], documents: [] }
    return {
      products: rawProducts
        .filter(
          (p) =>
            (p.name || '').toLowerCase().includes(q) ||
            (p.brand || '').toLowerCase().includes(q) ||
            (p.category || '').toLowerCase().includes(q)
        )
        .slice(0, 4),
      documents: documents
        .filter(
          (d) =>
            (d.title || '').toLowerCase().includes(q) ||
            (d.fileName || '').toLowerCase().includes(q)
        )
        .slice(0, 4),
    }
  }, [globalQuery, rawProducts, documents])

  const openAddProductModal = () => {
    setProductSearchSeed('')
    setAutoOpenAddProduct(true)
    setActivePage('My Products')
    setSidebarOpen(false)
  }

  const handleAddProduct = async (newProduct, invoiceFile, uploadedDocumentId) => {
    const warrantyExpiry = computeWarrantyExpiry(
      newProduct.purchaseDate,
      newProduct.warranty
    )

    const createdRes = await productsApi.create({
      name: newProduct.name,
      brand: newProduct.brand,
      model: newProduct.model || newProduct.productType || '',
      serialNumber: newProduct.serialNumber || '',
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
    { name: 'Dashboard', icon: LayoutGrid },
    { name: 'My Products', icon: Package },
    { name: 'Warranty Alerts', icon: Bell, badge: unreadCount },
    { name: 'Documents', icon: FileText },
    { name: 'Repair History', icon: Wrench },
    { name: 'AI Assistant', icon: Sparkles },
    { name: 'Settings', icon: Settings },
  ]

  const firstName = user?.name ? user.name.split(' ')[0] : 'there'
  const userInitial = (user?.name || 'U').trim().charAt(0).toUpperCase()

  const statusPillClass = (status) => {
    if (status === 'Expired') return 'bg-[#171717] text-white'
    if (status === 'Expiring Soon') return 'bg-amber-200 text-[#171717]'
    return 'bg-[#C8FF3B] text-[#171717]'
  }

  return (
    <div className="flex min-h-screen bg-[#F7F7F2] text-[#171717]">
      {/* MOBILE OVERLAY */}
      {sidebarOpen && (
        <div
          onClick={() => setSidebarOpen(false)}
          className="fixed inset-0 z-40 bg-black/35 md:hidden"
          aria-hidden="true"
        />
      )}

      {/* DARK EDITORIAL SIDEBAR */}
      <aside
        className={`fixed inset-y-0 left-0 z-50 flex flex-col justify-between border-r border-[#1F1F1F] bg-[#111111] text-white transition-all duration-200 md:static md:translate-x-0 ${
          sidebarCollapsed ? 'w-20 p-3.5' : 'w-64 p-5'
        } ${sidebarOpen ? 'translate-x-0' : '-translate-x-full'}`}
      >
        <div>
          <div className="flex items-center justify-between pb-7">
            <button
              type="button"
              onClick={() => setActivePage('Dashboard')}
              className="text-left"
              aria-label="ProofNest Dashboard"
            >
              <ProofNestLogo dark size="sm" collapsed={sidebarCollapsed} />
            </button>

            <button
              type="button"
              onClick={() => setSidebarCollapsed(!sidebarCollapsed)}
              className="hidden rounded-lg border border-white/15 bg-white/5 p-1.5 text-white/70 hover:bg-white/15 hover:text-white md:inline-flex"
              aria-label={sidebarCollapsed ? 'Expand sidebar' : 'Collapse sidebar'}
            >
              {sidebarCollapsed ? (
                <ChevronsRight className="h-4 w-4" />
              ) : (
                <ChevronsLeft className="h-4 w-4" />
              )}
            </button>

            <button
              type="button"
              onClick={() => setSidebarOpen(false)}
              className="rounded-lg border border-white/15 p-1.5 text-white md:hidden"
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
                  title={sidebarCollapsed ? item.name : undefined}
                  onClick={() => {
                    setActivePage(item.name)
                    setSidebarOpen(false)
                  }}
                  className={`flex w-full items-center ${
                    sidebarCollapsed ? 'justify-center px-2' : 'justify-between px-3.5'
                  } rounded-xl py-2.5 text-left text-sm font-semibold transition ${
                    isActive
                      ? 'bg-[#C8FF3B] text-[#171717] font-bold'
                      : 'text-white/80 hover:bg-white/10 hover:text-white'
                  }`}
                >
                  <span className="flex items-center gap-3">
                    <Icon className="h-4 w-4 shrink-0" />
                    {!sidebarCollapsed && <span>{item.name}</span>}
                  </span>
                  {!sidebarCollapsed && item.badge > 0 && (
                    <span
                      className={`rounded-full px-2 py-0.5 text-[11px] font-bold ${
                        isActive
                          ? 'bg-[#171717] text-[#C8FF3B]'
                          : 'bg-[#C8FF3B] text-[#171717]'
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

        {/* DARK PROFILE FOOTER CARD */}
        <div className="border-t border-white/10 pt-4">
          <div
            className={`flex items-center ${
              sidebarCollapsed ? 'justify-center' : 'justify-between gap-2'
            } rounded-xl border border-white/15 bg-white/5 p-2.5`}
          >
            <button
              type="button"
              onClick={() => {
                setActivePage('Settings')
                setSidebarOpen(false)
              }}
              className="flex min-w-0 items-center gap-2.5 text-left"
              title="View Profile & Settings"
            >
              <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-[#C8FF3B] text-xs font-bold text-[#171717]">
                {userInitial}
              </span>
              {!sidebarCollapsed && (
                <div className="min-w-0">
                  <p className="truncate text-xs font-bold text-white">
                    {user?.name || 'User'}
                  </p>
                  <p className="inline-flex items-center gap-1 text-[11px] font-medium text-white/65 hover:text-white">
                    View Profile <ArrowRight className="h-3 w-3" />
                  </p>
                </div>
              )}
            </button>

            {!sidebarCollapsed && (
              <button
                type="button"
                onClick={onLogout}
                className="rounded-lg p-1.5 text-white/60 hover:bg-white/10 hover:text-white"
                aria-label="Log Out"
                title="Log Out"
              >
                <LogOut className="h-4 w-4" />
              </button>
            )}
          </div>
        </div>
      </aside>

      {/* MAIN AREA */}
      <div className="flex min-w-0 flex-1 flex-col">
        {/* TOP HEADER */}
        <header className="sticky top-0 z-30 border-b border-[#E2E4DC] bg-[#F7F7F2]/95 px-5 py-3.5 backdrop-blur-sm md:px-8">
          <div className="mx-auto flex max-w-7xl items-center justify-between gap-4">
            <div className="flex items-center gap-3 min-w-0">
              <button
                type="button"
                onClick={() => setSidebarOpen(true)}
                className="rounded-xl border border-[#E2E4DC] bg-white p-2 md:hidden"
                aria-label="Open menu"
              >
                <Menu className="h-5 w-5" />
              </button>
              <div className="min-w-0">
                <h1 className="truncate font-display text-xl font-bold text-[#171717] sm:text-2xl">
                  {activePage}
                </h1>
                <p className="hidden truncate text-xs text-[#666666] sm:block">
                  {PAGE_SUBTITLES[activePage] || ''}
                </p>
              </div>
            </div>

            <div className="flex items-center gap-2.5 sm:gap-3">
              {/* GLOBAL SEARCH (Ctrl K) */}
              <div ref={searchBoxRef} className="relative hidden md:block">
                <div className="flex items-center gap-2 rounded-xl border border-[#E2E4DC] bg-white px-3 py-2 text-sm focus-within:border-[#171717]">
                  <Search className="h-4 w-4 text-[#666666]" />
                  <input
                    ref={searchInputRef}
                    type="text"
                    value={globalQuery}
                    onFocus={() => setSearchOpen(true)}
                    onChange={(e) => {
                      setGlobalQuery(e.target.value)
                      setSearchOpen(true)
                    }}
                    placeholder="Search products, documents..."
                    aria-label="Search products and documents"
                    className="w-48 bg-transparent text-xs outline-none lg:w-60"
                  />
                  <kbd className="rounded border border-[#E2E4DC] bg-[#F7F7F2] px-1.5 py-0.5 text-[10px] font-semibold text-[#666666]">
                    Ctrl K
                  </kbd>
                </div>

                {searchOpen && globalQuery.trim() !== '' && (
                  <div className="absolute right-0 mt-2 w-80 rounded-2xl border border-[#E2E4DC] bg-white p-3 shadow-lg">
                    {searchResults.products.length === 0 &&
                    searchResults.documents.length === 0 ? (
                      <p className="p-2 text-xs text-[#666666]">
                        No matching products or documents.
                      </p>
                    ) : (
                      <div className="space-y-3">
                        {searchResults.products.length > 0 && (
                          <div>
                            <p className="px-2 text-[10px] font-bold uppercase tracking-wider text-[#666666]">
                              Products
                            </p>
                            <div className="mt-1 space-y-1">
                              {searchResults.products.map((p) => (
                                <button
                                  key={p._id}
                                  type="button"
                                  onClick={() => {
                                    setProductSearchSeed(p.name)
                                    setActivePage('My Products')
                                    setSearchOpen(false)
                                  }}
                                  className="flex w-full items-center justify-between rounded-lg px-2 py-1.5 text-left text-xs font-semibold hover:bg-[#F4F5F0]"
                                >
                                  <span className="truncate">{p.name}</span>
                                  <span className="text-[11px] text-[#666666]">
                                    {p.brand || p.category}
                                  </span>
                                </button>
                              ))}
                            </div>
                          </div>
                        )}
                        {searchResults.documents.length > 0 && (
                          <div>
                            <p className="px-2 text-[10px] font-bold uppercase tracking-wider text-[#666666]">
                              Documents
                            </p>
                            <div className="mt-1 space-y-1">
                              {searchResults.documents.map((d) => (
                                <button
                                  key={d._id}
                                  type="button"
                                  onClick={() => {
                                    setActivePage('Documents')
                                    setSearchOpen(false)
                                  }}
                                  className="flex w-full items-center justify-between rounded-lg px-2 py-1.5 text-left text-xs font-semibold hover:bg-[#F4F5F0]"
                                >
                                  <span className="truncate">{d.title || d.fileName}</span>
                                  <span className="text-[11px] uppercase text-[#666666]">
                                    {d.type}
                                  </span>
                                </button>
                              ))}
                            </div>
                          </div>
                        )}
                      </div>
                    )}
                  </div>
                )}
              </div>

              {/* NOTIFICATION BELL */}
              <button
                type="button"
                onClick={() => setActivePage('Warranty Alerts')}
                className="relative rounded-xl border border-[#E2E4DC] bg-white p-2.5 text-[#171717] transition hover:bg-[#F4F5F0]"
                aria-label="Open Warranty Alerts"
                title="Warranty Alerts"
              >
                <Bell className="h-4 w-4" />
                {unreadCount > 0 && (
                  <span className="absolute right-1.5 top-1.5 h-2 w-2 rounded-full bg-amber-500 ring-2 ring-white" />
                )}
              </button>

              {/* + ADD PRODUCT */}
              <button
                type="button"
                onClick={openAddProductModal}
                className="pn-btn-lime inline-flex items-center gap-1.5 rounded-xl px-4 py-2 text-xs sm:text-sm"
              >
                <Plus className="h-4 w-4" />
                <span>Add Product</span>
              </button>
            </div>
          </div>
        </header>

        {loadError && (
          <div className="mx-auto mt-5 w-full max-w-7xl px-5 md:px-8">
            <div className="rounded-xl border border-red-300 bg-red-50 p-4 text-sm font-medium text-red-800">
              {loadError}
            </div>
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
              onCreateRepair={handleCreateRepair}
              onOpenAiAssistant={() => setActivePage('AI Assistant')}
              autoOpenAdd={autoOpenAddProduct}
              onConsumeAutoOpenAdd={() => setAutoOpenAddProduct(false)}
              initialSearch={productSearchSeed}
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
              onUpdateProductWarranty={handleEditProduct}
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
            /* DASHBOARD BODY MATCHING REFERENCE DESIGN */
            <div className="mx-auto max-w-7xl space-y-6 p-5 md:p-8 pn-animate-in">
              {/* WELCOME HERO CARD */}
              <section className="flex flex-col justify-between gap-6 rounded-2xl border border-[#DDE3D1] bg-gradient-to-br from-white via-[#F9FBF3] to-[#EEFAD6] p-6 shadow-sm md:flex-row md:items-center md:p-8">
                <div className="max-w-xl">
                  <span className="inline-flex items-center gap-1.5 rounded-full border border-[#CBE09F] bg-[#EAFFA6] px-3 py-1 text-xs font-bold text-[#171717]">
                    <ShieldCheck className="h-3.5 w-3.5" />
                    Product Vault
                  </span>

                  <h2 className="mt-4 font-display text-3xl font-bold tracking-tight text-[#171717] sm:text-4xl">
                    Welcome back, {firstName}!
                  </h2>

                  <p className="mt-2.5 text-sm leading-relaxed text-[#555555] sm:text-base">
                    Keep track of your products, warranties, documents and repairs — all
                    in one place.
                  </p>

                  <div className="mt-6 flex flex-wrap items-center gap-3">
                    <button
                      type="button"
                      onClick={openAddProductModal}
                      className="pn-btn-lime inline-flex items-center gap-2 rounded-xl px-5 py-2.5 text-sm"
                    >
                      <Plus className="h-4 w-4" />
                      Register Product
                    </button>

                    <button
                      type="button"
                      onClick={() => setActivePage('AI Assistant')}
                      className="pn-btn-outline inline-flex items-center gap-2 rounded-xl px-5 py-2.5 text-sm"
                    >
                      <Sparkles className="h-4 w-4 text-[#171717]" />
                      Ask AI Assistant
                    </button>
                  </div>
                </div>

                <div className="flex justify-center md:justify-end">
                  <ProductVaultIllustration />
                </div>
              </section>

              {/* 5-CARD METRICS ROW */}
              <section className="grid gap-4 sm:grid-cols-2 lg:grid-cols-5">
                <button
                  type="button"
                  onClick={() => setActivePage('My Products')}
                  className="pn-card pn-card-hover p-5 text-left"
                >
                  <div className="flex items-center gap-2 text-xs font-semibold text-[#555555]">
                    <Package className="h-4 w-4 text-[#171717]" />
                    <span>Total Products</span>
                  </div>
                  <p className="mt-2 font-display text-3xl font-bold text-[#171717]">
                    {rawProducts.length}
                  </p>
                  <p className="mt-1 text-xs text-[#666666]">Registered in vault</p>
                </button>

                <button
                  type="button"
                  onClick={() => setActivePage('Warranty Alerts')}
                  className="pn-card-lime pn-card-hover p-5 text-left"
                >
                  <div className="flex items-center gap-2 text-xs font-bold text-[#171717]">
                    <ShieldCheck className="h-4 w-4" />
                    <span>Active Warranties</span>
                  </div>
                  <p className="mt-2 font-display text-3xl font-bold text-[#171717]">
                    {warrantyOverview.active}
                  </p>
                  <p className="mt-1 text-xs font-medium text-[#171717]/75">
                    Currently covered
                  </p>
                </button>

                <button
                  type="button"
                  onClick={() => setActivePage('Warranty Alerts')}
                  className="pn-card pn-card-hover p-5 text-left"
                >
                  <div className="flex items-center gap-2 text-xs font-semibold text-[#555555]">
                    <Clock className="h-4 w-4 text-[#171717]" />
                    <span>Expiring Soon</span>
                  </div>
                  <p className="mt-2 font-display text-3xl font-bold text-[#171717]">
                    {warrantyOverview.expiringSoon}
                  </p>
                  <p className="mt-1 text-xs text-[#666666]">Within 30 days</p>
                </button>

                <button
                  type="button"
                  onClick={() => setActivePage('Warranty Alerts')}
                  className="pn-card pn-card-hover p-5 text-left"
                >
                  <div className="flex items-center gap-2 text-xs font-semibold text-[#555555]">
                    <Trash2 className="h-4 w-4 text-[#171717]" />
                    <span>Expired</span>
                  </div>
                  <p className="mt-2 font-display text-3xl font-bold text-[#171717]">
                    {warrantyOverview.expired}
                  </p>
                  <p className="mt-1 text-xs text-[#666666]">Past expiry date</p>
                </button>

                <button
                  type="button"
                  onClick={() => setActivePage('Warranty Alerts')}
                  className="pn-card pn-card-hover flex items-center justify-between gap-2 p-5 text-left"
                >
                  <div className="min-w-0">
                    <div className="flex items-center gap-2 text-xs font-semibold text-[#555555]">
                      <Award className="h-4 w-4 shrink-0 text-[#171717]" />
                      <span>Closest Expiry</span>
                    </div>
                    {warrantyOverview.closestUpcoming ? (
                      <>
                        <p
                          className="mt-2 truncate font-display text-lg font-bold text-[#171717]"
                          title={warrantyOverview.closestUpcoming.name}
                        >
                          {warrantyOverview.closestUpcoming.name}
                        </p>
                        <p className="mt-0.5 text-xs font-medium text-[#666666]">
                          {warrantyOverview.closestUpcoming.daysRemaining === 0
                            ? 'Expires today'
                            : `${warrantyOverview.closestUpcoming.daysRemaining} days left`}
                        </p>
                      </>
                    ) : (
                      <p className="mt-2 text-sm font-medium text-[#666666]">
                        No active warranty
                      </p>
                    )}
                  </div>
                  <ChevronRight className="h-4 w-4 shrink-0 text-[#666666]" />
                </button>
              </section>

              {/* PORTFOLIO VALUE & SPENDING ANALYTICS */}
              <section className="pn-card p-6">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div>
                    <h3 className="font-display text-lg font-bold text-[#171717]">
                      Portfolio Value &amp; Spending Analytics
                    </h3>
                    <p className="text-xs text-[#666666]">
                      Calculated from {spendingAnalytics.pricedCount} priced product
                      {spendingAnalytics.pricedCount === 1 ? '' : 's'} and {repairs.length} repair record
                      {repairs.length === 1 ? '' : 's'}.
                    </p>
                  </div>
                  <div className="flex flex-wrap gap-3">
                    <div className="rounded-xl border border-[#171717] bg-[#EAFFA6] px-4 py-2">
                      <p className="text-[10px] font-bold uppercase tracking-wider text-[#171717]/75">
                        Total Portfolio Value
                      </p>
                      <p className="font-display text-lg font-bold text-[#171717]">
                        INR {spendingAnalytics.totalPurchaseValue.toLocaleString()}
                      </p>
                    </div>
                    <div className="rounded-xl border border-[#171717] bg-[#F7F7F2] px-4 py-2">
                      <p className="text-[10px] font-bold uppercase tracking-wider text-[#666666]">
                        Total Repair Spend
                      </p>
                      <p className="font-display text-lg font-bold text-[#171717]">
                        INR {spendingAnalytics.totalRepairCost.toLocaleString()}
                      </p>
                    </div>
                  </div>
                </div>

                {spendingAnalytics.categoryBreakdown.length > 0 && (
                  <div className="mt-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
                    {spendingAnalytics.categoryBreakdown.slice(0, 4).map((item) => {
                      const pct =
                        spendingAnalytics.totalPurchaseValue > 0
                          ? Math.round((item.total / spendingAnalytics.totalPurchaseValue) * 100)
                          : 0
                      return (
                        <div
                          key={item.category}
                          className="rounded-xl border border-[#E2E4DC] bg-[#FAFAF6] p-3.5"
                        >
                          <div className="flex items-center justify-between gap-2 text-xs font-bold text-[#171717]">
                            <span className="truncate">{item.category}</span>
                            <span>{pct}%</span>
                          </div>
                          <p className="mt-1 font-display text-base font-bold text-[#171717]">
                            INR {item.total.toLocaleString()}
                          </p>
                          <div className="mt-2 h-1.5 w-full overflow-hidden rounded-full bg-[#E2E4DC]">
                            <div
                              className="h-full rounded-full bg-[#171717]"
                              style={{ width: `${Math.max(4, pct)}%` }}
                            />
                          </div>
                        </div>
                      )
                    })}
                  </div>
                )}
              </section>

              {/* RECENT PRODUCTS & RECENT DOCUMENTS */}
              <section className="grid gap-6 lg:grid-cols-12">
                {/* RECENT PRODUCTS */}
                <div className="pn-card p-6 lg:col-span-6">
                  <div className="flex items-center justify-between">
                    <h3 className="font-display text-lg font-bold text-[#171717]">
                      Recent Products
                    </h3>
                    <button
                      type="button"
                      onClick={() => setActivePage('My Products')}
                      className="inline-flex items-center gap-1 text-xs font-bold text-[#171717] hover:underline"
                    >
                      View All <ArrowRight className="h-3.5 w-3.5" />
                    </button>
                  </div>

                  <div className="mt-4 space-y-3">
                    {products.length === 0 ? (
                      <div className="rounded-xl border border-dashed border-[#CBD0C2] bg-[#FAFAF6] p-8 text-center">
                        <Package className="mx-auto h-9 w-9 text-[#666666]" />
                        <p className="mt-2 text-sm font-bold text-[#171717]">
                          No products registered yet
                        </p>
                        <p className="mt-1 text-xs text-[#666666]">
                          Register your first product to track warranties and repairs.
                        </p>
                        <button
                          type="button"
                          onClick={openAddProductModal}
                          className="pn-btn-lime mt-4 inline-flex items-center gap-1.5 rounded-xl px-4 py-2 text-xs"
                        >
                          <Plus className="h-3.5 w-3.5" />
                          Register Product
                        </button>
                      </div>
                    ) : (
                      products.slice(0, 3).map((p) => (
                        <button
                          key={p.id}
                          type="button"
                          onClick={() => {
                            setProductSearchSeed(p.name)
                            setActivePage('My Products')
                          }}
                          className="flex w-full items-center justify-between gap-3 rounded-xl border border-[#E2E4DC] bg-[#FAFAF6] p-3.5 text-left transition hover:border-[#171717] hover:bg-white"
                        >
                          <div className="flex min-w-0 items-center gap-3.5">
                            <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-xl border border-[#E2E4DC] bg-white">
                              {(p.category || '').toLowerCase().includes('phone') ||
                              (p.name || '').toLowerCase().includes('phone') ? (
                                <Smartphone className="h-5 w-5 text-[#171717]" />
                              ) : (
                                <Package className="h-5 w-5 text-[#171717]" />
                              )}
                            </div>
                            <div className="min-w-0">
                              <p className="truncate text-sm font-bold text-[#171717]">
                                {p.name}
                              </p>
                              <p className="truncate text-xs text-[#666666]">
                                {p.brand || 'Brand not set'} · {p.category}
                              </p>
                              <p className="mt-1 flex items-center gap-1 text-[11px] text-[#666666]">
                                <Calendar className="h-3 w-3" />
                                {p.date}
                              </p>
                            </div>
                          </div>
                          <span
                            className={`shrink-0 rounded-full px-3 py-1 text-xs font-bold ${statusPillClass(
                              p.status
                            )}`}
                          >
                            {p.status}
                          </span>
                        </button>
                      ))
                    )}
                  </div>
                </div>

                {/* RECENT DOCUMENTS */}
                <div className="pn-card p-6 lg:col-span-6">
                  <div className="flex items-center justify-between">
                    <h3 className="font-display text-lg font-bold text-[#171717]">
                      Recent Documents
                    </h3>
                    <button
                      type="button"
                      onClick={() => setActivePage('Documents')}
                      className="inline-flex items-center gap-1 text-xs font-bold text-[#171717] hover:underline"
                    >
                      Open Vault <ArrowRight className="h-3.5 w-3.5" />
                    </button>
                  </div>

                  <div className="mt-4 space-y-3">
                    {documents.length === 0 ? (
                      <div className="rounded-xl border border-dashed border-[#CBD0C2] bg-[#FAFAF6] p-8 text-center">
                        <FileText className="mx-auto h-9 w-9 text-[#666666]" />
                        <p className="mt-2 text-sm font-bold text-[#171717]">
                          No documents uploaded yet
                        </p>
                        <p className="mt-1 text-xs text-[#666666]">
                          Attach invoices or warranty cards in the Document Vault.
                        </p>
                        <button
                          type="button"
                          onClick={() => setActivePage('Documents')}
                          className="pn-btn-outline mt-4 inline-flex items-center gap-1.5 rounded-xl px-4 py-2 text-xs"
                        >
                          Open Vault
                        </button>
                      </div>
                    ) : (
                      documents.slice(0, 3).map((doc) => {
                        const isImage = (doc.mimeType || '').startsWith('image/')
                        return (
                          <div
                            key={doc._id}
                            className="flex items-center justify-between gap-3 rounded-xl border border-[#E2E4DC] bg-[#FAFAF6] p-3.5"
                          >
                            <div className="flex min-w-0 items-center gap-3">
                              <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-red-200 bg-red-50 text-red-600">
                                {isImage ? (
                                  <FileImage className="h-5 w-5" />
                                ) : (
                                  <FileText className="h-5 w-5" />
                                )}
                              </div>
                              <div className="min-w-0">
                                <p className="truncate text-sm font-bold text-[#171717]">
                                  {doc.title || doc.fileName}
                                </p>
                                <p className="text-[11px] font-medium uppercase text-[#666666]">
                                  {doc.type || 'document'} ·{' '}
                                  {formatFileSize(doc.fileSize)}
                                </p>
                              </div>
                            </div>

                            <a
                              href={documentsApi.downloadUrl(doc._id)}
                              target="_blank"
                              rel="noreferrer"
                              onClick={(e) => {
                                if (isCapacitorNative()) {
                                  e.preventDefault()
                                  openDocumentDownload(doc._id, doc.title || doc.fileName).catch(() => {})
                                }
                              }}
                              className="shrink-0 rounded-lg border border-[#E2E4DC] bg-white p-2 text-[#171717] transition hover:border-[#171717] hover:bg-[#C8FF3B]"
                              aria-label={`Download ${doc.title || doc.fileName}`}
                              title="View / Download"
                            >
                              <Download className="h-4 w-4" />
                            </a>
                          </div>
                        )
                      })
                    )}
                  </div>
                </div>
              </section>
            </div>
          )}
          <div className="h-20 md:hidden" aria-hidden="true" />
        </main>
      </div>

      {/* MOBILE / ANDROID BOTTOM NAVIGATION */}
      <nav
        aria-label="Mobile navigation"
        className="fixed inset-x-0 bottom-0 z-30 flex items-center justify-around border-t-2 border-[#171717] bg-[#111111] px-1 py-1.5 text-white md:hidden"
        style={{ paddingBottom: 'max(0.375rem, env(safe-area-inset-bottom))' }}
      >
        {[
          { name: 'Dashboard', label: 'Home', icon: LayoutGrid },
          { name: 'My Products', label: 'Products', icon: Package },
          { name: 'Documents', label: 'Vault', icon: FileText },
          { name: 'Repair History', label: 'Repairs', icon: Wrench },
          { name: 'AI Assistant', label: 'AI', icon: Sparkles },
        ].map((item) => {
          const Icon = item.icon
          const active = activePage === item.name
          return (
            <button
              key={item.name}
              type="button"
              onClick={() => setActivePage(item.name)}
              className={`flex min-h-[44px] min-w-[56px] flex-col items-center justify-center gap-0.5 rounded-xl px-2 py-1 text-[10px] font-bold transition ${
                active ? 'bg-[#C8FF3B] text-[#171717]' : 'text-white/80 hover:text-white'
              }`}
            >
              <Icon className="h-4 w-4" />
              <span>{item.label}</span>
            </button>
          )
        })}
      </nav>
    </div>
  )
}

export default Dashboard
