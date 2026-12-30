import { createContext, useContext, useState, useEffect, ReactNode } from 'react'
import { FirebaseError } from 'firebase/app'
import {
  signInWithEmailAndPassword,
  createUserWithEmailAndPassword,
  signOut as firebaseSignOut,
  onAuthStateChanged,
  User as FirebaseUser
} from 'firebase/auth'
import {
  doc, getDoc, setDoc, clearIndexedDbPersistence, terminate, waitForPendingWrites
} from 'firebase/firestore'
import { auth, db } from '../firebase/config'
import { disableDeviceNotifications } from '../firebase/fcm'
import { withId } from '../firebase/queries'
import { User, UserRole, Part } from '../types'

interface AuthContextType {
  currentUser: User | null
  firebaseUser: FirebaseUser | null
  loading: boolean
  signIn: (email: string, password: string) => Promise<void>
  signUp: (email: string, password: string, name: string, part: Part, birthday: string) => Promise<void>
  signOut: () => Promise<void>
}

const AuthContext = createContext<AuthContextType | null>(null)

export function useAuth() {
  const context = useContext(AuthContext)
  if (!context) {
    throw new Error('useAuth must be used within an AuthProvider')
  }
  return context
}

// 사용자 문서가 없으면 null (가입이 거절됐거나 가입 도중 끊긴 계정)
async function loadProfile(uid: string): Promise<User | null> {
  const userDoc = await getDoc(doc(db, 'users', uid))
  return userDoc.exists() ? withId<User>(userDoc) : null
}

// 가입이 거절됐거나 도중에 끊기면 로그인 계정만 남아 같은 이메일로 새 계정을 만들 수 없다.
// 그 계정의 비밀번호를 알면 본인이므로, 로그인해서 가입 신청을 이어서 한다.
async function createOrResumeAccount(email: string, password: string): Promise<FirebaseUser> {
  try {
    return (await createUserWithEmailAndPassword(auth, email, password)).user
  } catch (error) {
    if (!(error instanceof FirebaseError) || error.code !== 'auth/email-already-in-use') throw error
    try {
      return (await signInWithEmailAndPassword(auth, email, password)).user
    } catch (signInError) {
      const wrongPassword = signInError instanceof FirebaseError &&
        ['auth/invalid-credential', 'auth/wrong-password'].includes(signInError.code)
      throw wrongPassword
        ? new Error('이미 가입된 이메일입니다. 이전에 가입할 때 쓴 비밀번호를 입력해 주세요.')
        : signInError
    }
  }
}

// 한 탭에서 로그아웃하며 기기 데이터를 지우면, 열려 있는 다른 탭의 Firestore 도 멈춘다. 그 탭들에 새로 시작하라고 알리는 키
const CACHE_CLEARED_KEY = 'cacheCleared'

interface AuthProviderProps {
  children: ReactNode
}

export function AuthProvider({ children }: AuthProviderProps) {
  const [currentUser, setCurrentUser] = useState<User | null>(null)
  const [firebaseUser, setFirebaseUser] = useState<FirebaseUser | null>(null)
  const [loading, setLoading] = useState(true)

  useEffect(() => {
    const unsubscribe = onAuthStateChanged(auth, async (user) => {
      setFirebaseUser(user)

      // 오프라인·규칙 오류로 getDoc이 실패해도 로딩은 반드시 끝내야 한다
      // (안 그러면 PWA가 '로딩 중...' 스피너에서 영구 정지한다)
      try {
        if (user) {
          setCurrentUser(await loadProfile(user.uid))
        } else {
          setCurrentUser(null)
        }
      } catch (error) {
        console.error('사용자 정보 로드 실패:', error)
        setCurrentUser(null)
      } finally {
        setLoading(false)
      }
    })

    // storage 이벤트는 값을 쓴 탭에는 오지 않고 다른 탭에만 온다
    const restartIfCleared = (e: StorageEvent) => {
      if (e.key === CACHE_CLEARED_KEY) window.location.replace('/')
    }
    window.addEventListener('storage', restartIfCleared)

    return () => {
      unsubscribe()
      window.removeEventListener('storage', restartIfCleared)
    }
  }, [])

  const signIn = async (email: string, password: string) => {
    const { user } = await signInWithEmailAndPassword(auth, email, password)
    const profile = await loadProfile(user.uid)
    // users 문서가 없는 계정은 들어갈 수 없다 — 아무 반응 없이 로그인 화면에 머무는 대신 방법을 알려 준다
    if (!profile) {
      await firebaseSignOut(auth)
      throw new Error('가입 신청 정보가 없는 계정입니다. 같은 이메일과 비밀번호로 회원가입을 하면 다시 신청할 수 있습니다.')
    }
    // 앱을 켤 때 사용자 정보를 못 불러왔으면 로그인 세션은 그대로라, 다시 로그인해도 onAuthStateChanged 가 불리지 않는다
    setCurrentUser(profile)
  }

  const signUp = async (email: string, password: string, name: string, part: Part, birthday: string) => {
    const user = await createOrResumeAccount(email, password)

    // 이미 신청했거나 승인된 계정이면 그대로 들어간다 (신청 내용을 덮어쓰지 않는다)
    const existing = await loadProfile(user.uid)
    if (existing) {
      setCurrentUser(existing)
      return
    }

    // 매니저가 승인하기 전까지는 대기 상태 (firestore.rules 가 'pending' 으로만 생성을 허용한다)
    const role: UserRole = 'pending'

    const userData: Omit<User, 'id'> = {
      name,
      email,
      role,
      part,
      birthday,
      createdAt: new Date().toISOString()
    }

    await setDoc(doc(db, 'users', user.uid), userData)
    setCurrentUser({ id: user.uid, ...userData })
  }

  const signOut = async () => {
    // 아래에서 기기에 보관한 데이터를 지우므로, 아직 서버로 보내지 못한 기록(오프라인 출석 체크 등)이 있으면 먼저 묻는다.
    // 확인 자체가 실패해도 로그아웃은 할 수 있어야 하므로 '못 보낸 기록이 있음'으로 본다
    const allSent = await Promise.race([
      (async () => waitForPendingWrites(db))().then(() => true, () => false),
      new Promise<boolean>((resolve) => setTimeout(() => resolve(false), 3000))
    ])
    if (!allSent && !window.confirm('아직 저장하지 못한 기록이 있습니다. 로그아웃하면 사라집니다. 그래도 로그아웃할까요?')) return

    // 로그아웃한 계정의 알림이 이 기기로 계속 오지 않도록 이 기기의 토큰을 지운다.
    // 실패하거나 오래 걸려도 로그아웃을 막지 않는다 (3초만 기다린다)
    if (currentUser) {
      await Promise.race([
        disableDeviceNotifications(currentUser.id).catch((error) => console.error('알림 해제 실패:', error)),
        new Promise((resolve) => setTimeout(resolve, 3000))
      ])
    }
    await firebaseSignOut(auth)
    setLoading(true) // 정리가 끝나기 전에 로그인 화면을 쓰지 못하게 한다

    // 부원들의 이메일·생일이 공용 기기에 남지 않게 지운다. 종료한 Firestore 는 다시 쓸 수 없으므로 앱을 새로 연다.
    // 진행 중이던 요청이 끝나야 지워진다. 15초가 지나면 지우지 못했더라도 넘어간다 (다음 로그아웃 때 지워진다)
    try {
      await Promise.race([
        terminate(db).then(() => clearIndexedDbPersistence(db)),
        new Promise((resolve) => setTimeout(resolve, 15000))
      ])
    } catch (error) {
      console.error('기기에 저장된 데이터 삭제 실패:', error)
    } finally {
      localStorage.setItem(CACHE_CLEARED_KEY, String(Date.now()))
      window.location.replace('/') // 오프라인에서도 열리는 주소는 '/' 뿐이다 (sw.ts 의 precache)
    }
  }

  const value: AuthContextType = {
    currentUser,
    firebaseUser,
    loading,
    signIn,
    signUp,
    signOut
  }

  return (
    <AuthContext.Provider value={value}>
      {children}
    </AuthContext.Provider>
  )
}
