import { useState } from 'react'
import { Link } from 'react-router-dom'
import { doc, setDoc } from 'firebase/firestore'
import { db } from '../firebase/config'
import { useAuth } from '../context/AuthContext'
import { useMembers, useMonthCalendar, useStatuses } from '../hooks'
import { dateLabel } from '../month'
import { pickInitialDate } from '../schedulePick'
import MonthCalendar from '../components/MonthCalendar'
import { AttendanceStatus, SCHEDULE_TYPE_LABELS, ATTENDANCE_STATUS_LABELS } from '../types'
import './CalendarPage.css'

const STATUSES: AttendanceStatus[] = ['attending', 'late', 'absent']

export default function CalendarPage() {
  const { currentUser } = useAuth()
  // 그 달에 공연·연습이 있으면 그 날짜를 먼저 펼쳐 준다
  const calendar = useMonthCalendar(!!currentUser, pickInitialDate)
  const { members, failed: membersFailed, offline: membersOffline } = useMembers(!!currentUser)
  const rsvps = useStatuses('rsvps', calendar.schedules.map(s => s.id))
  const [saving, setSaving] = useState<Record<string, boolean>>({}) // scheduleId → 응답 저장 중

  if (!currentUser) return null

  const handleRsvp = async (scheduleId: string, status: AttendanceStatus) => {
    rsvps.setStatus(scheduleId, currentUser.id, status)
    setSaving(prev => ({ ...prev, [scheduleId]: true }))
    try {
      // 오프라인이면 연결될 때까지 끝나지 않는다. 그동안 '저장 중...'으로 보이고, 응답은 기기에 보관돼 있다
      await setDoc(doc(db, 'rsvps', `${scheduleId}_${currentUser.id}`), {
        scheduleId,
        userId: currentUser.id,
        status,
        updatedAt: new Date().toISOString()
      })
    } catch (error) {
      console.error('참석 응답 저장 실패:', error)
      alert('참석 응답을 저장하지 못했습니다. 잠시 후 다시 시도해 주세요.')
      rsvps.reload()
    } finally {
      setSaving(prev => ({ ...prev, [scheduleId]: false }))
    }
  }

  const renderRsvp = (scheduleId: string) => {
    if (membersFailed || rsvps.failed) {
      return <p className="empty-text">참석 응답을 불러오지 못했습니다. 연결되면 자동으로 다시 불러옵니다.</p>
    }
    const statuses = rsvps.bySchedule?.[scheduleId]
    if (!members || !statuses) return <p className="loading-text">로딩 중...</p>

    const groups = STATUSES
      .map(status => ({ status, names: members.filter(m => statuses[m.id] === status).map(m => m.name) }))
      .filter(group => group.names.length > 0)

    return (
      <>
        <div className="attendance-row">
          <span className="attendance-label">{saving[scheduleId] ? '저장 중...' : '참석 예정:'}</span>
          <div className="attendance-buttons">
            {STATUSES.map(status => (
              <button
                key={status}
                className={`attendance-btn ${status} ${statuses[currentUser.id] === status ? 'active' : ''}`}
                onClick={() => handleRsvp(scheduleId, status)}
                aria-pressed={statuses[currentUser.id] === status}
              >
                {ATTENDANCE_STATUS_LABELS[status]}
              </button>
            ))}
          </div>
        </div>
        {(rsvps.offline || membersOffline) && (
          <span className="attendance-label">오프라인 상태라 빠진 응답이 있을 수 있습니다.</span>
        )}
        <div className="rsvp-details">
          {groups.map(({ status, names }) => (
            <div key={status} className={`rsvp-group ${status}`}>
              <span className="rsvp-group-label">{ATTENDANCE_STATUS_LABELS[status]}</span>
              <span className="rsvp-group-names">{names.join(', ')}</span>
            </div>
          ))}
        </div>
      </>
    )
  }

  return (
    <div className="calendar-page">
      <header className="page-header">
        <Link to="/" className="back-btn">&larr; 뒤로</Link>
        <h1>일정 / 출석</h1>
      </header>

      <main className="page-content">
        <MonthCalendar calendar={calendar} />

        {/* 일정 목록 + 출석 체크 */}
        <div className="schedule-section">
          <h2>{dateLabel(calendar.selectedDate)} 일정</h2>
          {calendar.listMessage ? (
            <p className="empty-text">{calendar.listMessage}</p>
          ) : (
            <div className="schedule-list">
              {calendar.daySchedules.map(schedule => (
                <div key={schedule.id} className="schedule-item">
                  <div className="schedule-info">
                    <div className="schedule-top">
                      <span className={`type-badge ${schedule.type}`}>
                        {SCHEDULE_TYPE_LABELS[schedule.type]}
                      </span>
                      <span className="schedule-time-badge">{schedule.startTime} - {schedule.endTime}</span>
                    </div>
                    <h3>{schedule.title}</h3>
                    <div className="schedule-meta">
                      <span className="schedule-location">{schedule.location}</span>
                    </div>
                    {/^https?:\/\//i.test(schedule.referenceLink ?? '') && (
                      <a
                        href={schedule.referenceLink}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="reference-link-btn"
                      >
                        🔗 링크 열기
                      </a>
                    )}
                  </div>

                  <div className="attendance-section">{renderRsvp(schedule.id)}</div>
                </div>
              ))}
            </div>
          )}
        </div>
      </main>
    </div>
  )
}
