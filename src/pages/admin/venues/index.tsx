import { useState, useEffect } from 'react'
import Taro, { getCurrentInstance } from '@tarojs/taro'
import { View, Text, Image } from '@tarojs/components'
import { isAdminLoggedIn } from '../../../services/admin-auth'
import { fetchAdminVenues } from '../../../services/admin-api'
import type { Venue } from '../../../types'
import './index.scss'

const TABS = [
  { label: '全部', value: 'all' },
  { label: '待审核', value: 'pending' },
  { label: '已通过', value: 'approved' },
  { label: '已拒绝', value: 'rejected' },
]

const STATUS_MAP: Record<string, { text: string; cls: string }> = {
  pending: { text: '待审核', cls: 'status--pending' },
  approved: { text: '已通过', cls: 'status--approved' },
  rejected: { text: '已拒绝', cls: 'status--rejected' },
}

export default function AdminVenues() {
  const [venues, setVenues] = useState<Venue[]>([])
  const [activeTab, setActiveTab] = useState('all')
  const [loading, setLoading] = useState(true)
  const [total, setTotal] = useState(0)

  useEffect(() => {
    if (!isAdminLoggedIn()) {
      Taro.redirectTo({ url: '/pages/admin/login/index' })
      return
    }
    const params = getCurrentInstance().router?.params
    if (params?.status) setActiveTab(params.status)
  }, [])

  useEffect(() => {
    loadVenues()
  }, [activeTab])

  const loadVenues = async () => {
    setLoading(true)
    try {
      const res = await fetchAdminVenues(activeTab)
      setVenues(res.data || [])
      setTotal(res.total || 0)
    } catch {}
    setLoading(false)
  }

  const handleVenueTap = (venue: Venue) => {
    const id = venue.id || (venue as any)._id
    Taro.navigateTo({ url: `/pages/admin/venue-detail/index?venueId=${id}` })
  }

  return (
    <View className="admin-venues">
      <View className="admin-venues__tabs">
        {TABS.map(tab => (
          <View
            key={tab.value}
            className={`tab ${activeTab === tab.value ? 'tab--active' : ''}`}
            onClick={() => setActiveTab(tab.value)}
          >
            <Text>{tab.label}</Text>
          </View>
        ))}
      </View>

      <Text className="result-count">{total} 个场馆</Text>

      {loading ? (
        <View className="loading"><Text>加载中...</Text></View>
      ) : venues.length === 0 ? (
        <View className="empty"><Text>暂无数据</Text></View>
      ) : (
        <View className="admin-venues__list">
          {venues.map(venue => {
            const st = STATUS_MAP[venue.status || 'pending'] || STATUS_MAP.pending
            return (
              <View key={venue.id} className="venue-card" onClick={() => handleVenueTap(venue)}>
                {venue.image && (
                  <Image className="venue-card__image" src={venue.image} mode="aspectFill" />
                )}
                <View className="venue-card__body">
                  <View className="venue-card__header">
                    <Text className="venue-card__name">{venue.name}</Text>
                    <View className={`venue-card__status ${st.cls}`}>
                      <Text>{st.text}</Text>
                    </View>
                  </View>
                  {venue.address && <Text className="venue-card__address">{venue.address}</Text>}
                  {venue.phone && <Text className="venue-card__phone">📞 {venue.phone}</Text>}
                </View>
              </View>
            )
          })}
        </View>
      )}
    </View>
  )
}
