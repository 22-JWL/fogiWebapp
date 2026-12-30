import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { doc, setDoc, deleteDoc } from 'firebase/firestore'
import { db } from '../firebase/config'
import { useAuth } from '../context/AuthContext'
import { useMembers, useMonthCalendar, useStatuses } from '../hooks'
import { dateLabel } from '../month'
import MonthCalendar from '../components/MonthCalendar'
import { User, PART_LABELS, AttendanceStatus, ATTENDANCE_STATUS_LABELS, SCHEDULE_TYPE_LABELS } from '../types'
import './AttendanceManagePage.css'

export default function AttendanceManagePage() {
  const { currentUser } = useAuth()
  const isManager = currentUser?.role === 'manager'
  const calendar = useMonthCalendar(isManager)
  const { members, failed: membersFailed, offline: membersOffline } = useMembers(isManager)
  const [selectedId, setSelectedId] = useState<string | null>(null)
  const selectedSchedule = calendar.daySchedules.find(s => s.id === selectedId) ?? null
  const attendances = useStatuses('attendances', selectedSchedule ? [selectedSchedule.id] : [])
  const [savingCount, setSavingCount] = useState(0)
  const [saveError, setSaveError] = useState('')
  const [saveStalled, setSaveStalled] = useState(false)
  const isSaving = savingCount > 0

  // 저장이 5초 넘게 끝나지 않으면 연결 문제로 보고 아직 저장되지 않았음을 알린다
  useEffect(() => {
    if (!isSaving) return
    const timer = setTimeout(() => setSaveStalled(true), 5000)
    return () => {
      clearTimeout(timer)
      setSaveStalled(false)
    }
  }, [isSaving])

  // 매니저가 아니면 접근 불가
  if (!currentUser || !isManager) {
    return (
      <div className="attendance-manage-page">
        <div className="access-denied">
          <h2>접근 권한 없음</h2>
          <p>매니저만 출석을 관리할 수 있습니다.</p>
          <Link to="/" className="btn-primary">홈으로 돌아가기</Link>
        </div>
      </div>
    )
  }

  // 선택한 일정의 출석 (불러오기 전이나 실패하면 null — 이때는 버튼을 누를 수 없다)
  const attendanceMap = selectedSchedule ? attendances.bySchedule?.[selectedSchedule.id] ?? null : null

  const handleAttendanceChange = async (member: User, status: AttendanceStatus) => {
    if (!selectedSchedule || !attendanceMap) return

    // 같은 상태를 다시 클릭하면 출석 취소
    const next = attendanceMap[member.id] === status ? null : status
    const ref = doc(db, 'attendances', `${selectedSchedule.id}_${member.id}`)

    attendances.setStatus(selectedSchedule.id, member.id, next)
    setSaveError('')
    setSavingCount(n => n + 1)
    try {
      // 오프라인이면 연결될 때까지 끝나지 않는다. 그동안 기록은 기기에 저장돼 있다 (firebase/config.ts)
      await (next
        ? setDoc(ref, {
            userId: member.id,
            scheduleId: selectedSchedule.id,
            status: next,
            updatedAt: new Date().toISOString(),
            updatedBy: currentUser.id
          })
        : deleteDoc(ref))
    } catch (error) {
      console.error('출석 저장 실패:', error)
      setSaveError(`'${selectedSchedule.title}' 일정의 ${member.name}님 출석을 저장하지 못했습니다. 저장된 기록을 다시 불러왔으니 확인해 주세요.`)
      attendances.reload()
    } finally {
      setSavingCount(n => n - 1)
    }
  }

  const formatScheduleDate = (date: string) => {
    const d = new Date(date)
    return d.toLocaleDateString('ko-KR', {
      month: 'long',
      day: 'numeric',
      weekday: 'short'
    })
  }

  const countOf = (status: AttendanceStatus) =>
    Object.values(attendanceMap ?? {}).filter(s => s === status).length

  return (
    <div className="attendance-manage-page">
      <header className="page-header">
        <Link to="/" className="back-btn">&larr; 뒤로</Link>
        <h1>출석 관리</h1>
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

        {/* 저장 중에 다른 날짜로 옮기거나 목록을 내려도 보이도록, 일정 선택과 무관하게 화면 위에 고정 */}
        {(saveError || saveStalled) && (
          <div className="save-notice">
            {saveError && <p className="error-message">{saveError}</p>}
            {saveStalled && (
              <p className="error-message">
                연결이 불안정해 출석 {savingCount}건을 아직 저장하지 못했습니다. 이 기기에 보관하고 있으니, 연결된 곳에서 앱을 다시 열면 저장됩니다. 그 전에는 로그아웃하지 마세요.
              </p>
            )}
          </div>
        )}

        {/* 선택된 일정이 있을 때만 출석 관리 표시 */}
        {selectedSchedule && (
          <>
            <div className="selected-schedule-info">
              <h3>{selectedSchedule.title}</h3>
              <p>{formatScheduleDate(selectedSchedule.date)} {selectedSchedule.startTime} - {selectedSchedule.endTime}</p>
              <p>{selectedSchedule.location}</p>
            </div>

            <div className="attendance-summary">
              <div className="summary-item attending">
                <span className="summary-count">{countOf('attending')}</span>
                <span className="summary-label">출석</span>
              </div>
              <div className="summary-item late">
                <span className="summary-count">{countOf('late')}</span>
                <span className="summary-label">지각</span>
              </div>
              <div className="summary-item absent">
                <span className="summary-count">{countOf('absent')}</span>
                <span className="summary-label">결석</span>
              </div>
            </div>

            <div className="members-section">
              <h2>
                부원 목록 ({members?.length ?? 0}명)
                {isSaving && ` · 저장 중 ${savingCount}건`}
              </h2>
              {(attendances.offline || membersOffline) && (
                <p className="error-message">오프라인 상태라 부원이나 기록이 빠져 있을 수 있습니다.</p>
              )}
              {membersFailed || attendances.failed ? (
                <p className="empty-text">출석 정보를 불러오지 못했습니다. 연결되면 자동으로 다시 불러옵니다.</p>
              ) : !members || !attendanceMap ? (
                <p className="loading-text">로딩 중...</p>
              ) : (
                <div className="member-list">
                  {members.map(member => (
                    <div key={member.id} className="member-card">
                      <div className="member-info">
                        <span className="member-name">{member.name}</span>
                        <span className="member-part">{PART_LABELS[member.part]}</span>
                      </div>
                      <div className="attendance-buttons">
                        {(['attending', 'late', 'absent'] as AttendanceStatus[]).map(status => (
                          <button
                            key={status}
                            className={`attendance-btn ${status} ${attendanceMap[member.id] === status ? 'active' : ''}`}
                            onClick={() => handleAttendanceChange(member, status)}
                            aria-pressed={attendanceMap[member.id] === status}
                          >
                            {ATTENDANCE_STATUS_LABELS[status]}
                          </button>
                        ))}
                      </div>
                    </div>
                  ))}
                  {members.length === 0 && (
                    <p className="empty-text">등록된 부원이 없습니다.</p>
                  )}
                </div>
              )}
            </div>
          </>
        )}

        {!selectedSchedule && calendar.daySchedules.length > 0 && (
          <div className="select-hint">
            <p>출석을 관리할 일정을 선택하세요</p>
          </div>
        )}
      </main>
    </div>
  )
}
