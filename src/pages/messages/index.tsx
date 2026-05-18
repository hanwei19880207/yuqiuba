import { useState } from 'react'
import Taro, { usePullDownRefresh, useDidShow } from '@tarojs/taro'
import { View, Text } from '@tarojs/components'
import { fetchNotifications, markNotificationRead, markAllNotificationsRead, Notification } from '../../services/notification'
import { isLoggedIn } from '../../services/user'
import './index.scss'
import { useSharePage } from '../../services/share'

const ICONS: Record<string, string> = {
  like: '❤️',
  comment: '💬',
  match: '🎾',
  system: '📢',
}

export default function Messages() {
  useSharePage(() => ({ title: '来拼球 · 找球友 / 订场馆 / 约一场', path: '/pages/messages/index' }))

  const [notifications, setNotifications] = useState<Notification[]>([])
  const [loading, setLoading] = useState(true)

  const loadNotifications = async () => {
    if (!isLoggedIn()) {
      setNotifications([])
      setLoading(false)
      return
    }
    try {
      const data = await fetchNotifications()
      setNotifications(data)
    } catch {
      setNotifications([])
    }
    setLoading(false)
  }

  useDidShow(() => {
    loadNotifications()
  })

  usePullDownRefresh(() => {
    loadNotifications().then(() => Taro.stopPullDownRefresh())
  })

  const markAllRead = async () => {
    try {
      await markAllNotificationsRead()
      setNotifications(prev => prev.map(n => ({ ...n, read: true })))
      Taro.showToast({ title: '全部已读', icon: 'success' })
    } catch {
      Taro.showToast({ title: '操作失败', icon: 'none' })
    }
  }

  const handleTap = async (n: Notification) => {
    if (!n.read) {
      try {
        await markNotificationRead(n.id)
        setNotifications(prev => prev.map(item => item.id === n.id ? { ...item, read: true } : item))
      } catch {}
    }
    if (!n.targetId) return
    if (n.type === 'like' || n.type === 'comment') {
      Taro.navigateTo({ url: `/pages/post-detail/index?id=${n.targetId}&source=cloud` })
    } else if (n.type === 'match') {
      Taro.navigateTo({ url: `/pages/match-detail/index?id=${n.targetId}&source=cloud` })
    }
  }

  const unreadCount = notifications.filter(n => !n.read).length

  if (loading) {
    return (
      <View className="messages">
        <View className="loading"><Text>加载中...</Text></View>
      </View>
    )
  }

  return (
    <View className="messages">
      <View className="messages-header">
        <Text className="header-title">消息 {unreadCount > 0 ? `(${unreadCount})` : ''}</Text>
        {unreadCount > 0 && (
          <View className="mark-read" onClick={markAllRead}>
            <Text>全部已读</Text>
          </View>
        )}
      </View>

      {notifications.length === 0 ? (
        <View className="empty-state">
          <Text className="empty-icon">📭</Text>
          <Text className="empty-text">{isLoggedIn() ? '暂无消息' : '请先登录'}</Text>
        </View>
      ) : (
        <View className="notification-list">
          {notifications.map(n => (
            <View key={n.id} className={`notification-item ${!n.read ? 'notification-item--unread' : ''}`} onClick={() => handleTap(n)}>
              <Text className="notification-icon">{ICONS[n.type] || '📢'}</Text>
              <View className="notification-body">
                <Text className="notification-title">{n.title}</Text>
                <Text className="notification-content">{n.content}</Text>
                <Text className="notification-time">{n.time}</Text>
              </View>
              {!n.read && <View className="unread-dot" />}
            </View>
          ))}
        </View>
      )}
    </View>
  )
}
