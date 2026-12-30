import { useState } from 'react'
import { Link } from 'react-router-dom'
import { useAuth } from '../context/AuthContext'
import { useMembers, useMonthCalendar, useStatuses } from '../hooks'
import { dateLabel } from '../month'
import MonthCalendar from '../components/MonthCalendar'
import { PART_LABELS, AttendanceStatus, ATTENDANCE_STATUS_LABELS, SCHEDULE_TYPE_LABELS } from '../types'
import './RsvpManagePage.css'

export default function RsvpManagePage() {
  const { currentUser } = useAuth()
  const isManager = currentUser?.role === 'manager'
  const calendar = useMonthCalendar(isManager)
  const { members, failed: membersFailed, offline: membersOffline } = useMembers(isManager)
  const [selectedId, setSelectedId] = useState<string | null>(null)
  const selectedSchedule = calendar.daySchedules.find(s => s.id === selectedId) ?? null
  const rsvps = useStatuses('rsvps', selectedSchedule ? [selectedSchedule.id] : [])

  // 매니저가 아니면 접근 불가
  if (!isManager) {
    return (
      <div className="rsvp-manage-page">
        <div className="access-denied">
          <h2>접근 권한 없음</h2>
          <p>매니저만 RSVP를 확인할 수 있습니다.</p>
          <Link to="/" className="btn-primary">홈으로 돌아가기</Link>
        </div>
      </div>
    )
  }

  // 선택한 일정의 응답 (불러오기 전이나 실패하면 null)
  const rsvpMap = selectedSchedule ? rsvps.bySchedule?.[selectedSchedule.id] ?? null : null

  const formatScheduleDate = (date: string) => {
    const d = new Date(date)
    return d.toLocaleDateString('ko-KR', {
      month: 'long',
      day: 'numeric',
      weekday: 'short'
    })
  }

  const getStatusIcon = (status: AttendanceStatus | undefined) => {
    switch (status) {
      case 'attending': return '✓'
      case 'late': return '⏰'
      case 'absent': return '✗'
      default: return '—'
    }
  }

  const getStatusClass = (status: AttendanceStatus | undefined) => {
    return status || 'unknown'
  }

  // 응답별 카운트
  const statuses = Object.values(rsvpMap ?? {})
  const attendingCount = statuses.filter(s => s === 'attending').length
  const lateCount = statuses.filter(s => s === 'late').length
  const absentCount = statuses.filter(s => s === 'absent').length
  const noResponseCount = members && rsvpMap ? members.filter(m => !rsvpMap[m.id]).length : 0

  return (
    <div className="rsvp-manage-page">
      <header className="page-header">
        <Link to="/" className="back-btn">&larr; 뒤로</Link>
        <h1>참석 예정 확인</h1>
      </header>

      <main className="page-content">
        <MonthCalendar calendar={calendar} />

        {/* 일정 선택 */}
        <div className="schedule-selector">
          <h2>{dateLabel(calendar.selectedDate)} 일정</h2>
          {calendar.listMessage ? (
            <p className="empty-text">{calendar.listMessage}</p>
          ) : (
            <div className="schedule-list">
              {calendar.daySchedules.map(schedule => (
                <button
                  key={schedule.id}
                  className={`schedule-item ${selectedSchedule?.id === schedule.id ? 'selected' : ''}`}
                  onClick={() => setSelectedId(selectedSchedule?.id === schedule.id ? null : schedule.id)}
                >
                  <span className={`schedule-type-badge ${schedule.type}`}>
                    {SCHEDULE_TYPE_LABELS[schedule.type]}
                  </span>
                  <div className="schedule-item-info">
                    <span className="schedule-item-title">{schedule.title}</span>
                    <span className="schedule-item-time">{schedule.startTime} - {schedule.endTime}</span>
                  </div>
                </button>
              ))}
            </div>
          )}
        </div>

        {/* 선택된 일정이 있을 때만 RSVP 표시 */}
        {selectedSchedule && (
          <>
            <div className="selected-schedule-info">
              <h3>{selectedSchedule.title}</h3>
              <p>{formatScheduleDate(selectedSchedule.date)} {selectedSchedule.startTime} - {selectedSchedule.endTime}</p>
              <p>{selectedSchedule.location}</p>
            </div>

            <div className="rsvp-summary">
              <div className="summary-item attending">
                <span className="summary-count">{attendingCount}</span>
                <span className="summary-label">참석</span>
              </div>
              <div className="summary-item late">
                <span className="summary-count">{lateCount}</span>
                <span className="summary-label">지각</span>
              </div>
              <div className="summary-item absent">
                <span className="summary-count">{absentCount}</span>
                <span className="summary-label">불참</span>
              </div>
              <div className="summary-item unknown">
                <span className="summary-count">{noResponseCount}</span>
                <span className="summary-label">미응답</span>
              </div>
            </div>

            <div className="members-section">
              <h2>부원별 응답 ({members?.length ?? 0}명)</h2>
              {(rsvps.offline || membersOffline) && (
                <p className="empty-text">오프라인 상태라 부원이나 응답이 빠져 있을 수 있습니다.</p>
              )}
              {membersFailed || rsvps.failed ? (
                <p className="empty-text">응답을 불러오지 못했습니다. 연결되면 자동으로 다시 불러옵니다.</p>
              ) : !members || !rsvpMap ? (
                <p className="loading-text">로딩 중...</p>
              ) : (
                <div className="member-list">
                  {members.map(member => {
                    const status: AttendanceStatus | undefined = rsvpMap[member.id]
                    return (
                      <div key={member.id} className={`member-card ${getStatusClass(status)}`}>
                        <div className="member-info">
                          <span className="member-name">{member.name}</span>
                          <span className="member-part">{PART_LABELS[member.part]}</span>
                        </div>
                        <div className={`rsvp-status ${getStatusClass(status)}`}>
                          <span className="status-icon">{getStatusIcon(status)}</span>
                          <span className="status-text">
                            {status ? ATTENDANCE_STATUS_LABELS[status] : '미응답'}
                          </span>
                        </div>
                      </div>
                    )
                  })}
                </div>
              )}
            </div>
          </>
        )}

        {!selectedSchedule && calendar.daySchedules.length > 0 && (
          <div className="select-hint">
            <p>참석 예정을 확인할 일정을 선택하세요</p>
          </div>
        )}
      </main>
    </div>
  )
}
