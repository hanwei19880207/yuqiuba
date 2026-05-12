import { getDb } from './db'

export interface Notification {
  id: string
  type: 'like' | 'comment' | 'match' | 'system'
  title: string
  content: string
  time: string
  read: boolean
  targetId?: string
}

function notificationsCollection() {
  return getDb().collection('notifications')
}

function formatTime(val: any): string {
  if (!val) return ''
  if (typeof val === 'string') return val
  if (val instanceof Date) {
    const m = val.getMonth() + 1
    const d = val.getDate()
    const h = val.getHours().toString().padStart(2, '0')
    const min = val.getMinutes().toString().padStart(2, '0')
    return `${m}月${d}日 ${h}:${min}`
  }
  if (val.$date) return formatTime(new Date(val.$date))
  return String(val)
}

export async function fetchNotifications(): Promise<Notification[]> {
  const { data } = await notificationsCollection()
    .orderBy('createdAt', 'desc')
    .limit(20)
    .get()
  return (data as any[]).map(item => ({
    id: item._id,
    type: item.type,
    title: item.title,
    content: item.content,
    time: formatTime(item.createdAt),
    read: item.read || false,
    targetId: item.targetId,
  }))
}

export async function createNotification(targetOpenid: string, type: Notification['type'], title: string, content: string, targetId?: string): Promise<void> {
  const db = getDb()
  await db.collection('notifications').add({
    data: {
      _openid: targetOpenid,
      type,
      title,
      content,
      targetId: targetId || '',
      read: false,
      createdAt: db.serverDate(),
    },
  })
}

export async function markNotificationRead(notificationId: string): Promise<void> {
  await notificationsCollection().doc(notificationId).update({
    data: { read: true },
  })
}

export async function markAllNotificationsRead(): Promise<void> {
  const { data } = await notificationsCollection()
    .where({ read: false })
    .get()
  const tasks = (data as any[]).map(item =>
    notificationsCollection().doc(item._id).update({ data: { read: true } })
  )
  await Promise.all(tasks)
}
