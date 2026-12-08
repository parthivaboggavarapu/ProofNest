import { Capacitor } from '@capacitor/core'
import { App as CapApp } from '@capacitor/app'
import { Camera, CameraResultType, CameraSource } from '@capacitor/camera'
import { Directory, Filesystem } from '@capacitor/filesystem'
import { Share } from '@capacitor/share'
import { SplashScreen } from '@capacitor/splash-screen'
import { StatusBar, Style } from '@capacitor/status-bar'
import { API_BASE_URL } from '../api/client'

export function isCapacitorNative() {
  try {
    return Capacitor.isNativePlatform()
  } catch {
    return false
  }
}

export function isNativeAndroid() {
  try {
    return Capacitor.isNativePlatform() && Capacitor.getPlatform() === 'android'
  } catch {
    return false
  }
}

/**
 * Initializes native Android/Capacitor shell behavior:
 * - StatusBar & SplashScreen styling
 * - Hardware back button handler
 * - Deep link routing (proofnest://app/...)
 */
export function initNativeShell({ onBackPress, onDeepLink } = {}) {
  if (!isCapacitorNative()) {
    return () => {}
  }

  StatusBar.setStyle({ style: Style.Dark }).catch(() => {})
  if (isNativeAndroid()) {
    StatusBar.setBackgroundColor({ color: '#171717' }).catch(() => {})
  }
  SplashScreen.hide().catch(() => {})

  let backHandle = null
  let urlHandle = null

  CapApp.addListener('backButton', ({ canGoBack }) => {
    if (typeof onBackPress === 'function') {
      const handled = onBackPress({ canGoBack })
      if (handled) return
    }
    if (canGoBack) {
      window.history.back()
    } else {
      CapApp.minimizeApp().catch(() => {})
    }
  })
    .then((handle) => {
      backHandle = handle
    })
    .catch(() => {})

  CapApp.addListener('appUrlOpen', ({ url }) => {
    if (url && typeof onDeepLink === 'function') {
      onDeepLink(url)
    }
  })
    .then((handle) => {
      urlHandle = handle
    })
    .catch(() => {})

  return () => {
    if (backHandle && typeof backHandle.remove === 'function') {
      backHandle.remove().catch(() => {})
    }
    if (urlHandle && typeof urlHandle.remove === 'function') {
      urlHandle.remove().catch(() => {})
    }
  }
}

function base64ToFile(base64Data, filename, mimeType) {
  const byteCharacters = atob(base64Data)
  const byteNumbers = new Array(byteCharacters.length)
  for (let i = 0; i < byteCharacters.length; i += 1) {
    byteNumbers[i] = byteCharacters.charCodeAt(i)
  }
  const byteArray = new Uint8Array(byteNumbers)
  const blob = new Blob([byteArray], { type: mimeType })
  return new File([blob], filename, { type: mimeType })
}

/**
 * Captures or selects an invoice/warranty/repair image via native Capacitor Camera
 * and returns a standard File object compatible with the shared upload/OCR pipeline.
 */
export async function captureDocumentImage(mode = 'camera') {
  const photo = await Camera.getPhoto({
    quality: 88,
    allowEditing: false,
    resultType: CameraResultType.Base64,
    source: mode === 'photos' ? CameraSource.Photos : CameraSource.Camera,
    correctOrientation: true,
  })

  if (!photo || !photo.base64String) {
    return null
  }

  const format = (photo.format || 'jpeg').toLowerCase()
  const ext = format === 'png' ? 'png' : format === 'webp' ? 'webp' : 'jpg'
  const mimeType = format === 'png' ? 'image/png' : format === 'webp' ? 'image/webp' : 'image/jpeg'
  const filename = `proofnest-scan-${Date.now()}.${ext}`
  return base64ToFile(photo.base64String, filename, mimeType)
}

function blobToBase64(blob) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader()
    reader.onloadend = () => {
      const result = String(reader.result || '')
      const commaIdx = result.indexOf(',')
      resolve(commaIdx >= 0 ? result.slice(commaIdx + 1) : result)
    }
    reader.onerror = reject
    reader.readAsDataURL(blob)
  })
}

/**
 * Downloads or opens a vault document cleanly on both Web and Native Android.
 */
export async function openDocumentDownload(documentId, filename = 'document') {
  const url = `${API_BASE_URL}/api/documents/${documentId}/download`

  if (!isCapacitorNative()) {
    window.open(url, '_blank', 'noopener,noreferrer')
    return
  }

  const response = await fetch(url, { credentials: 'include' })
  if (!response.ok) {
    throw new Error(`Unable to download document (${response.status})`)
  }
  const blob = await response.blob()
  const base64Data = await blobToBase64(blob)
  const safeName = String(filename || `document-${documentId}`).replace(/[^a-zA-Z0-9._-]/g, '_')
  const saved = await Filesystem.writeFile({
    path: safeName,
    data: base64Data,
    directory: Directory.Cache,
  })

  await Share.share({
    title: safeName,
    url: saved.uri,
    dialogTitle: 'Open or Save Document',
  })
}
