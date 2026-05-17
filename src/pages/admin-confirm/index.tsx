import { useState, useEffect } from 'react'
import Taro, { getCurrentInstance } from '@tarojs/taro'
import { View, Text, Image } from '@tarojs/components'
import { getProfile, isLoggedIn } from '../../services/user'
import type { User } from '../../types'
import './index.scss'

export default function AdminConfirm() {
  const [scene, setScene] = useState('')
  const [user, setUser] = useState<User | null>(null)
  const [confirming, setConfirming] = useState(false)
  const [result, setResult] = useState<'success' | 'error' | ''>('')
  const [errorMsg, setErrorMsg] = useState('')

  useEffect(() => {
    const params = getCurrentInstance().router?.params
    const s = params?.scene || ''
    setScene(s)

    if (isLoggedIn()) {
      getProfile().then(p => { if (p) setUser(p) })
    }
  }, [])

  const handleConfirm = async () => {
    if (!scene || confirming) return
    if (!isLoggedIn()) {
      Taro.showToast({ title: '请先登录', icon: 'none' })
      return
    }
    setConfirming(true)

    try {
      const res = await Taro.cloud.callFunction({
        name: 'admin-auth',
        data: { action: 'confirmScene', scene },
      }) as any
      const data = res.result
      if (data.errCode === 0) {
        setResult('success')
      } else {
        setResult('error')
        setErrorMsg(data.errMsg || '确认失败')
      }
    } catch {
      setResult('error')
      setErrorMsg('网络错误，请重试')
    } finally {
      setConfirming(false)
    }
  }

  const isUrl = (str: string) => str && (str.startsWith('http') || str.startsWith('cloud://'))

  return (
    <View className="admin-confirm">
      <View className="admin-confirm__card">
        {result === 'success' ? (
          <View className="result-box">
            <Text className="result-icon">✅</Text>
            <Text className="result-text">登录确认成功</Text>
            <Text className="result-hint">请返回管理后台页面</Text>
          </View>
        ) : result === 'error' ? (
          <View className="result-box">
            <Text className="result-icon">❌</Text>
            <Text className="result-text">{errorMsg}</Text>
            <View className="retry-btn" onClick={() => setResult('')}>
              <Text>重试</Text>
            </View>
          </View>
        ) : (
          <>
            <Text className="title">管理后台登录确认</Text>
            <View className="user-info">
              {user && isUrl(user.avatar) ? (
                <Image className="user-avatar" src={user.avatar} mode="aspectFill" />
              ) : (
                <View className="user-avatar user-avatar--emoji">
                  <Text>{user?.avatar || '🎾'}</Text>
                </View>
              )}
              <Text className="user-name">{user?.name || '未登录'}</Text>
            </View>
            <Text className="hint">确认以当前账号登录管理后台？</Text>
            <View className={`confirm-btn ${confirming ? 'confirm-btn--disabled' : ''}`} onClick={handleConfirm}>
              <Text>{confirming ? '确认中...' : '确认登录'}</Text>
            </View>
          </>
        )}
      </View>
    </View>
  )
}
