import {
  collection, getDocs, orderBy, query, runTransaction, where, DocumentSnapshot, Query, Transaction
} from 'firebase/firestore'
import { db } from './config'
import { AttendanceStatus, Schedule, User } from '../types'

// id 를 뒤에 둔다 — users 문서는 본인이 쓰는 값이라, 문서 안에 심은 id 가 이기면 남의 기록을 바꾸게 된다
export const withId = <T extends { id: string }>(d: DocumentSnapshot) => ({ ...d.data(), id: d.id }) as T

// 지금 서버에 저장되지 않으면 실패해야 하는 쓰기.
// 일반 쓰기(setDoc 등)는 오프라인이면 기기에 보관됐다가 앱을 다시 열 때 전송된다. 출석 체크에는 필요하지만
// 공지·일정·마니또 추첨·가입 승인이 며칠 뒤에 반영되면 곤란하므로, 보관되지 않는 트랜잭션으로 보낸다.
// maxAttempts 는 1이어야 한다 — SDK 10.14 는 재시도를 판단하다가 모르는 오류 코드(오프라인 + 만료된 로그인 토큰)를
// 만나면 새로고침할 때까지 Firestore 전체가 멈춘다.
export const writeOnline = (write: (tx: Transaction) => unknown) =>
  runTransaction(db, async tx => { await write(tx) }, { maxAttempts: 1 })

// 오프라인이면 getDocs 는 실패하지 않고 캐시 결과를 돌려준다 (metadata.fromCache).
// 캐시마저 비어 있으면 '없음'이 아니라 '모름'이므로 실패로 다룬다 (안 그러면 '등록된 일정이 없습니다'로 보인다)
export async function getDocsOrFail(q: Query) {
  const snapshot = await getDocs(q)
  if (snapshot.empty && snapshot.metadata.fromCache) {
    throw new Error('오프라인 상태이고 저장해 둔 데이터가 없습니다.')
  }
  return snapshot
}

/** 부원 목록(이름순). 승인 대기 계정은 뺀다. offline 이면 캐시라 일부가 빠져 있을 수 있다. */
export async function fetchMembers() {
  const snapshot = await getDocsOrFail(query(collection(db, 'users'), orderBy('name')))
  return {
    members: snapshot.docs.map(d => withId<User>(d)).filter(u => u.role !== 'pending'),
    offline: snapshot.metadata.fromCache
  }
}

/** 그 달의 일정(날짜순). offline 이면 캐시라 일부가 빠져 있을 수 있다. */
export async function fetchMonthSchedules(month: string) {
  const snapshot = await getDocsOrFail(
    query(
      collection(db, 'schedules'),
      where('date', '>=', `${month}-01`),
      where('date', '<=', `${month}-31`),
      orderBy('date', 'asc')
    )
  )
  return { schedules: snapshot.docs.map(d => withId<Schedule>(d)), offline: snapshot.metadata.fromCache }
}

export type StatusSource = 'attendances' | 'rsvps'
export type StatusMap = Record<string, AttendanceStatus> // userId → 상태

// Firestore 'in' 필터의 값 개수 상한
const IN_QUERY_LIMIT = 30

/** 여러 일정의 출석(attendances) 또는 참석 예정(rsvps)을 한 번에 읽는다. offline 이면 캐시 결과라 최신이 아닐 수 있다. */
export async function fetchStatuses(source: StatusSource, scheduleIds: string[]) {
  const chunks: string[][] = []
  for (let i = 0; i < scheduleIds.length; i += IN_QUERY_LIMIT) {
    chunks.push(scheduleIds.slice(i, i + IN_QUERY_LIMIT))
  }
  const snapshots = await Promise.all(
    chunks.map(ids => getDocs(query(collection(db, source), where('scheduleId', 'in', ids))))
  )

  const bySchedule: Record<string, StatusMap> = {}
  scheduleIds.forEach(id => {
    bySchedule[id] = {}
  })
  snapshots.forEach(snapshot =>
    snapshot.forEach(d => {
      const { scheduleId, userId, status } = d.data()
      bySchedule[scheduleId][userId] = status
    })
  )
  return { bySchedule, offline: snapshots.some(s => s.metadata.fromCache) }
}
