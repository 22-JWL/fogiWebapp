// 월(YYYY-MM)과 날짜(YYYY-MM-DD) 문자열 계산. 전부 브라우저의 현지 시간 기준이다.
const pad = (n: number) => String(n).padStart(2, '0')

export const toDateStr = (d: Date) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`

export const toMonthStr = (d: Date) => toDateStr(d).slice(0, 7)

export function addMonths(month: string, delta: number): string {
  const [year, m] = month.split('-').map(Number)
  return toMonthStr(new Date(year, m - 1 + delta, 1))
}

export function monthLabel(month: string): string {
  const [year, m] = month.split('-').map(Number)
  return `${year}년 ${m}월`
}

export function dateLabel(date: string): string {
  return `${monthLabel(date)} ${Number(date.slice(8))}일`
}

/** 달력에 그릴 칸. 1일 앞의 빈 칸은 null, 나머지는 YYYY-MM-DD. */
export function calendarDates(month: string): (string | null)[] {
  const [year, m] = month.split('-').map(Number)
  const leading = new Date(year, m - 1, 1).getDay()
  const lastDay = new Date(year, m, 0).getDate()
  return [
    ...Array<null>(leading).fill(null),
    ...Array.from({ length: lastDay }, (_, i) => `${month}-${pad(i + 1)}`)
  ]
}
