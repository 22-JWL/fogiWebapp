import { useEffect, useState } from 'react'
import { useAuth } from '../context/AuthContext'
import { listenForegroundMessages, PUSH_RECEIVED_EVENT } from '../firebase/fcm'
import './NotificationToast.css'

// 앱을 보고 있을 때 온 푸시는 브라우저가 알림을 띄우지 않는다.
// 어느 화면에서든 보이도록 라우트 바깥(App)에 한 번만 둔다.
export default function NotificationToast() {
  const { currentUser } = useAuth()
  const [toast, setToast] = useState<{ title: string; body: string } | null>(null)
  const userId = currentUser?.id

  useEffect(() => {
    if (!userId) return
    let timer: ReturnType<typeof setTimeout> | undefined
    const stop = listenForegroundMessages((payload) => {
      setToast(payload)
      clearTimeout(timer)
      timer = setTimeout(() => setToast(null), 5000)
      window.dispatchEvent(new Event(PUSH_RECEIVED_EVENT))
    })

    return () => {
      stop()
      clearTimeout(timer)
      setToast(null)
    }
  }, [userId])

  if (!toast) return null

  return (
    <div className="toast" role="status">
      <strong>{toast.title}</strong>
      <p>{toast.body}</p>
    </div>
  )
}
