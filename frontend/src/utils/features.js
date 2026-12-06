/**
 * Feature flags for ProofNest frontend.
 * Invoice OCR is enabled by default.
 * Set VITE_ENABLE_INVOICE_OCR=false to disable automatic OCR.
 */
export const IS_OCR_ENABLED = import.meta.env?.VITE_ENABLE_INVOICE_OCR !== 'false'

