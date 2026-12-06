import assert from 'node:assert/strict'
import test from 'node:test'
import { IS_OCR_ENABLED } from '../src/utils/features.js'

test('IS_OCR_ENABLED defaults to true when VITE_ENABLE_INVOICE_OCR is unset', () => {
  assert.equal(IS_OCR_ENABLED, true)
})
