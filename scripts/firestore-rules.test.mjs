// firestore.rules의 manito 규칙 검증 (마니또 배정은 본인 외에는 보이면 안 된다)
//
// 실행:
//   npm i --no-save @firebase/rules-unit-testing@3   # firebase 10과 짝맞춤
//   JAVA_HOME=$(/usr/libexec/java_home -v 21) \
//     firebase emulators:exec --project demo-fogi --only firestore "node scripts/firestore-rules.test.mjs"
import { readFileSync } from 'node:fs'
import { initializeTestEnvironment, assertFails, assertSucceeds } from '@firebase/rules-unit-testing'
import { doc, getDoc, setDoc, updateDoc, deleteDoc, deleteField, arrayUnion, arrayRemove, collection, getDocs, query, where, runTransaction } from 'firebase/firestore'

const testEnv = await initializeTestEnvironment({
  projectId: 'demo-fogi',
  firestore: {
    rules: readFileSync(new URL('../firestore.rules', import.meta.url), 'utf8'),
    host: '127.0.0.1',
    port: 8080
  }
})

const MONTH = '2026-08'
const MGR = 'mgrUid', A = 'aliceUid', B = 'bobUid'
const P = 'pendingUid', P2 = 'rejectedUid', GHOST = 'ghostUid' // 승인 대기 2명 + users 문서가 없는 계정

// 시드: users + manito 문서 (규칙 우회)
await testEnv.withSecurityRulesDisabled(async ctx => {
  const db = ctx.firestore()
  await setDoc(doc(db, 'users', MGR), { name: '매니저', role: 'manager', part: 'vocal' })
  await setDoc(doc(db, 'users', A), { name: '앨리스', role: 'member', part: 'guitar' })
  await setDoc(doc(db, 'users', B), { name: '밥', role: 'member', part: 'drum' })
  await setDoc(doc(db, 'users', P), { name: '대기', role: 'pending', part: 'bass' })
  await setDoc(doc(db, 'users', P2), { name: '거절', role: 'pending', part: 'etc' })
  await setDoc(doc(db, 'manito', MONTH), { month: MONTH, participantIds: [MGR, A, B], drawnAt: 'now', updatedAt: 'now' })
  await setDoc(doc(db, 'manito', `${MONTH}_${A}`), { month: MONTH, userId: A, targetId: B, createdAt: 'now' })
  await setDoc(doc(db, 'manito', `${MONTH}_${B}`), { month: MONTH, userId: B, targetId: MGR, createdAt: 'now' })
  await setDoc(doc(db, 'manito', `${MONTH}_${MGR}`), { month: MONTH, userId: MGR, targetId: A, createdAt: 'now' })
  await setDoc(doc(db, 'schedules', 'sch1'), { title: '연습', date: '2026-08-10', startTime: '19:00' })
  await setDoc(doc(db, 'rsvps', `sch1_${A}`), { scheduleId: 'sch1', userId: A, status: 'attending' })
  await setDoc(doc(db, 'rsvps', `sch1_${B}`), { scheduleId: 'sch1', userId: B, status: 'absent' })
  await setDoc(doc(db, 'attendances', `sch1_${A}`), { scheduleId: 'sch1', userId: A, status: 'attending' })
  await setDoc(doc(db, 'notifications', 'n1'), { title: '공지', body: 'x', tokens: ['TOK_A', 'TOK_B'] })
})

const alice = testEnv.authenticatedContext(A).firestore()
const bob = testEnv.authenticatedContext(B).firestore()
const mgr = testEnv.authenticatedContext(MGR).firestore()
const pend = testEnv.authenticatedContext(P).firestore()
const ghost = testEnv.authenticatedContext(GHOST).firestore()
const anon = testEnv.unauthenticatedContext().firestore()

const t = []
const check = async (name, fn) => {
  try { await fn(); t.push(['PASS', name]) }
  catch (e) { t.push(['FAIL', name, e.message.split('\n')[0]]) }
}

// 부원: 설정 문서 읽기 OK
await check('부원이 설정 문서 읽기 → 허용', () => assertSucceeds(getDoc(doc(alice, 'manito', MONTH))))
// 부원: 본인 배정 읽기 OK
await check('부원이 본인 배정 읽기 → 허용', () => assertSucceeds(getDoc(doc(alice, 'manito', `${MONTH}_${A}`))))
// 부원: 남의 배정 읽기 차단 (핵심)
await check('부원이 남의 배정 읽기 → 차단', () => assertFails(getDoc(doc(alice, 'manito', `${MONTH}_${B}`))))
await check('부원이 매니저 배정 읽기 → 차단', () => assertFails(getDoc(doc(bob, 'manito', `${MONTH}_${MGR}`))))
// 부원: 쓰기 전면 차단
await check('부원이 배정 문서 생성 → 차단', () => assertFails(setDoc(doc(alice, 'manito', `${MONTH}_${A}`), { targetId: MGR })))
await check('부원이 본인 배정 삭제 → 차단', () => assertFails(deleteDoc(doc(alice, 'manito', `${MONTH}_${A}`))))
await check('부원이 설정 문서 수정 → 차단', () => assertFails(setDoc(doc(alice, 'manito', MONTH), { participantIds: [A] })))
// 부원: 컬렉션 전체 쿼리 차단 (우회 경로)
await check('부원이 manito 컬렉션 전체 list → 차단', () => assertFails(getDocs(collection(alice, 'manito'))))
await check('부원이 targetId where 쿼리로 우회 → 차단', () => assertFails(getDocs(query(collection(alice, 'manito'), where('month', '==', MONTH)))))
await check('부원이 본인 userId where 쿼리 → 차단', () => assertFails(getDocs(query(collection(alice, 'manito'), where('userId', '==', A)))))
// 매니저: 전부 읽기/쓰기
await check('매니저가 남의 배정 읽기 → 허용', () => assertSucceeds(getDoc(doc(mgr, 'manito', `${MONTH}_${A}`))))
await check('매니저가 설정 문서 쓰기 → 허용', () => assertSucceeds(setDoc(doc(mgr, 'manito', MONTH), { month: MONTH, participantIds: [A, B], updatedAt: 'x' })))
await check('매니저가 배정 문서 쓰기 → 허용', () => assertSucceeds(setDoc(doc(mgr, 'manito', `${MONTH}_${A}`), { month: MONTH, userId: A, targetId: B, createdAt: 'x' })))
await check('매니저가 배정 문서 삭제 → 허용', () => assertSucceeds(deleteDoc(doc(mgr, 'manito', `${MONTH}_${B}`))))
// isManager()가 || 앞에 있어 단축평가로 통과 — 매니저만 컬렉션 전체 조회 가능
await check('매니저가 manito 컬렉션 전체 list → 허용', () => assertSucceeds(getDocs(collection(mgr, 'manito'))))
// users 권한 상승 차단 (마니또 기밀성이 isManager()에 의존하므로 필수)
await check('부원이 본인 role을 manager로 변경 → 차단', () => assertFails(updateDoc(doc(alice, 'users', A), { role: 'manager' })))
await check('부원이 role 포함 setDoc merge → 차단', () => assertFails(setDoc(doc(alice, 'users', A), { role: 'manager' }, { merge: true })))
await check('부원이 본인 name 변경 → 허용', () => assertSucceeds(updateDoc(doc(alice, 'users', A), { name: '앨리스2' })))
await check('부원이 본인 문서에 id 필드를 심기 → 차단 (남의 출석을 바꾸는 경로)', () => assertFails(updateDoc(doc(alice, 'users', A), { id: B })))
await check('부원이 본인 name 을 문자열이 아닌 값으로 변경 → 차단', () => assertFails(updateDoc(doc(alice, 'users', A), { name: { x: 1 } })))
await check('부원이 본인 name 삭제 → 차단 (부원 명단에서 빠진다)', () => assertFails(updateDoc(doc(alice, 'users', A), { name: deleteField() })))
await check('부원이 본인 birthday 변경 → 차단', () => assertFails(updateDoc(doc(alice, 'users', A), { birthday: '2000-01-01' })))
await check('부원이 알림을 켤 때 쓰는 필드 전체 → 허용', () => assertSucceeds(setDoc(doc(alice, 'users', A),
  { fcmTokens: arrayUnion('tokFull'), tokenUpdatedAt: 'x', tokenPlatform: 'ios', tokenIsStandalone: true }, { merge: true })))
await check('부원이 fcmToken setDoc merge → 허용', () => assertSucceeds(setDoc(doc(alice, 'users', A), { fcmToken: 'tok', tokenUpdatedAt: 'x' }, { merge: true })))
await check('부원이 fcmToken deleteField → 허용', () => assertSucceeds(updateDoc(doc(alice, 'users', A), { fcmToken: deleteField() })))
await check('매니저가 타인 role 변경 → 허용', () => assertSucceeds(updateDoc(doc(mgr, 'users', B), { role: 'manager' })))
await check('신규 가입이 role:member 로 본인 문서 생성 → 차단', async () => {
  const newUid = 'newUid'
  const fresh = testEnv.authenticatedContext(newUid).firestore()
  await assertFails(setDoc(doc(fresh, 'users', newUid), { name: '신입', email: 'n@t.com', role: 'member', part: 'etc', birthday: '2000-01-01', createdAt: 'x' }))
})

// 권한 상승 / 위조 차단 (감사 확정 사항)
await check('신규 계정이 role:manager 로 가입 → 차단', async () => {
  const atk = testEnv.authenticatedContext('attackerUid').firestore()
  await assertFails(setDoc(doc(atk, 'users', 'attackerUid'),
    { name: 'x', email: 'x@x.com', role: 'manager', part: 'vocal', birthday: '2000-01-01', createdAt: 'x' }))
})
await check('신규 계정이 role:member 로 가입 → 차단 (승인 없이 부원이 될 수 없다)', async () => {
  const atk = testEnv.authenticatedContext('newbieUid').firestore()
  await assertFails(setDoc(doc(atk, 'users', 'newbieUid'),
    { name: '신입', email: 'n@x.com', role: 'member', part: 'etc', birthday: '2000-01-01', createdAt: 'x' }))
})
await check('신규 계정이 role:pending 으로 가입 → 허용', async () => {
  const ok = testEnv.authenticatedContext('signupUid').firestore()
  await assertSucceeds(setDoc(doc(ok, 'users', 'signupUid'),
    { name: '신입', email: 'n@x.com', role: 'pending', part: 'etc', birthday: '2000-01-01', createdAt: 'x' }))
})
await check('신규 계정이 가입 폼에 없는 필드(fcmTokens)를 넣어 가입 → 차단', async () => {
  const atk = testEnv.authenticatedContext('stufferUid').firestore()
  await assertFails(setDoc(doc(atk, 'users', 'stufferUid'),
    { name: 'x', email: 'x@x.com', role: 'pending', part: 'etc', birthday: '2000-01-01', createdAt: 'x', fcmTokens: ['junk'] }))
})
await check('신규 계정이 문자열이 아닌 필드로 가입 → 차단', async () => {
  const atk = testEnv.authenticatedContext('crasherUid').firestore()
  await assertFails(setDoc(doc(atk, 'users', 'crasherUid'),
    { name: 'x', email: 'x@x.com', role: 'pending', part: { toString: 1 }, birthday: '2000-01-01', createdAt: 'x' }))
})
await check('부원이 임의 접두사 rsvp 위조 → 차단', () => assertFails(setDoc(doc(alice, 'rsvps', `zz1_${A}`),
  { scheduleId: 'sch1', userId: B, status: 'absent', updatedAt: 'x' })))
await check('부원이 본인 rsvp 에 남의 userId → 차단', () => assertFails(setDoc(doc(alice, 'rsvps', `sch1_${A}`),
  { scheduleId: 'sch1', userId: B, status: 'absent', updatedAt: 'x' })))
await check('부원이 이상한 status 로 rsvp → 차단', () => assertFails(setDoc(doc(alice, 'rsvps', `sch1_${A}`),
  { scheduleId: 'sch1', userId: A, status: 'hacked', updatedAt: 'x' })))
await check('부원이 정상 rsvp 작성 → 허용', () => assertSucceeds(setDoc(doc(alice, 'rsvps', `sch1_${A}`),
  { scheduleId: 'sch1', userId: A, status: 'attending', updatedAt: 'x' })))
await check('부원이 자기 rsvp 수정 → 허용', () => assertSucceeds(setDoc(doc(alice, 'rsvps', `sch1_${A}`),
  { scheduleId: 'sch1', userId: A, status: 'late', updatedAt: 'y' })))
await check('부원이 notifications 열람 → 차단', () => assertFails(getDocs(collection(alice, 'notifications'))))
await check('부원이 notifications 생성 → 차단', () => assertFails(setDoc(doc(alice, 'notifications', 'n2'), { title: 'x', body: 'x', status: 'pending' })))
await check('매니저가 notifications 를 트랜잭션으로 생성 → 허용 (requestPush)', () => assertSucceeds(runTransaction(mgr, async tx => {
  tx.set(doc(mgr, 'notifications', 'n3'), { title: 'x', body: 'x', targetType: 'all', targetParts: null, status: 'pending' })
})))
await check('부원이 여러 일정의 rsvps 를 in 으로 조회 → 허용 (캘린더가 쓰는 쿼리)', () =>
  assertSucceeds(getDocs(query(collection(alice, 'rsvps'), where('scheduleId', 'in', ['sch1', 'sch2'])))))
await check('매니저가 notifications 열람 → 허용', () => assertSucceeds(getDocs(collection(mgr, 'notifications'))))

// 가입 승인 게이팅 (승인 전 pending 계정과 users 문서가 없는 계정은 부원 데이터를 볼 수 없다)
await check('대기 계정이 본인 users 문서 get → 허용', () => assertSucceeds(getDoc(doc(pend, 'users', P))))
await check('문서 없는 계정이 본인 users 문서 get → 허용 (없는 문서, 로그인 시 조회한다)', () => assertSucceeds(getDoc(doc(ghost, 'users', GHOST))))
for (const [who, db] of [['대기 계정', pend], ['문서 없는 계정', ghost]]) {
  await check(`${who}이 남의 users 문서 get → 차단`, () => assertFails(getDoc(doc(db, 'users', A))))
  await check(`${who}이 users list → 차단`, () => assertFails(getDocs(collection(db, 'users'))))
  await check(`${who}이 schedules list → 차단`, () => assertFails(getDocs(collection(db, 'schedules'))))
  await check(`${who}이 일정 문서 get → 차단`, () => assertFails(getDoc(doc(db, 'schedules', 'sch1'))))
  await check(`${who}이 rsvps 조회 → 차단`, () => assertFails(getDocs(query(collection(db, 'rsvps'), where('scheduleId', '==', 'sch1')))))
  await check(`${who}이 attendances 조회 → 차단`, () => assertFails(getDocs(collection(db, 'attendances'))))
  await check(`${who}이 마니또 설정 문서 읽기 → 차단`, () => assertFails(getDoc(doc(db, 'manito', MONTH))))
}
await check('대기 계정이 rsvp 작성 → 차단', () => assertFails(setDoc(doc(pend, 'rsvps', `sch1_${P}`),
  { scheduleId: 'sch1', userId: P, status: 'attending', updatedAt: 'x' })))
await check('대기 계정이 본인 문서에 fcmTokens 추가 → 차단', () => assertFails(updateDoc(doc(pend, 'users', P), { fcmTokens: arrayUnion('tokP') })))
await check('대기 계정이 스스로 role:member 로 승인 → 차단', () => assertFails(updateDoc(doc(pend, 'users', P), { role: 'member' })))
await check('부원이 대기 계정 승인 → 차단', () => assertFails(updateDoc(doc(alice, 'users', P), { role: 'member' })))
await check('부원이 대기 계정 삭제 → 차단', () => assertFails(deleteDoc(doc(alice, 'users', P2))))
await check('매니저가 승인 대기 목록 조회 → 허용', () => assertSucceeds(getDocs(query(collection(mgr, 'users'), where('role', '==', 'pending')))))
await check('매니저가 가입 승인 (pending → member) → 허용', () => assertSucceeds(updateDoc(doc(mgr, 'users', P), { role: 'member' })))
await check('매니저가 가입 거절 (users 문서 삭제) → 허용', () => assertSucceeds(deleteDoc(doc(mgr, 'users', P2))))
await check('승인된 계정이 users list → 허용', () => assertSucceeds(getDocs(collection(pend, 'users'))))
await check('승인된 계정이 schedules list → 허용', () => assertSucceeds(getDocs(collection(pend, 'schedules'))))
await check('승인된 계정이 rsvps 조회 → 허용', () => assertSucceeds(getDocs(query(collection(pend, 'rsvps'), where('scheduleId', '==', 'sch1')))))
await check('승인된 계정이 attendances 조회 → 허용', () => assertSucceeds(getDocs(collection(pend, 'attendances'))))
await check('승인된 계정이 마니또 설정 문서 읽기 → 허용', () => assertSucceeds(getDoc(doc(pend, 'manito', MONTH))))
await check('승인된 계정이 rsvp 작성 → 허용', () => assertSucceeds(setDoc(doc(pend, 'rsvps', `sch1_${P}`),
  { scheduleId: 'sch1', userId: P, status: 'attending', updatedAt: 'x' })))
// 기기별 푸시 토큰 (fcmTokens 는 arrayUnion / arrayRemove 로만 쓴다)
await check('부원이 본인 fcmTokens arrayUnion (setDoc merge) → 허용', () => assertSucceeds(setDoc(doc(alice, 'users', A), { fcmTokens: arrayUnion('tokA') }, { merge: true })))
await check('부원이 본인 fcmTokens arrayRemove → 허용', () => assertSucceeds(updateDoc(doc(alice, 'users', A), { fcmTokens: arrayRemove('tokA') })))
await check('부원이 남의 fcmTokens 수정 → 차단', () => assertFails(updateDoc(doc(alice, 'users', B), { fcmTokens: arrayUnion('tokX') })))
await check('부원이 fcmTokens 에 21개 넣기 → 차단 (발송 상한 500개 보호)', () =>
  assertFails(updateDoc(doc(alice, 'users', A), { fcmTokens: Array.from({ length: 21 }, (_, i) => 'junk' + i) })))
await check('부원이 fcmTokens 를 배열이 아닌 값으로 → 차단', () => assertFails(updateDoc(doc(alice, 'users', A), { fcmTokens: 'junk' })))

// 일정 삭제 시 딸린 기록 정리 (매니저가 일괄 삭제한다)
await check('매니저가 남의 rsvp 삭제 → 허용', () => assertSucceeds(deleteDoc(doc(mgr, 'rsvps', `sch1_${A}`))))
await check('매니저가 출석 수정 → 허용', () => assertSucceeds(setDoc(doc(mgr, 'attendances', `sch1_${A}`),
  { scheduleId: 'sch1', userId: A, status: 'late', updatedAt: '2026-08-10T10:00:00.000Z' })))
await check('오프라인에 보관됐던 오래된 출석이 더 새로운 기록을 덮어쓰기 → 차단', () => assertFails(setDoc(doc(mgr, 'attendances', `sch1_${A}`),
  { scheduleId: 'sch1', userId: A, status: 'absent', updatedAt: '2026-08-10T09:00:00.000Z' })))
await check('매니저가 출석 기록 삭제 → 허용', () => assertSucceeds(deleteDoc(doc(mgr, 'attendances', `sch1_${A}`))))
await check('매니저가 일정 삭제 → 허용', () => assertSucceeds(deleteDoc(doc(mgr, 'schedules', 'sch1'))))
await check('부원이 남의 rsvp 삭제 → 여전히 차단', () => assertFails(deleteDoc(doc(alice, 'rsvps', `sch1_${B}`))))
await check('부원이 출석 기록 삭제 → 여전히 차단', () => assertFails(deleteDoc(doc(alice, 'attendances', `sch1_${B}`))))
await check('부원이 일정 삭제 → 여전히 차단', () => assertFails(deleteDoc(doc(alice, 'schedules', 'sch1'))))
await check('부원이 scheduleId로 rsvps 조회 → 허용 (일정 삭제 로직이 쓰는 쿼리)', () =>
  assertSucceeds(getDocs(query(collection(alice, 'rsvps'), where('scheduleId', '==', 'sch1')))))

// 비로그인 전면 차단
await check('비로그인 설정 문서 읽기 → 차단', () => assertFails(getDoc(doc(anon, 'manito', MONTH))))
await check('비로그인 배정 읽기 → 차단', () => assertFails(getDoc(doc(anon, 'manito', `${MONTH}_${A}`))))

await testEnv.cleanup()

let failed = 0
for (const [s, name, msg] of t) {
  console.log(`${s === 'PASS' ? '✓' : '✗'} ${name}${msg ? '  << ' + msg : ''}`)
  if (s === 'FAIL') failed++
}
console.log(`\n${t.length - failed}/${t.length} passed`)
process.exit(failed ? 1 : 0)
