import assert from 'node:assert/strict'
import test from 'node:test'
import { computeWarrantyOverview, evaluateWarrantyStatus } from '../src/utils/warrantyDate.js'

test('evaluateWarrantyStatus classifies active, expiring_soon, expired, and no_warranty consistently', () => {
  const active = evaluateWarrantyStatus({
    warrantyExpiry: new Date(Date.now() + 90 * 86400000).toISOString(),
  })
  const soon = evaluateWarrantyStatus({
    warrantyExpiry: new Date(Date.now() + 10 * 86400000).toISOString(),
  })
  const expired = evaluateWarrantyStatus({
    warrantyExpiry: new Date(Date.now() - 10 * 86400000).toISOString(),
  })
  const none = evaluateWarrantyStatus({})

  assert.equal(active.statusKey, 'active')
  assert.equal(soon.statusKey, 'expiring_soon')
  assert.equal(expired.statusKey, 'expired')
  assert.equal(none.statusKey, 'no_warranty')
})

test('computeWarrantyOverview computes counts and closestUpcoming accurately', () => {
  const overview = computeWarrantyOverview([
    { _id: '1', name: 'Laptop', warrantyExpiry: new Date(Date.now() + 120 * 86400000).toISOString() },
    { _id: '2', name: 'Refrigerator', warrantyExpiry: new Date(Date.now() + 7 * 86400000).toISOString() },
    { _id: '3', name: 'Smartphone', warrantyExpiry: new Date(Date.now() - 5 * 86400000).toISOString() },
    { _id: '4', name: 'Desk' },
  ])

  assert.equal(overview.active, 2)
  assert.equal(overview.expiringSoon, 1)
  assert.equal(overview.expired, 1)
  assert.equal(overview.noWarranty, 1)
  assert.equal(overview.closestUpcoming.name, 'Refrigerator')
})
