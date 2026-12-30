import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { collection, query, orderBy, limit, where } from 'firebase/firestore'
import { db } from '../firebase/config'
import { useAuth } from '../context/AuthContext'
import {
  PUSH_RECEIVED_EVENT,
  requestNotificationPermission,
  isDeviceRegistered,
  disableDeviceNotifications
} from '../firebase/fcm'
import { getDocsOrFail, withId } from '../firebase/queries'
import { Schedule, SCHEDULE_TYPE_LABELS, PART_LABELS } from '../types'
import HeroBanner from '../components/HeroBanner'
import ConcertPoster from '../components/ConcertPoster'
import Footer from '../components/Footer'
import './HomePage.css'

// interface Notification {
//   id: string
//   title: string
//   body: string
//   createdAt: string
// }

export default function HomePage() {
  const { currentUser } = useAuth()
  const [upcomingSchedules, setUpcomingSchedules] = useState<Schedule[]>([])
  // const [recentNotifications, setRecentNotifications] = useState<Notification[]>([])
  const [isLoading, setIsLoading] = useState(true)
  const [loadFailed, setLoadFailed] = useState(false)
  const [hasToken, setHasToken] = useState(false)
  const [isRegistering, setIsRegistering] = useState(false)

  useEffect(() => {
    if (!currentUser) return

    loadDashboardData()
    checkNotificationToken()

    // 새 알림이 오면 데이터 새로고침 (알림 자체는 NotificationToast 가 띄운다)
    window.addEventListener(PUSH_RECEIVED_EVENT, loadDashboardData)
    return () => window.removeEventListener(PUSH_RECEIVED_EVENT, loadDashboardData)
  }, [currentUser])

  const checkNotificationToken = async () => {
    if (!currentUser) return
    // 계정에 토큰이 있는지가 아니라 '이 기기'가 등록돼 있는지를 종 아이콘에 반영한다
    try {
      setHasToken(await isDeviceRegistered(currentUser.id))
    } catch (error) {
      console.error('알림 등록 상태 확인 실패:', error)
    }
  }

  const handleEnableNotifications = async () => {
    if (!currentUser) return
    setIsRegistering(true)
    try {
      const token = await requestNotificationPermission(currentUser.id)
      if (token) {
        setHasToken(true)
      } else {
        alert('알림이 켜지지 않았습니다. 브라우저의 알림 권한을 확인한 뒤 다시 시도해 주세요.')
      }
    } catch (error) {
      console.error('알림 등록 실패:', error)
      alert(error instanceof Error ? error.message : '알림 등록에 실패했습니다.')
    } finally {
      setIsRegistering(false)
    }
  }

  const handleDisableNotifications = async () => {
    if (!currentUser) return
    setIsRegistering(true)
    try {
      // 이 기기의 토큰만 지운다 (다른 기기의 알림은 유지)
      await disableDeviceNotifications(currentUser.id)
      setHasToken(false)
    } catch (error) {
      console.error('알림 해제 실패:', error)
      alert('알림을 끄지 못했습니다. 연결을 확인한 뒤 다시 시도해 주세요.')
    } finally {
      setIsRegistering(false)
    }
  }

  const loadDashboardData = async () => {
    setIsLoading(true)
    setLoadFailed(false)
    try {
      // 오늘 이후의 일정 가져오기 (최대 2개)
      // Firestore에서 date로 정렬 후, 클라이언트에서 startTime으로 추가 정렬
      // toISOString 은 UTC 기준이라 한국 시간 00:00~08:59 에는 어제 날짜가 된다
      const today = new Date().toLocaleDateString('sv-SE', { timeZone: 'Asia/Seoul' })
      const schedulesSnap = await getDocsOrFail(
        query(
          collection(db, 'schedules'),
          where('date', '>=', today),
          orderBy('date', 'asc'),
          limit(10) // 여유있게 가져온 후 클라이언트에서 정렬
        )
      )
      const schedules = schedulesSnap.docs.map((d) => withId<Schedule>(d))
      // 클라이언트 측 정렬: date → startTime 순
      schedules.sort((a, b) => {
        if (a.date !== b.date) return a.date.localeCompare(b.date)
        return a.startTime.localeCompare(b.startTime)
      })
      setUpcomingSchedules(schedules.slice(0, 2))

      // // 최근 공지사항 가져오기 (최대 5개)
      // const notificationsSnap = await getDocs(
      //   query(
      //     collection(db, 'notifications'),
      //     orderBy('createdAt', 'desc'),
      //     limit(5)
      //   )
      // )
      // const notifications: Notification[] = []
      // notificationsSnap.forEach((doc) => {
      //   const data = doc.data()
      //   notifications.push({
      //     id: doc.id,
      //     title: data.title,
      //     body: data.body,
      //     createdAt: data.createdAt
      //   })
      // })
      // setRecentNotifications(notifications)
    } catch (error) {
      console.error('대시보드 데이터 로드 실패:', error)
      setLoadFailed(true)
    } finally {
      setIsLoading(false)
    }
  }

  const formatDate = (dateStr: string) => {
    const date = new Date(dateStr)
    const month = date.getMonth() + 1
    const day = date.getDate()
    const weekdays = ['일', '월', '화', '수', '목', '금', '토']
    const weekday = weekdays[date.getDay()]
    return `${month}/${day} (${weekday})`
  }

  // const formatRelativeTime = (dateStr: string) => {
  //   const date = new Date(dateStr)
  //   const now = new Date()
  //   const diffMs = now.getTime() - date.getTime()
  //   const diffMins = Math.floor(diffMs / 60000)
  //   const diffHours = Math.floor(diffMs / 3600000)
  //   const diffDays = Math.floor(diffMs / 86400000)

  //   if (diffMins < 1) return '방금 전'
  //   if (diffMins < 60) return `${diffMins}분 전`
  //   if (diffHours < 24) return `${diffHours}시간 전`
  //   if (diffDays < 7) return `${diffDays}일 전`
  //   return formatDate(dateStr)
  // }

  if (!currentUser) return null

  return (
    <div className="home-page">
      <header className="header">
        <div className="header-content">
          <h1>Dizzying F.O.G.I.</h1>
          <p className="welcome-text">
            안녕하세요, <strong>{currentUser.name}</strong>님!
          </p>
        </div>
        <button
          className={`notification-btn ${hasToken ? 'active' : ''}`}
          onClick={hasToken ? handleDisableNotifications : handleEnableNotifications}
          disabled={isRegistering}
          aria-label={hasToken ? '알림 끄기' : '알림 켜기'}
        >
          {isRegistering ? '...' : hasToken ? '🔔' : '🔕'}
        </button>
      </header>

      <main className="main-content">
        <HeroBanner />

        {isLoading ? (
          <div className="loading">로딩 중...</div>
        ) : (
          <>
            <ConcertPoster />

            <section className="upcoming-section card">
              <div className="section-header">
                <h2>다가오는 일정</h2>
                <Link to="/calendar" className="see-all">전체보기</Link>
              </div>
              {loadFailed ? (
                <p className="empty-message">일정을 불러오지 못했습니다. 연결을 확인해 주세요.</p>
              ) : upcomingSchedules.length > 0 ? (
                <div className="schedule-list">
                  {upcomingSchedules.map((schedule) => (
                    <div key={schedule.id} className="schedule-item">
                      <div className={`schedule-type ${schedule.type}`}>
                        {SCHEDULE_TYPE_LABELS[schedule.type]}
                      </div>
                      <div className="schedule-info">
                        <span className="schedule-title">{schedule.title}</span>
                        <span className="schedule-meta">
                          {formatDate(schedule.date)} · {schedule.startTime}
                        </span>
                      </div>
                    </div>
                  ))}
                </div>
              ) : (
                <p className="empty-message">예정된 일정이 없습니다</p>
              )}
            </section>
            <section className="photo-cta card">
              <div className="photo-cta-content">
                <span className="photo-icon">📸</span>
                <div className="photo-text">
                  <h3>추억을 공유해요!</h3>
                  <p>공연, 연습, 모임 사진을 앨범에 올려주세요</p>
                </div>
              </div>
              <a
                href="https://www.band.us/band/96685818/album"
                target="_blank"
                rel="noopener noreferrer"
                className="photo-btn"
              >
                사진 올리러 가기
              </a>
            </section>

            <section className="quick-info card">
              <div className="info-item">
                <span className="info-label">내 파트</span>
                <span className="info-value">{PART_LABELS[currentUser.part]}</span>
              </div>
              <div className="info-item">
                <span className="info-label">역할</span>
                <span className={`info-value role-badge ${currentUser.role}`}>
                  {currentUser.role === 'manager' ? '매니저' : '멤버'}
                </span>
              </div>
            </section>
             {/* <section className="notifications-section card">
              <div className="section-header">
                <h2>최근 공지</h2>
              </div>
              {recentNotifications.length > 0 ? (
                <div className="notification-list">
                  {recentNotifications.map((notification) => (
                    <div key={notification.id} className="notification-item">
                      <div className="notification-content">
                        <span className="notification-title">{notification.title}</span>
                        <span className="notification-body">{notification.body}</span>
                      </div>
                      <span className="notification-time">
                        {formatRelativeTime(notification.createdAt)}
                      </span>
                    </div>
                  ))}
                </div>
              ) : (
                <p className="empty-message">공지사항이 없습니다</p>
              )}
            </section> */}
          </>
        )}
        
      </main>

      <Footer />
    </div>
  )
}
