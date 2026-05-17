import { useState, useEffect, useRef } from 'react'
import Taro from '@tarojs/taro'
import { View, Text, Image } from '@tarojs/components'
import { createLoginScene, checkLoginStatus, isAdminLoggedIn } from '../../../services/admin-auth'
import './index.scss'

export default function AdminLogin() {
  const [qrUrl, setQrUrl] = useState('')
  const [scene, setScene] = useState('')
  const [status, setStatus] = useState<'loading' | 'ready' | 'expired' | 'confirmed'>('loading')
  const timerRef = useRef<any>(null)

  useEffect(() => {
    if (isAdminLoggedIn()) {
      Taro.redirectTo({ url: '/pages/admin/dashboard/index' })
      return
    }
    initLogin()
    return () => { if (timerRef.current) clearInterval(timerRef.current) }
  }, [])

  const initLogin = async () => {
    setStatus('loading')
    try {
      const { scene: s, qrUrl: url } = await createLoginScene()
      setScene(s)
      setQrUrl(url)
      setStatus('ready')
      startPolling(s)
    } catch {
      setStatus('expired')
    }
  }

  const startPolling = (s: string) => {
    if (timerRef.current) clearInterval(timerRef.current)
    timerRef.current = setInterval(async () => {
      try {
        const res = await checkLoginStatus(s)
        if (res.status === 'confirmed') {
          clearInterval(timerRef.current)
          setStatus('confirmed')
          setTimeout(() => {
            Taro.redirectTo({ url: '/pages/admin/dashboard/index' })
          }, 1000)
        } else if (res.status === 'expired') {
          clearInterval(timerRef.current)
          setStatus('expired')
        }
      } catch {}
    }, 2000)
  }

  return (
    <View className="admin-login">
      <View className="admin-login__card">
        <Text className="title">来拼球 · 管理后台</Text>

        {status === 'loading' && (
          <View className="qr-box">
            <Text className="qr-hint">正在生成登录码...</Text>
          </View>
        )}

        {status === 'ready' && (
          <View className="qr-box">
            {qrUrl ? (
              <Image className="qr-image" src={qrUrl} mode="aspectFit" />
            ) : (
              <View className="qr-fallback">
                <Text className="qr-fallback-text">请在微信开发者工具中</Text>
                <Text className="qr-fallback-text">打开小程序页面：</Text>
                <Text className="qr-scene">pages/admin-confirm/index?scene={scene}</Text>
              </View>
            )}
            <Text className="qr-hint">请使用微信扫码登录</Text>
          </View>
        )}

        {status === 'expired' && (
          <View className="qr-box">
            <Text className="qr-hint">二维码已过期</Text>
            <View className="refresh-btn" onClick={initLogin}>
              <Text>刷新二维码</Text>
            </View>
          </View>
        )}

        {status === 'confirmed' && (
          <View className="qr-box">
            <Text className="success-icon">✅</Text>
            <Text className="qr-hint">登录成功，正在跳转...</Text>
          </View>
        )}
      </View>
    </View>
  )
}
