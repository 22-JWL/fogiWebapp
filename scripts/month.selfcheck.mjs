// 실행: node --experimental-strip-types scripts/month.selfcheck.mjs
import assert from 'node:assert/strict'
import { addMonths, calendarDates, dateLabel, monthLabel, toDateStr, toMonthStr } from '../src/month.ts'

// 한 자리 월·일은 0으로 채운다 (문자열 범위 쿼리와 비교가 여기에 의존한다)
assert.equal(toDateStr(new Date(2026, 0, 5)), '2026-01-05')
assert.equal(toMonthStr(new Date(2026, 0, 5)), '2026-01')

// 해를 넘기는 이동
assert.equal(addMonths('2026-12', 1), '2027-01')
assert.equal(addMonths('2026-01', -1), '2025-12')

assert.equal(monthLabel('2026-09'), '2026년 9월')
assert.equal(dateLabel('2026-09-05'), '2026년 9월 5일')

// 2026-09-01 은 화요일이라 앞에 빈 칸 2개
const sep = calendarDates('2026-09')
assert.deepEqual(sep.slice(0, 3), [null, null, '2026-09-01'])
assert.equal(sep.length, 2 + 30)
assert.equal(sep.at(-1), '2026-09-30')

// 1일이 일요일이면 빈 칸이 없다
assert.equal(calendarDates('2026-02')[0], '2026-02-01')
// 윤년 2월
assert.equal(calendarDates('2028-02').at(-1), '2028-02-29')

console.log('month selfcheck OK')
