export const WARRANTY_TIMEZONE = 'Asia/Kolkata'

export function toCalendarDateKey(value, timeZone = WARRANTY_TIMEZONE) {
  if (!value) return null
  const parsed = new Date(value)
  if (Number.isNaN(parsed.getTime())) return null
  return new Intl.DateTimeFormat('en-CA', {
    timeZone,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(parsed)
}

export function diffCalendarDays(fromKey, toKey) {
  if (!fromKey || !toKey) return null
  const [fy, fm, fd] = fromKey.split('-').map(Number)
  const [ty, tm, td] = toKey.split('-').map(Number)
  const fromUtc = Date.UTC(fy, fm - 1, fd)
  const toUtc = Date.UTC(ty, tm - 1, td)
  return Math.round((toUtc - fromUtc) / 86400000)
}

export function evaluateWarrantyStatus(product, timeZone = WARRANTY_TIMEZONE) {
  const todayKey = toCalendarDateKey(new Date(), timeZone)
  const expiryKey = toCalendarDateKey(product?.warrantyExpiry, timeZone)

  if (!expiryKey) {
    return {
      statusKey: 'no_warranty',
      label: 'No Warranty',
      daysRemaining: null,
      expiryKey: null,
    }
  }

  const daysRemaining = diffCalendarDays(todayKey, expiryKey)
  if (daysRemaining < 0) {
    return {
      statusKey: 'expired',
      label: 'Expired',
      daysRemaining,
      expiryKey,
    }
  }
  if (daysRemaining <= 30) {
    return {
      statusKey: 'expiring_soon',
      label: 'Expiring Soon',
      daysRemaining,
      expiryKey,
    }
  }
  return {
    statusKey: 'active',
    label: 'Active',
    daysRemaining,
    expiryKey,
  }
}

export function computeWarrantyOverview(products = []) {
  let active = 0
  let expiringSoon = 0
  let expired = 0
  let noWarranty = 0
  let closestUpcoming = null
  const timelineItems = []

  for (const p of products) {
    const info = evaluateWarrantyStatus(p)
    if (info.statusKey === 'no_warranty') {
      noWarranty += 1
      continue
    }
    if (info.statusKey === 'expired') {
      expired += 1
    } else {
      active += 1
      if (info.statusKey === 'expiring_soon') {
        expiringSoon += 1
      }
      if (!closestUpcoming || info.daysRemaining < closestUpcoming.daysRemaining) {
        closestUpcoming = {
          id: p._id || p.id,
          name: p.name,
          warrantyExpiry: p.warrantyExpiry,
          expiryKey: info.expiryKey,
          daysRemaining: info.daysRemaining,
        }
      }
    }

    timelineItems.push({
      id: p._id || p.id,
      name: p.name,
      brand: p.brand,
      ...info,
    })
  }

  timelineItems.sort((a, b) => a.daysRemaining - b.daysRemaining)

  return {
    active,
    expiringSoon,
    expired,
    noWarranty,
    closestUpcoming,
    timelineItems,
  }
}
