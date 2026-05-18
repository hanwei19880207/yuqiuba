import { useEffect, useState } from 'react'
import Taro, { useDidShow } from '@tarojs/taro'
import { View, Text, Image } from '@tarojs/components'
import { fetchMyVenues } from '../../services/venue'
import { resolveCloudFileUrls } from '../../services/cloud-file'
import { isLoggedIn } from '../../services/user'
import type { Venue } from '../../types'
import './index.scss'
import { useSharePage } from '../../services/share'

const fallbackVenue = '/assets/images/venue-1.jpg'

const STATUS_TEXT: Record<string, string> = {
  pending: '审核中',
  approved: '已通过',
  rejected: '已驳回',
}

function cleanImageRef(v: any): string {
  if (typeof v !== 'string' || !v) return ''
  if (v.startsWith('cloud://') || v.startsWith('https://')) return v
  return ''
}

export default function MyVenues() {
  useSharePage(() => ({ title: '我的场馆 · 来拼球', path: '/pages/my-venues/index' }))

  const [venues, setVenues] = useState<Venue[]>([])
  const [loading, setLoading] = useState(true)

  const [loadError, setLoadError] = useState('')

  const load = async () => {
    if (!isLoggedIn()) {
      setLoading(false)
      return
    }
    setLoading(true)
    setLoadError('')
    try {
      const list = await fetchMyVenues()
      const cleaned = list.map(v => ({ ...v, image: cleanImageRef(v.image) }))
      const ids = cleaned.map(v => v.image).filter(img => img && img.startsWith('cloud://'))
      if (ids.length > 0) {
        const resolved = await resolveCloudFileUrls(ids)
        const map: Record<string, string> = {}
        ids.forEach((id, i) => { if (resolved[i]) map[id] = resolved[i] })
        cleaned.forEach(v => { if (v.image && map[v.image]) v.image = map[v.image] })
      }
      setVenues(cleaned)
    } catch (e: any) {
      setLoadError(e?.message || '加载失败')
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => { load() }, [])
  useDidShow(() => { load() })

  const handleEdit = (v: Venue) => {
    const id = v.id || (v as any)._id
    Taro.navigateTo({ url: `/pages/edit-venue/index?venueId=${id}` })
  }

  const handleRegister = () => {
    Taro.navigateTo({ url: '/pages/venue-register/index' })
  }

  if (loading) {
    return <View className="my-venues"><View className="loading"><Text>加载中...</Text></View></View>
  }

  if (!isLoggedIn()) {
    return (
      <View className="my-venues">
        <View className="empty">
          <Text className="empty-text">请先登录后查看你的场馆</Text>
        </View>
      </View>
    )
  }

  if (loadError) {
    return (
      <View className="my-venues">
        <View className="empty">
          <Text className="empty-text">加载失败：{loadError}</Text>
          <View className="empty-btn" onClick={load}><Text>重试</Text></View>
        </View>
      </View>
    )
  }

  return (
    <View className="my-venues">
      {venues.length === 0 ? (
        <View className="empty">
          <Text className="empty-text">还没有申请入驻的场馆</Text>
          <View className="empty-btn" onClick={handleRegister}><Text>申请入驻</Text></View>
        </View>
      ) : (
        <>
          <View className="my-venues__list">
            {venues.map(v => (
              <View key={v.id} className="venue-card" onClick={() => handleEdit(v)}>
                <Image className="venue-card__img" src={v.image || fallbackVenue} mode="aspectFill" />
                <View className="venue-card__body">
                  <View className="venue-card__header">
                    <Text className="venue-card__name">{v.name}</Text>
                    <View className={`status status--${v.status || 'pending'}`}>
                      <Text>{STATUS_TEXT[v.status || 'pending']}</Text>
                    </View>
                  </View>
                  {v.address && <Text className="venue-card__addr">📍 {v.address}</Text>}
                  {(v as any).rejectReason && (
                    <Text className="venue-card__reject">驳回原因：{(v as any).rejectReason}</Text>
                  )}
                  <View className="venue-card__action">
                    <Text className="edit-link">编辑信息 ›</Text>
                  </View>
                </View>
              </View>
            ))}
          </View>
          <View className="my-venues__add" onClick={handleRegister}>
            <Text>+ 申请新场馆</Text>
          </View>
        </>
      )}
    </View>
  )
}
