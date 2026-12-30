import { MonthCalendarState } from '../hooks'
import { calendarDates, monthLabel } from '../month'
import './MonthCalendar.css'

interface MonthSelectorProps {
  month: string
  onChange: (delta: number) => void
  disabled?: boolean
}

export function MonthSelector({ month, onChange, disabled }: MonthSelectorProps) {
  return (
    <div className="month-selector">
      <button onClick={() => onChange(-1)} className="month-btn" disabled={disabled}>&lt;</button>
      <span className="month-display">{monthLabel(month)}</span>
      <button onClick={() => onChange(1)} className="month-btn" disabled={disabled}>&gt;</button>
    </div>
  )
}

export default function MonthCalendar({ calendar, hint }: { calendar: MonthCalendarState; hint?: string }) {
  const { month, selectedDate, selectDate, schedules, offline, changeMonth } = calendar

  return (
    <>
      <MonthSelector month={month} onChange={changeMonth} />

      {offline && <p className="calendar-hint">오프라인 상태라 최신 일정이 아닐 수 있습니다.</p>}
      {hint && <p className="calendar-hint">{hint}</p>}
      <div className="mini-calendar">
        <div className="calendar-header">
          {['일', '월', '화', '수', '목', '금', '토'].map(d => (
            <div key={d} className="calendar-day-name">{d}</div>
          ))}
        </div>
        <div className="calendar-grid">
          {calendarDates(month).map((date, idx) => {
            if (!date) return <div key={idx} className="calendar-cell empty" />
            const daySchedules = schedules.filter(s => s.date === date)
            return (
              <div
                key={idx}
                className={`calendar-cell clickable ${date === selectedDate ? 'selected' : ''}`}
                onClick={() => selectDate(date)}
              >
                <span className="day-number">{Number(date.slice(8))}</span>
                {daySchedules.length > 0 && (
                  <div className="day-dots">
                    {daySchedules.map(s => (
                      <span key={s.id} className={`dot ${s.type}`}></span>
                    ))}
                  </div>
                )}
              </div>
            )
          })}
        </div>
      </div>

      <div className="calendar-legend">
        <span className="calendar-legend-item"><span className="dot practice"></span> 연습</span>
        <span className="calendar-legend-item"><span className="dot performance"></span> 공연</span>
        <span className="calendar-legend-item"><span className="dot meeting"></span> 회식</span>
        <span className="calendar-legend-item"><span className="dot birthday"></span> 생일</span>
      </div>
    </>
  )
}
