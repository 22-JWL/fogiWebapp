import { useState } from 'react'
import { Link } from 'react-router-dom'
import { collection, getDocsFromServer, doc, query, where, DocumentReference } from 'firebase/firestore'
import { db } from '../firebase/config'
import { useAuth } from '../context/AuthContext'
import { requestPush } from '../firebase/fcm'
import { writeOnline } from '../firebase/queries'
import { useMonthCalendar } from '../hooks'
import { dateLabel } from '../month'
import MonthCalendar from '../components/MonthCalendar'
import ScheduleForm, { ScheduleFormValues } from '../components/ScheduleForm'
import { Schedule, SCHEDULE_TYPE_LABELS } from '../types'
import './ScheduleManagePage.css'

export default function ScheduleManagePage() {
  const { currentUser } = useAuth()
  const isManager = currentUser?.role === 'manager'
  const calendar = useMonthCalendar(isManager)
  // 열려 있는 폼. editing 이 null 이면 새 일정 등록.
  // 새 일정의 문서 ID(ref)도 폼을 열 때 정한다 — 저장은 됐는데 응답만 끊겨 다시 눌러도 일정이 두 개 생기지 않는다
  const [form, setForm] = useState<{ editing: Schedule | null; date: string; ref: DocumentReference } | null>(null)

  // 매니저가 아니면 접근 불가
  if (!currentUser || !isManager) {
    return (
      <div className="schedule-manage-page">
        <div className="access-denied">
          <h2>접근 권한 없음</h2>
          <p>매니저만 일정을 관리할 수 있습니다.</p>
          <Link to="/" className="btn-primary">홈으로 돌아가기</Link>
        </div>
      </div>
    )
  }

  const handleSave = async (values: ScheduleFormValues) => {
    if (!form) return
    const { editing, ref } = form
    const now = new Date().toISOString()

    try {
      await writeOnline(tx => {
        if (editing) {
          // 날짜·시간이 바뀌면 이전 발송 기록을 지운다 (안 지우면 변경된 일정의 미리 알림이 영영 안 나간다)
          const timeChanged = editing.date !== values.date || editing.startTime !== values.startTime
          tx.update(ref, { ...values, ...(timeChanged ? { sentReminders: [] } : {}), updatedAt: now })
        } else {
          tx.set(ref, { ...values, createdBy: currentUser.id, createdAt: now })
        }
      })
    } catch (error) {
      console.error('일정 저장 오류:', error)
      alert('일정을 저장하지 못했습니다. 연결을 확인한 뒤 다시 시도해 주세요.')
      return
    }

    // 저장이 오래 걸리는 동안 취소하고 다른 폼을 열었을 수 있으므로, 저장한 그 폼일 때만 닫는다
    setForm(current => (current === form ? null : current))
    calendar.reload()

    // 알림이 실패해도 일정은 이미 저장됐다. 저장 오류로 알리면 매니저가 같은 일정을 또 등록한다
    try {
      await requestPush({
        title: editing ? '일정 변경' : '새 일정 등록',
        body: `${SCHEDULE_TYPE_LABELS[values.type]}: ${values.title} (${values.date})`,
        createdBy: currentUser.id
      })
    } catch (error) {
      console.error('일정 알림 발송 요청 오류:', error)
      alert('일정은 저장했지만 알림이 발송됐는지 확인하지 못했습니다. 알림이 오지 않았다면 공지사항 발송에서 직접 알려 주세요.')
    }
  }

  const handleDelete = async (schedule: Schedule) => {
    if (!confirm(`"${schedule.title}" 일정을 삭제하시겠습니까?\n출석 기록과 참석 예정 응답도 함께 삭제됩니다.`)) return

    try {
      // 일정만 지우면 출석/참석예정 문서가 고아로 남아 통계에 유령 기록으로 잡힌다.
      // 캐시에는 일부만 있을 수 있으므로 서버에서 읽는다 (오프라인이면 삭제하지 않고 실패한다)
      const [attendances, rsvps] = await Promise.all([
        getDocsFromServer(query(collection(db, 'attendances'), where('scheduleId', '==', schedule.id))),
        getDocsFromServer(query(collection(db, 'rsvps'), where('scheduleId', '==', schedule.id)))
      ])

      await writeOnline(tx => {
        attendances.forEach((d) => { tx.delete(d.ref) })
        rsvps.forEach((d) => { tx.delete(d.ref) })
        tx.delete(doc(db, 'schedules', schedule.id))
      })

      calendar.reload()
    } catch (error) {
      console.error('일정 삭제 오류:', error)
      alert('일정을 삭제하지 못했습니다. 연결을 확인한 뒤 다시 시도해 주세요.')
    }
  }

  return (
    <div className="schedule-manage-page">
      <header className="page-header">
        <Link to="/" className="back-btn">&larr; 뒤로</Link>
        <h1>일정 관리</h1>
      </header>

      <main className="page-content">
        {form ? (
          <ScheduleForm
            schedule={form.editing}
            initialDate={form.date}
            onSubmit={handleSave}
            onCancel={() => setForm(null)}
          />
        ) : (
          <>
            <MonthCalendar calendar={calendar} hint="날짜를 클릭하여 일정 확인" />

            {/* 선택된 날짜 일정 목록 */}
            <div className="schedule-list-section">
              <div className="schedule-list-header">
                <h2>{dateLabel(calendar.selectedDate)} 일정</h2>
                <button
                  className="btn-add-schedule"
                  onClick={() => setForm({ editing: null, date: calendar.selectedDate, ref: doc(collection(db, 'schedules')) })}
                >
                  + 일정 추가
                </button>
              </div>
              {calendar.listMessage ? (
                <p className="empty-text">{calendar.listMessage}</p>
              ) : (
                calendar.daySchedules.map(schedule => (
                  <div key={schedule.id} className="schedule-card">
                    <div className="schedule-header">
                      <span className={`schedule-type ${schedule.type}`}>
                        {SCHEDULE_TYPE_LABELS[schedule.type]}
                      </span>
                      <span className="schedule-time-badge">
                        {schedule.startTime} - {schedule.endTime}
                      </span>
                    </div>
                    <h3 className="schedule-title">{schedule.title}</h3>
                    <p className="schedule-location">{schedule.location}</p>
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
                    <div className="schedule-actions">
                      <button
                        onClick={() => setForm({ editing: schedule, date: schedule.date, ref: doc(db, 'schedules', schedule.id) })}
                        className="btn-edit"
                        disabled={!calendar.fresh} // 예전 내용을 고쳐 저장하면 그 뒤의 수정이 되돌아간다
                      >
                        수정
                      </button>
                      <button onClick={() => handleDelete(schedule)} className="btn-delete">
                        삭제
                      </button>
                    </div>
                  </div>
                ))
              )}
            </div>
          </>
        )}
      </main>
    </div>
  )
}
