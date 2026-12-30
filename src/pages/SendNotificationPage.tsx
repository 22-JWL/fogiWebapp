import { useState } from 'react'
import { Link } from 'react-router-dom'
import { onSnapshot, DocumentReference, DocumentData } from 'firebase/firestore'
import { useAuth } from '../context/AuthContext'
import { requestPush } from '../firebase/fcm'
import { Part, PART_LABELS } from '../types'
import './SendNotificationPage.css'

// 서버(Cloud Functions)가 발송 결과를 기록할 때까지 기다린다.
// 20초 안에 결과가 확정되지 않거나 문서를 읽지 못하면 null (리스너는 어느 경우든 해제한다)
function waitForSendResult(ref: DocumentReference): Promise<DocumentData | null> {
  return new Promise((resolve) => {
    const finish = (data: DocumentData | null) => {
      clearTimeout(timer)
      unsubscribe()
      resolve(data)
    }
    const timer = setTimeout(() => finish(null), 20000)
    const unsubscribe = onSnapshot(
      ref,
      (snapshot) => {
        const data = snapshot.data()
        if (data && data.status !== 'pending' && data.status !== 'sending') finish(data)
      },
      () => finish(null)
    )
  })
}

export default function SendNotificationPage() {
  const { currentUser } = useAuth()
  const [title, setTitle] = useState('')
  const [content, setContent] = useState('')
  const [targetType, setTargetType] = useState<'all' | 'parts'>('all')
  const [selectedParts, setSelectedParts] = useState<Part[]>([])
  const [loading, setSending] = useState(false)
  const [result, setResult] = useState<{ success: boolean; message: string } | null>(null)

  // 매니저가 아니면 접근 불가
  if (!currentUser || currentUser.role !== 'manager') {
    return (
      <div className="send-page">
        <div className="access-denied">
          <h2>접근 권한 없음</h2>
          <p>매니저만 공지사항을 발송할 수 있습니다.</p>
          <Link to="/" className="btn-primary">홈으로 돌아가기</Link>
        </div>
      </div>
    )
  }

  const handlePartToggle = (part: Part) => {
    setSelectedParts(prev =>
      prev.includes(part)
        ? prev.filter(p => p !== part)
        : [...prev, part]
    )
  }

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault()
    setResult(null)
    setSending(true)

    try {
      const notificationRef = await requestPush({
        title,
        body: content,
        createdBy: currentUser.id,
        targetParts: targetType === 'parts' ? selectedParts : undefined
      })

      // 문서 저장만으로는 발송된 것이 아니다. 서버가 실제로 보냈는지 확인한 뒤에 결과를 알린다
      const sendResult = await waitForSendResult(notificationRef)

      if (sendResult?.status === 'sent' && sendResult.successCount > 0) {
        setResult({
          success: true,
          message: `기기 ${sendResult.successCount}대에 알림을 발송했습니다.` +
            (sendResult.failureCount > 0 ? ` (${sendResult.failureCount}대는 실패)` : '')
        })

        // 폼 초기화 (발송이 확인됐을 때만. 확인되지 않았으면 작성한 내용을 남겨 둔다)
        setTitle('')
        setContent('')
        setTargetType('all')
        setSelectedParts([])
      } else if (sendResult?.status === 'no_tokens') {
        setResult({
          success: false,
          message: '알림을 받을 대상이 없습니다. (알림 활성화한 멤버가 없음)'
        })
      } else if (sendResult) {
        // status: 'error', 또는 'sent' 지만 한 대도 성공하지 못한 경우
        setResult({
          success: false,
          message: '알림 발송에 실패했습니다. 공지가 전달되지 않았으니 다른 방법으로도 알려 주세요.'
        })
      } else {
        setResult({
          success: false,
          message: '발송 요청은 저장됐지만 서버에서 발송 확인을 받지 못했습니다. 알림이 전달되지 않았을 수 있으니 다른 방법으로도 공지해 주세요.'
        })
      }
    } catch (error) {
      console.error('알림 발송 오류:', error)
      setResult({
        success: false,
        message: '발송 여부를 확인하지 못했습니다. 이미 발송됐을 수 있으니, 알림이 도착했는지 확인한 뒤 다시 보내 주세요.'
      })
    } finally {
      setSending(false)
    }
  }

  return (
    <div className="send-page">
      <header className="send-header">
        <Link to="/" className="back-btn">&larr; 뒤로</Link>
        <h1>공지사항 발송</h1>
      </header>

      <main className="send-content">
        <form onSubmit={handleSubmit} className="send-form">
          <div className="form-group">
            <label htmlFor="title">제목</label>
            <input
              type="text"
              id="title"
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="알림 제목을 입력하세요"
              required
              maxLength={100}
            />
          </div>

          <div className="form-group">
            <label htmlFor="content">내용</label>
            <textarea
              id="content"
              value={content}
              onChange={(e) => setContent(e.target.value)}
              placeholder="알림 내용을 입력하세요"
              required
              rows={4}
              maxLength={500}
            />
          </div>

          <div className="form-group">
            <label>발송 대상</label>
            <div className="target-options">
              <label className="radio-option">
                <input
                  type="radio"
                  name="targetType"
                  value="all"
                  checked={targetType === 'all'}
                  onChange={() => setTargetType('all')}
                />
                <span>전체 멤버</span>
              </label>
              <label className="radio-option">
                <input
                  type="radio"
                  name="targetType"
                  value="parts"
                  checked={targetType === 'parts'}
                  onChange={() => setTargetType('parts')}
                />
                <span>특정 파트만</span>
              </label>
            </div>
          </div>

          {targetType === 'parts' && (
            <div className="form-group">
              <label>파트 선택</label>
              <div className="parts-grid">
                {Object.entries(PART_LABELS).map(([key, label]) => (
                  <label key={key} className="checkbox-option">
                    <input
                      type="checkbox"
                      checked={selectedParts.includes(key as Part)}
                      onChange={() => handlePartToggle(key as Part)}
                    />
                    <span>{label}</span>
                  </label>
                ))}
              </div>
            </div>
          )}

          {result && (
            <div className={`result-message ${result.success ? 'success' : 'error'}`}>
              {result.message}
            </div>
          )}

          <button
            type="submit"
            className="btn-primary send-btn"
            disabled={loading || (targetType === 'parts' && selectedParts.length === 0)}
          >
            {loading ? '발송 중...' : '알림 발송'}
          </button>
        </form>
      </main>
    </div>
  )
}
