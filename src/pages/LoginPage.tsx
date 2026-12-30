import { useState } from 'react'
import { FirebaseError } from 'firebase/app'
import { useAuth } from '../context/AuthContext'
import { Part, PART_LABELS } from '../types'
import './LoginPage.css'

export default function LoginPage() {
  const { signIn, signUp } = useAuth()
  const [isLogin, setIsLogin] = useState(true)
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [name, setName] = useState('')
  const [part, setPart] = useState<Part>('vocal')
  const [birthday, setBirthday] = useState('')
  const [error, setError] = useState('')
  const [loading, setLoading] = useState(false)

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault()
    setError('')
    setLoading(true)

    try {
      if (isLogin) {
        await signIn(email, password)
      } else {
        await signUp(email, password, name, part, birthday)
      }
    } catch (err) {
      // Firebase 가 준 오류는 영어 코드라 그대로 보여주지 않는다. 직접 던진 오류에는 해결 방법이 적혀 있다
      setError(err instanceof Error && !(err instanceof FirebaseError)
        ? err.message
        : `${isLogin ? '로그인' : '회원가입'}하지 못했습니다. 이메일과 비밀번호, 인터넷 연결을 확인해 주세요.`)
    } finally {
      setLoading(false)
    }
  }

  return (
    <div className="login-page">
      <div className="login-container">
        <h1 className="login-title">Dizzying F.O.G.I.</h1>
        <p className="login-subtitle">심한 화음 고품질의 락.</p>

        <form onSubmit={handleSubmit} className="login-form">
          {!isLogin && (
            <>
              <div className="form-group">
                <label htmlFor="name">이름</label>
                <input
                  type="text"
                  id="name"
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  placeholder="이름을 입력하세요"
                  required={!isLogin}
                />
              </div>
              <div className="form-group">
                <label htmlFor="part">파트</label>
                <select
                  id="part"
                  value={part}
                  onChange={(e) => setPart(e.target.value as Part)}
                >
                  {Object.entries(PART_LABELS).map(([key, label]) => (
                    <option key={key} value={key}>{label}</option>
                  ))}
                </select>
              </div>
              <div className="form-group">
                <label htmlFor="birthday">생일</label>
                <input
                  type="date"
                  id="birthday"
                  value={birthday}
                  onChange={(e) => setBirthday(e.target.value)}
                  required={!isLogin}
                />
              </div>
            </>
          )}

          <div className="form-group">
            <label htmlFor="email">이메일</label>
            <input
              type="email"
              id="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="이메일을 입력하세요"
              required
            />
          </div>

          <div className="form-group">
            <label htmlFor="password">비밀번호</label>
            <input
              type="password"
              id="password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder="비밀번호를 입력하세요"
              required
              minLength={6}
            />
          </div>

          {error && <p className="error-message">{error}</p>}

          <button type="submit" className="btn-primary login-btn" disabled={loading}>
            {loading ? '처리 중...' : isLogin ? '로그인' : '회원가입'}
          </button>
        </form>

        <button
          className="toggle-btn"
          onClick={() => {
            setIsLogin(!isLogin)
            setError('')
          }}
        >
          {isLogin ? '계정이 없으신가요? 회원가입' : '이미 계정이 있으신가요? 로그인'}
        </button>
      </div>
    </div>
  )
}
