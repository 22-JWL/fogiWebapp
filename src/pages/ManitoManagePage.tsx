import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { deleteField, doc, getDocFromServer, Transaction } from 'firebase/firestore'
import { db } from '../firebase/config'
import { writeOnline } from '../firebase/queries'
import { useAuth } from '../context/AuthContext'
import { useMembers } from '../hooks'
import { addMonths, toMonthStr } from '../month'
import { MonthSelector } from '../components/MonthCalendar'
import { ManitoConfig, ManitoAssignment, PART_LABELS } from '../types'
import { MANITO_COLLECTION, manitoAssignmentId, drawManito } from '../firebase/manito'
import './ManitoManagePage.css'

export default function ManitoManagePage() {
  const { currentUser } = useAuth()
  const isManager = currentUser?.role === 'manager'

  const [selectedMonth, setSelectedMonth] = useState(() => toMonthStr(new Date()))
  const { members: loadedMembers, offline: membersOffline, failed: membersFailed } = useMembers(isManager)
  // 일부만 있을 수 있는 캐시 명단으로 추첨하면 안 된다. 비어 있으면 저장·추첨 버튼이 잠긴다
  const members = loadedMembers && !membersOffline ? loadedMembers : []
  const [participantIds, setParticipantIds] = useState<string[]>([])
  // 서버에 저장된 명단 — 명단이 바뀌었는지 판단해 기존 추첨을 무효화하는 데 쓴다
  const [serverRoster, setServerRoster] = useState<string[]>([])
  const [drawnAt, setDrawnAt] = useState<string | null>(null)
  const [pairs, setPairs] = useState<Record<string, string>>({})
  const [showResult, setShowResult] = useState(false)
  const [loading, setLoading] = useState(true)
  const [busy, setBusy] = useState(false)
  const [message, setMessage] = useState('')

  useEffect(() => {
    if (!isManager) return
    let cancelled = false

    const load = async () => {
      setLoading(true)
      setMessage('')
      setShowResult(false)
      // 월이 바뀌면 이전 달 값이 남지 않도록 먼저 비운다 (로딩 실패 시 잔상 방지)
      setParticipantIds([])
      setServerRoster([])
      setDrawnAt(null)
      setPairs({})

      try {
        // 캐시로 보면 다른 매니저가 이미 추첨한 것을 모르고 덮어쓸 수 있어 서버에서만 읽는다
        const configSnap = await getDocFromServer(doc(db, MANITO_COLLECTION, selectedMonth))
        const config = configSnap.exists() ? (configSnap.data() as ManitoConfig) : null
        const ids = config?.participantIds ?? []

        const loadedPairs: Record<string, string> = {}
        if (config?.drawnAt && ids.length > 0) {
          const snaps = await Promise.all(
            ids.map(id => getDocFromServer(doc(db, MANITO_COLLECTION, manitoAssignmentId(selectedMonth, id))))
          )
          snaps.forEach(snap => {
            if (!snap.exists()) return
            const { userId, targetId } = snap.data() as ManitoAssignment
            loadedPairs[userId] = targetId
          })
        }

        if (cancelled) return
        setParticipantIds(ids)
        setServerRoster(ids)
        setDrawnAt(config?.drawnAt ?? null)
        setPairs(loadedPairs)
        setLoading(false)
      } catch (e) {
        // loading 을 그대로 둬 저장·추첨 버튼을 잠근다 (기존 추첨을 모르는 채 덮어쓰면 안 된다)
        console.error(e)
        if (!cancelled) setMessage('마니또 정보를 불러오지 못했습니다. 연결을 확인한 뒤 페이지를 다시 열어 주세요.')
      }
    }

    load()
    return () => {
      cancelled = true
    }
  }, [isManager, selectedMonth])

  const toggleParticipant = (id: string) => {
    setParticipantIds(prev => (prev.includes(id) ? prev.filter(x => x !== id) : [...prev, id]))
  }

  const toggleAll = () => {
    setParticipantIds(prev => (prev.length === members.length ? [] : members.map(m => m.id)))
  }

  const configRef = () => doc(db, MANITO_COLLECTION, selectedMonth)

  const deleteAssignments = (tx: Transaction, ids: string[]) =>
    ids.forEach(id => tx.delete(doc(db, MANITO_COLLECTION, manitoAssignmentId(selectedMonth, id))))

  // 페이지를 연 뒤에 다른 매니저가 추첨했거나, 추첨은 됐는데 응답만 끊겼으면 덮어쓰지 않고 실패한다
  const assertDrawUnchanged = async (tx: Transaction) => {
    const snap = await tx.get(configRef())
    if ((snap.data()?.drawnAt ?? null) !== drawnAt) throw new Error('추첨 상태가 바뀌었습니다.')
  }

  const sameRoster = (a: string[], b: string[]) =>
    a.length === b.length && [...a].sort().join() === [...b].sort().join()

  const handleSave = async () => {
    // 명단이 바뀌면 기존 추첨은 짝이 깨진 상태이므로 배정 문서와 drawnAt을 함께 지운다
    const invalidate = !!drawnAt && !sameRoster(participantIds, serverRoster)
    if (invalidate && !window.confirm('명단을 바꾸면 이번 달 추첨 결과가 삭제됩니다. 계속할까요?')) return
    setBusy(true)
    setMessage('')
    try {
      const now = new Date().toISOString()
      await writeOnline(async tx => {
        await assertDrawUnchanged(tx)
        if (invalidate) deleteAssignments(tx, members.map(m => m.id))
        tx.set(
          configRef(),
          { month: selectedMonth, participantIds, updatedAt: now, ...(invalidate ? { drawnAt: deleteField() } : {}) },
          { merge: true }
        )
      })
      setServerRoster(participantIds)
      if (invalidate) {
        setDrawnAt(null)
        setPairs({})
      }
      setMessage(invalidate ? '명단을 저장했습니다. 다시 추첨해 주세요.' : '참가자 명단을 저장했습니다.')
    } catch (e) {
      console.error(e)
      setMessage('저장을 확인하지 못했습니다. 연결을 확인하고, 페이지를 다시 열어 현재 상태를 본 뒤 다시 시도해 주세요.')
    } finally {
      setBusy(false)
    }
  }

  const handleDraw = async () => {
    if (participantIds.length < 2) {
      setMessage('참가자를 2명 이상 선택해 주세요.')
      return
    }
    if (drawnAt && !window.confirm('이미 추첨된 달입니다. 다시 추첨하면 기존 결과가 사라집니다. 계속할까요?')) {
      return
    }

    setBusy(true)
    setMessage('')
    try {
      const result = drawManito(participantIds)
      const now = new Date().toISOString()
      await writeOnline(async tx => {
        await assertDrawUnchanged(tx)

        // 참가자가 아닌 부원의 이전 배정 문서 정리 (참가자 문서는 아래 set이 덮어쓴다)
        deleteAssignments(tx, members.filter(m => !participantIds.includes(m.id)).map(m => m.id))

        Object.entries(result).forEach(([userId, targetId]) => {
          const assignment: ManitoAssignment = { month: selectedMonth, userId, targetId, createdAt: now }
          tx.set(doc(db, MANITO_COLLECTION, manitoAssignmentId(selectedMonth, userId)), assignment)
        })

        tx.set(
          configRef(),
          { month: selectedMonth, participantIds, drawnAt: now, updatedAt: now },
          { merge: true }
        )
      })
      setPairs(result)
      setDrawnAt(now)
      setServerRoster(participantIds)
      setMessage(`${participantIds.length}명 추첨을 완료했습니다.`)
    } catch (e) {
      console.error(e)
      setMessage('추첨을 확인하지 못했습니다. 연결을 확인하고, 페이지를 다시 열어 현재 상태를 본 뒤 다시 시도해 주세요.')
    } finally {
      setBusy(false)
    }
  }

  const memberName = (id: string) => members.find(m => m.id === id)?.name ?? '(알 수 없음)'

  if (!isManager) {
    return (
      <div className="manito-manage-page">
        <div className="access-denied">
          <h2>접근 권한 없음</h2>
          <p>매니저만 마니또를 관리할 수 있습니다.</p>
          <Link to="/" className="btn-primary">홈으로 돌아가기</Link>
        </div>
      </div>
    )
  }

  return (
    <div className="manito-manage-page">
      <header className="page-header">
        <Link to="/" className="back-btn">&larr; 뒤로</Link>
        <h1>마니또 관리</h1>
      </header>

      <main className="page-content">
        <MonthSelector
          month={selectedMonth}
          onChange={delta => setSelectedMonth(addMonths(selectedMonth, delta))}
          disabled={busy}
        />

        {!loading && (
          <div className="draw-status">
            {drawnAt
              ? `추첨 완료 · ${new Date(drawnAt).toLocaleString('ko-KR')}`
              : '아직 추첨하지 않았습니다.'}
          </div>
        )}

        <section className="participants-section">
          <div className="section-head">
            <h2>참가자 ({participantIds.length}/{members.length})</h2>
            <button className="btn-small" onClick={toggleAll} disabled={busy || members.length === 0}>
              {participantIds.length === members.length && members.length > 0 ? '전체 해제' : '전체 선택'}
            </button>
          </div>

          {loading ? (
            !message && <p className="loading-text">로딩 중...</p>
          ) : members.length === 0 ? (
            <p className="empty-text">
              {membersFailed || membersOffline ? '부원 목록을 불러오지 못했습니다. 연결되면 자동으로 다시 불러옵니다.' : '로딩 중...'}
            </p>
          ) : (
            <div className="member-list">
              {members.map(member => (
                <label key={member.id} className={`member-row ${participantIds.includes(member.id) ? 'checked' : ''}`}>
                  <input
                    type="checkbox"
                    checked={participantIds.includes(member.id)}
                    onChange={() => toggleParticipant(member.id)}
                    disabled={busy}
                  />
                  <span className="member-name">{member.name}</span>
                  <span className="member-part">{PART_LABELS[member.part]}</span>
                </label>
              ))}
            </div>
          )}
        </section>

        {/* 부원이 많으면 목록이 길어지므로, 누른 버튼 바로 위에 결과를 보여준다 */}
        {message && <p className="form-message" role="status">{message}</p>}

        <div className="action-buttons">
          <button className="btn-secondary" onClick={handleSave} disabled={busy || loading || members.length === 0}>
            저장
          </button>
          <button className="btn-primary" onClick={handleDraw} disabled={busy || loading || members.length === 0 || participantIds.length < 2}>
            {drawnAt ? '다시 추첨' : '추첨 실행'}
          </button>
        </div>

        {drawnAt && Object.keys(pairs).length > 0 && (
          <section className="result-section">
            <div className="section-head">
              <h2>추첨 결과</h2>
              <button className="btn-small" onClick={() => setShowResult(v => !v)}>
                {showResult ? '가리기' : '결과 보기'}
              </button>
            </div>
            {showResult ? (
              <div className="pair-list">
                {Object.entries(pairs).map(([userId, targetId]) => (
                  <div key={userId} className="pair-row">
                    <span className="pair-giver">{memberName(userId)}</span>
                    <span className="pair-arrow">→</span>
                    <span className="pair-target">{memberName(targetId)}</span>
                  </div>
                ))}
              </div>
            ) : (
              <p className="empty-text">결과를 보면 마니또가 공개됩니다.</p>
            )}
          </section>
        )}
      </main>
    </div>
  )
}
