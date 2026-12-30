import { useState } from 'react'
import { Schedule, ScheduleType, SCHEDULE_TYPE_LABELS, Reminder } from '../types'
import { presetFor, applyTypeChange } from '../schedulePresets'

export interface ScheduleFormValues {
  title: string
  type: ScheduleType
  date: string
  startTime: string
  endTime: string
  location: string
  description: string | null
  referenceLink: string | null
  reminders: Reminder[] | null
}

interface ScheduleFormProps {
  schedule: Schedule | null // 수정할 일정. 새로 등록하면 null
  initialDate: string
  onSubmit: (values: ScheduleFormValues) => Promise<void>
  onCancel: () => void
}

// 스타일은 이 폼을 쓰는 ScheduleManagePage.css 에 있다
export default function ScheduleForm({ schedule, initialDate, onSubmit, onCancel }: ScheduleFormProps) {
  // 기본 선택이 '연습' 이므로 새 일정은 연습 기본값으로 폼을 연다
  const initial = schedule ?? { ...presetFor('practice'), type: 'practice' as const, date: initialDate }

  const [title, setTitle] = useState(initial.title)
  const [type, setType] = useState<ScheduleType>(initial.type)
  const [date, setDate] = useState(initial.date)
  const [startTime, setStartTime] = useState(initial.startTime)
  const [endTime, setEndTime] = useState(initial.endTime)
  const [location, setLocation] = useState(initial.location)
  const [description, setDescription] = useState(schedule?.description || '')
  const [referenceLink, setReferenceLink] = useState(schedule?.referenceLink || '')
  const [reminders, setReminders] = useState<Reminder[]>(schedule?.reminders || [])
  const [reminderValue, setReminderValue] = useState(1)
  const [reminderUnit, setReminderUnit] = useState<'minutes' | 'hours' | 'days'>('hours')
  const [submitting, setSubmitting] = useState(false)

  // 유형을 바꾸면 그 유형의 기본값으로 채운다. 직접 고친 칸은 그대로 둔다.
  const changeType = (next: ScheduleType) => {
    const values = applyTypeChange(type, next, { title, startTime, endTime, location })
    setTitle(values.title)
    setStartTime(values.startTime)
    setEndTime(values.endTime)
    setLocation(values.location)
    setType(next)
  }

  // 리마인더 추가
  const addReminder = () => {
    if (reminders.length >= 3) return

    // 분 단위로 변환
    let minutes = reminderValue
    if (reminderUnit === 'hours') minutes = reminderValue * 60
    if (reminderUnit === 'days') minutes = reminderValue * 1440

    // 중복 체크
    if (reminders.some(r => r.minutes === minutes)) return

    // 라벨 생성
    const unitLabels = { minutes: '분', hours: '시간', days: '일' }
    const label = `${reminderValue}${unitLabels[reminderUnit]} 전`

    setReminders([...reminders, { minutes, label }].sort((a, b) => a.minutes - b.minutes))
    setReminderValue(1)
  }

  // 리마인더 삭제
  const removeReminder = (minutes: number) => {
    setReminders(reminders.filter(r => r.minutes !== minutes))
  }

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault()
    setSubmitting(true)
    try {
      await onSubmit({
        title,
        type,
        date,
        startTime,
        endTime,
        location,
        description: description || null,
        referenceLink: referenceLink || null,
        reminders: reminders.length > 0 ? reminders : null
      })
    } finally {
      setSubmitting(false)
    }
  }

  return (
    <form onSubmit={handleSubmit} className="schedule-form">
      <h2>{schedule ? '일정 수정' : '새 일정 등록'}</h2>
      <p className="selected-date">{date}</p>

      <div className="form-group">
        <label>일정 유형</label>
        <div className="type-options">
          {Object.entries(SCHEDULE_TYPE_LABELS).map(([key, label]) => (
            <label key={key} className="radio-option">
              <input
                type="radio"
                name="type"
                value={key}
                checked={type === key}
                onChange={() => changeType(key as ScheduleType)}
              />
              <span>{label}</span>
            </label>
          ))}
        </div>
      </div>

      <div className="form-group">
        <label htmlFor="title">제목</label>
        <input
          type="text"
          id="title"
          value={title}
          onChange={(e) => setTitle(e.target.value)}
          placeholder="예: 정기 연습"
          required
        />
      </div>

      <div className="form-group">
        <label htmlFor="date">날짜</label>
        <input
          type="date"
          id="date"
          value={date}
          onChange={(e) => setDate(e.target.value)}
          required
        />
      </div>

      <div className="form-row">
        <div className="form-group">
          <label htmlFor="startTime">시작 시간</label>
          <input
            type="time"
            id="startTime"
            value={startTime}
            onChange={(e) => setStartTime(e.target.value)}
            required
          />
        </div>
        <div className="form-group">
          <label htmlFor="endTime">종료 시간</label>
          <input
            type="time"
            id="endTime"
            value={endTime}
            onChange={(e) => setEndTime(e.target.value)}
            required
          />
        </div>
      </div>

      <div className="form-group">
        <label htmlFor="location">장소</label>
        <input
          type="text"
          id="location"
          value={location}
          onChange={(e) => setLocation(e.target.value)}
          placeholder="예: 음악실 201호"
          required
        />
      </div>

      <div className="form-group">
        <label htmlFor="description">메모 (선택)</label>
        <textarea
          id="description"
          value={description}
          onChange={(e) => setDescription(e.target.value)}
          placeholder="추가 안내사항"
          rows={3}
        />
      </div>

      <div className="form-group">
        <label htmlFor="referenceLink">참고 링크 (선택)</label>
        <input
          type="url"
          id="referenceLink"
          value={referenceLink}
          onChange={(e) => setReferenceLink(e.target.value)}
          placeholder="https://..."
        />
      </div>

      <div className="form-group">
        <label>미리 알림 (최대 3개)</label>
        <div className="reminder-input-group">
          <input
            type="number"
            min="1"
            max={reminderUnit === 'days' ? 30 : 99}  /* 백엔드 조회 창(MAX_REMINDER_DAYS)과 일치 */
            value={reminderValue}
            onChange={(e) => setReminderValue(Math.max(1, parseInt(e.target.value) || 1))}
            className="reminder-value-input"
          />
          <select
            value={reminderUnit}
            onChange={(e) => setReminderUnit(e.target.value as 'minutes' | 'hours' | 'days')}
            className="reminder-unit-select"
          >
            <option value="minutes">분 전</option>
            <option value="hours">시간 전</option>
            <option value="days">일 전</option>
          </select>
          <button
            type="button"
            onClick={addReminder}
            disabled={reminders.length >= 3}
            className="reminder-add-btn"
          >
            추가
          </button>
        </div>
        {reminders.length > 0 && (
          <div className="reminder-chips">
            {reminders.map(reminder => (
              <span key={reminder.minutes} className="reminder-chip">
                {reminder.label}
                <button
                  type="button"
                  onClick={() => removeReminder(reminder.minutes)}
                  className="chip-remove"
                  aria-label={`${reminder.label} 알림 삭제`}
                >
                  ×
                </button>
              </span>
            ))}
          </div>
        )}
      </div>

      <div className="form-actions">
        <button type="button" onClick={onCancel} className="btn-secondary">
          취소
        </button>
        <button type="submit" className="btn-primary" disabled={submitting}>
          {submitting ? '저장 중...' : schedule ? '수정하기' : '등록하기'}
        </button>
      </div>
    </form>
  )
}
