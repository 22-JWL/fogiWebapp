import { useEffect, useRef, useState } from 'react'
import { fetchMembers, fetchMonthSchedules, fetchStatuses, StatusMap, StatusSource } from './firebase/queries'
import { addMonths, toDateStr, toMonthStr } from './month'
import { AttendanceStatus, Schedule, User } from './types'

const NO_SCHEDULES: Schedule[] = []

// 캐시를 보여 주고 있거나 로드에 실패했으면 연결이 돌아왔을 때 다시 읽는다.
// 신호가 약했던 경우에는 브라우저가 online 이벤트를 내지 않으므로 30초마다도 시도한다.
function useRetry(active: boolean, retry: () => void) {
  useEffect(() => {
    if (!active) return
    window.addEventListener('online', retry)
    const timer = setInterval(retry, 30000)
    return () => {
      window.removeEventListener('online', retry)
      clearInterval(timer)
    }
  }, [active])
}

/**
 * 캘린더 페이지들이 함께 쓰는 상태: 보고 있는 월, 선택한 날짜, 그 달의 일정.
 * enabled 가 false 면 조회하지 않는다 (매니저가 아닌 계정).
 * pickDate 를 주면 일정이 로드된 뒤 처음 펼칠 날짜를 고르게 한다. 컴포넌트 밖에 선언한 함수를 넘길 것.
 */
export function useMonthCalendar(
  enabled: boolean,
  pickDate?: (schedules: Schedule[], month: string, today: string) => string
) {
  const [month, setMonth] = useState(() => toMonthStr(new Date()))
  const [selectedDate, selectDate] = useState(() => toDateStr(new Date()))
  const [result, setResult] = useState<{
    month: string
    version: number
    schedules: Schedule[]
    offline: boolean
    failed: boolean
  } | null>(null)
  const [version, setVersion] = useState(0)
  const pickedMonth = useRef('')

  useEffect(() => {
    if (!enabled) return
    // 월을 빠르게 넘기면 이전 달 응답이 늦게 도착해 현재 달 화면을 덮어쓴다
    let cancelled = false
    fetchMonthSchedules(month).then(
      ({ schedules, offline }) => {
        if (cancelled) return
        setResult({ month, version, schedules, offline, failed: false })
        // 같은 달을 다시 읽었을 때는 사용자가 보고 있는 날짜를 바꾸지 않는다
        if (pickDate && pickedMonth.current !== month) {
          selectDate(pickDate(schedules, month, toDateStr(new Date())))
        }
        pickedMonth.current = month
      },
      error => {
        console.error('일정 로드 실패:', error)
        if (!cancelled) setResult({ month, version, schedules: NO_SCHEDULES, offline: false, failed: true })
      }
    )
    return () => {
      cancelled = true
    }
  }, [enabled, month, version, pickDate])

  const current = result?.month === month ? result : null
  const offline = current?.offline ?? false
  const failed = current?.failed ?? false
  const reload = () => setVersion(v => v + 1)
  useRetry(offline || failed, reload)

  const schedules = current ? current.schedules : NO_SCHEDULES
  const daySchedules = schedules
    .filter(s => s.date === selectedDate)
    .sort((a, b) => a.startTime.localeCompare(b.startTime))

  // 일정 목록 자리에 대신 보여 줄 안내. 보여 줄 일정이 있으면 null
  let listMessage: string | null = null
  if (!current) listMessage = '로딩 중...'
  else if (failed) listMessage = '일정을 불러오지 못했습니다. 연결되면 자동으로 다시 불러옵니다.'
  else if (daySchedules.length === 0) {
    // 캐시에는 일부 일정만 있을 수 있어 '없다'고 말할 수 없다
    listMessage = offline ? '오프라인 상태라 이 날의 일정을 확인할 수 없습니다.' : '등록된 일정이 없습니다.'
  }

  return {
    month,
    selectedDate,
    selectDate,
    schedules,
    daySchedules,
    listMessage,
    offline,
    /** 서버에서 읽은 최신 목록인지. 캐시이거나 다시 읽는 중이면 false */
    fresh: current?.version === version && !offline,
    changeMonth: (delta: number) => {
      const next = addMonths(month, delta)
      pickedMonth.current = '' // 다른 달에 갔다가 돌아오면 날짜를 다시 고른다
      setMonth(next)
      selectDate(`${next}-01`)
    },
    reload
  }
}

export type MonthCalendarState = ReturnType<typeof useMonthCalendar>

/** 부원 목록. 불러오는 동안은 null. offline 이면 캐시라 일부가 빠져 있을 수 있다. */
export function useMembers(enabled: boolean) {
  const [result, setResult] = useState<{ members: User[]; offline: boolean } | null>(null)
  const [failed, setFailed] = useState(false)
  const [version, setVersion] = useState(0)

  useEffect(() => {
    if (!enabled) return
    let cancelled = false
    fetchMembers().then(
      loaded => {
        if (cancelled) return
        setResult(loaded)
        setFailed(false)
      },
      error => {
        console.error('부원 목록 로드 실패:', error)
        if (!cancelled) setFailed(true)
      }
    )
    return () => {
      cancelled = true
    }
  }, [enabled, version])

  const offline = result?.offline ?? false
  useRetry(offline || failed, () => setVersion(v => v + 1))

  return { members: result?.members ?? null, offline, failed: failed && !result }
}

/** 일정들의 출석/참석 예정 상태. 불러오는 동안은 bySchedule 이 null. */
export function useStatuses(source: StatusSource, scheduleIds: string[]) {
  const key = scheduleIds.join(',')
  const [result, setResult] = useState<{
    key: string
    bySchedule: Record<string, StatusMap>
    offline: boolean
    failed: boolean
  } | null>(null)
  const [version, setVersion] = useState(0)

  useEffect(() => {
    if (!key) return
    let cancelled = false
    fetchStatuses(source, key.split(',')).then(
      loaded => {
        if (!cancelled) setResult({ key, ...loaded, failed: false })
      },
      error => {
        console.error('참석 상태 로드 실패:', error)
        if (!cancelled) setResult({ key, bySchedule: {}, offline: false, failed: true })
      }
    )
    return () => {
      cancelled = true
    }
  }, [source, key, version])

  // 다른 일정의 상태가 잠깐이라도 보이지 않게, 지금 요청한 일정의 결과일 때만 내보낸다
  const current = result?.key === key ? result : null
  const offline = current?.offline ?? false
  const failed = current?.failed ?? false
  const reload = () => setVersion(v => v + 1)
  useRetry(offline || failed, reload)

  return {
    bySchedule: current && !failed ? current.bySchedule : null,
    offline,
    failed,
    /** 화면의 상태만 바꾼다 (null 이면 지운다). 저장은 호출하는 쪽이 한다. */
    setStatus: (scheduleId: string, userId: string, status: AttendanceStatus | null) =>
      setResult(prev => {
        if (!prev) return prev
        const statuses = { ...prev.bySchedule[scheduleId] }
        if (status) statuses[userId] = status
        else delete statuses[userId]
        return { ...prev, bySchedule: { ...prev.bySchedule, [scheduleId]: statuses } }
      }),
    reload
  }
}
