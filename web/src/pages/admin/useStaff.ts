import { useEffect, useState } from 'react'
import { useNavigate } from 'react-router'
import { api } from '@/lib/api'

/** Guards the servidora's screens: without a staff session, goes to the login. */
export function useStaff(): boolean {
  const navigate = useNavigate()
  const [ready, setReady] = useState(false)
  useEffect(() => {
    let alive = true
    ;(async () => {
      try {
        if ((await api.admin.hasSession()) && (await api.admin.isStaff())) {
          if (alive) setReady(true)
          return
        }
      } catch {
        /* falls through to the login */
      }
      if (alive) navigate('/admin/login', { replace: true })
    })()
    return () => {
      alive = false
    }
  }, [navigate])
  return ready
}
