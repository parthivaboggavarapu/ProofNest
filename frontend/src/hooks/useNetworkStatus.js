import { useEffect, useState } from 'react'
import { Network } from '@capacitor/network'
import { isCapacitorNative } from '../utils/platform'

export function useNetworkStatus() {
  const [status, setStatus] = useState(() => ({
    isOnline: typeof navigator !== 'undefined' ? navigator.onLine : true,
    connectionType: 'unknown',
  }))

  useEffect(() => {
    let mounted = true
    let capListener = null

    const handleOnline = () => {
      if (mounted) setStatus((prev) => ({ ...prev, isOnline: true }))
    }
    const handleOffline = () => {
      if (mounted) setStatus((prev) => ({ ...prev, isOnline: false, connectionType: 'none' }))
    }

    window.addEventListener('online', handleOnline)
    window.addEventListener('offline', handleOffline)

    if (isCapacitorNative()) {
      Network.getStatus()
        .then((res) => {
          if (mounted) {
            setStatus({
              isOnline: Boolean(res.connected),
              connectionType: res.connectionType || 'unknown',
            })
          }
        })
        .catch(() => {})

      Network.addListener('networkStatusChange', (res) => {
        if (mounted) {
          setStatus({
            isOnline: Boolean(res.connected),
            connectionType: res.connectionType || 'unknown',
          })
        }
      })
        .then((handle) => {
          capListener = handle
        })
        .catch(() => {})
    }

    return () => {
      mounted = false
      window.removeEventListener('online', handleOnline)
      window.removeEventListener('offline', handleOffline)
      if (capListener && typeof capListener.remove === 'function') {
        capListener.remove().catch(() => {})
      }
    }
  }, [])

  return status
}
