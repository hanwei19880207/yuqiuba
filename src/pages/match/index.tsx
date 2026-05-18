import { useState, useEffect } from 'react'
import Taro, { usePullDownRefresh, useDidShow } from '@tarojs/taro'
import { View, Text, Image } from '@tarojs/components'
import { fetchMatches, getUserJoinedMatchIds, joinMatchCloud } from '../../services/match'
import { resolveCloudFileUrls } from '../../services/cloud-file'
import { MOCK_MATCHES } from '../../data/mock'
import { getJoinedMatches, joinMatch as joinMatchLocal } from '../../data/storage'
import { getMatchImage } from '../../data/images'
import type { Match } from '../../types'
import './index.scss'
import { useSharePage } from '../../services/share'

const isImageUrl = (s: string) => !!s && (s.startsWith('https://') || s.startsWith('cloud://'))

function sanitizeImage(v: string | undefined): string {
  if (!v) return ''
  if (v.startsWith('https://') || v.startsWith('cloud://')) return v
  return ''
}

async function resolveMatchAssets(matches: Match[]): Promise<Match[]> {
  const cleaned = matches.map(m => ({
    ...m,
    image: sanitizeImage(m.image),
    hostAvatar: m.hostAvatar && (m.hostAvatar.startsWith('https://') || m.hostAvatar.startsWith('cloud://'))
      ? m.hostAvatar
      : (m.hostAvatar && m.hostAvatar.length <= 4 ? m.hostAvatar : ''),
  }))
  const ids: string[] = []
  cleaned.forEach(m => {
    if (m.image && m.image.startsWith('cloud://')) ids.push(m.image)
    if (m.hostAvatar && m.hostAvatar.startsWith('cloud://')) ids.push(m.hostAvatar)
  })
  if (ids.length === 0) return cleaned
  const resolved = await resolveCloudFileUrls(ids)
  const map: Record<string, string> = {}
  ids.forEach((id, i) => { if (resolved[i]) map[id] = resolved[i] })
  return cleaned.map(m => ({
    ...m,
    image: m.image && map[m.image] ? map[m.image] : (m.image && m.image.startsWith('cloud://') ? '' : m.image),
    hostAvatar: m.hostAvatar && map[m.hostAvatar] ? map[m.hostAvatar] : (m.hostAvatar && m.hostAvatar.startsWith('cloud://') ? '' : m.hostAvatar),
  }))
}

const FILTERS = [
  { label: '全部', value: '全部' },
  { label: '初级', value: '初级' },
  { label: '中级', value: '中级' },
  { label: '高级', value: '高级' },
]

export default function MatchPage() {
  useSharePage(() => ({ title: '来拼球 · 找球友 / 约一场', path: '/pages/match/index' }))

  const [matches, setMatches] = useState<Match[]>([])
  const [activeFilter, setActiveFilter] = useState('全部')
  const [joinedIds, setJoinedIds] = useState<string[]>([])
  const [useCloud, setUseCloud] = useState(true)

  const loadMatches = async (filter: string) => {
    try {
      if (useCloud) {
        const data = await Promise.race([
          fetchMatches(filter),
          new Promise<Match[]>((_, reject) => setTimeout(() => reject(new Error('timeout')), 3000)),
        ])
        if (data.length === 0 && filter === '全部') throw new Error('empty')
        const resolved = await resolveMatchAssets(data)
        setMatches(resolved)
        return
      }
    } catch {
      setUseCloud(false)
    }
    const filtered = filter === '全部'
      ? MOCK_MATCHES
      : MOCK_MATCHES.filter(m => m.level === filter)
    setMatches(filtered)
  }

  const loadJoinedIds = async () => {
    try {
      if (useCloud) {
        const ids = await getUserJoinedMatchIds()
        setJoinedIds(ids)
        return
      }
    } catch {}
    setJoinedIds(getJoinedMatches())
  }

  useEffect(() => {
    loadJoinedIds()
  }, [])

  useEffect(() => {
    loadMatches(activeFilter)
  }, [activeFilter])

  useDidShow(() => {
    // Refresh when user switches back to this tab from publish/detail/edit.
    loadJoinedIds()
    loadMatches(activeFilter)
  })

  usePullDownRefresh(() => {
    loadJoinedIds()
    loadMatches(activeFilter).then(() => Taro.stopPullDownRefresh())
  })

  const handleCardTap = (id: string) => {
    Taro.navigateTo({ url: `/pages/match-detail/index?id=${id}&source=${useCloud ? 'cloud' : 'mock'}` })
  }

  const handleJoin = async (e, m: Match) => {
    e.stopPropagation()
    const id = m.id || (m as any)._id
    if (joinedIds.includes(id)) return
    if (m.spots.current >= m.spots.total) {
      Taro.showToast({ title: '名额已满', icon: 'none' })
      return
    }
    if (useCloud) {
      try {
        await joinMatchCloud(id, { name: '我', avatar: '🎾', level: '3.5' })
        await loadJoinedIds()
        Taro.showToast({ title: '加入成功！', icon: 'success' })
      } catch (err: any) {
        const msg = err?.errMsg || err?.message || '加入失败，请重试'
        Taro.showModal({ title: '加入失败', content: msg.slice(0, 200), showCancel: false })
      }
      return
    }
    joinMatchLocal(id)
    setJoinedIds(getJoinedMatches())
    Taro.showToast({ title: '加入成功！', icon: 'success' })
  }

  const handleNearby = () => {
    Taro.getLocation({
      type: 'wgs84',
      success: () => {
        Taro.showToast({ title: '附近约球暂无数据，已显示全部', icon: 'none' })
      },
      fail: () => {
        Taro.showToast({ title: '请在设置中允许位置权限', icon: 'none' })
      },
    })
  }

  return (
    <View className="match">
      <View className="match-hero">
        <View className="hero-content">
          <Text className="hero-title">找到你的最佳搭档</Text>
          <Text className="hero-subtitle">附近 {matches.length} 场约球正在等你加入</Text>
        </View>
        <View className="hero-btn" onClick={() => Taro.switchTab({ url: '/pages/publish/index' })}>
          <Text>发起约球</Text>
        </View>
      </View>

      <View className="filters">
        {FILTERS.map(f => (
          <View
            key={f.value}
            className={`filter-chip ${activeFilter === f.value ? 'filter-chip--active' : ''}`}
            onClick={() => setActiveFilter(f.value)}
          >
            <Text>{f.label}</Text>
          </View>
        ))}
        <View className="filter-chip filter-chip--icon" onClick={handleNearby}><Text>📍 附近3km</Text></View>
      </View>

      <View className="match-list">
        {matches.map((m) => {
          const id = m.id || (m as any)._id
          return (
            <View key={id} className="match-card" onClick={() => handleCardTap(id)}>
              <Image className="match-card__image" src={m.image || getMatchImage(id)} mode="widthFix" />
              <View className="match-card__body">
                <View className="match-card__header">
                  <Text className="match-card__title">{m.title}</Text>
                  <View className={`match-card__level match-card__level--${m.level === '初级' ? 'beginner' : m.level === '中级' ? 'mid' : 'advanced'}`}>
                    <Text>{m.level}</Text>
                  </View>
                </View>

                <View className="match-card__host">
                  {isImageUrl(m.hostAvatar || '') ? (
                    <Image className="host-avatar host-avatar--img" src={m.hostAvatar!} mode="aspectFill" />
                  ) : m.hostAvatar ? (
                    <View className="host-avatar host-avatar--emoji"><Text>{m.hostAvatar}</Text></View>
                  ) : (
                    <View className="host-avatar" />
                  )}
                  <Text className="host-name">{m.host}</Text>
                  <Text className="host-level">NTRP {m.hostLevel}</Text>
                </View>

                <View className="match-card__info">
                  <View className="info-row">
                    <Text className="info-icon">📍</Text>
                    <Text className="info-text">{m.venueName || m.location}</Text>
                  </View>
                  <View className="info-row">
                    <Text className="info-icon">🕐</Text>
                    <Text className="info-text">{m.time}</Text>
                  </View>
                </View>

                <View className="match-card__tags">
                  {m.tags.map((tag) => (
                    <View key={tag} className="tag-item"><Text>{tag}</Text></View>
                  ))}
                </View>

                <View className="match-card__footer">
                  <View className="footer-left">
                    <Text className="fee">¥{m.venuePrice ? Math.ceil(m.venuePrice / m.spots.total) : m.fee}</Text>
                    <Text className="fee-unit">/人</Text>
                  </View>
                  <View className="footer-right">
                    <View className="spots-bar">
                      <View className="spots-fill" style={{ width: `${(m.spots.current / m.spots.total) * 100}%` }} />
                    </View>
                    <Text className="spots-text">{m.spots.current}/{m.spots.total}人</Text>
                  </View>
                  {(() => {
                    const myOpenid = Taro.getStorageSync('openid') || ''
                    const isHost = m.hostOpenid === myOpenid
                    const isJoined = joinedIds.includes(id) || m.participants?.some(p => p.openid === myOpenid)
                    return (
                      <View
                        className={`join-btn ${isHost || isJoined ? 'join-btn--joined' : ''}`}
                        onClick={(e) => !isHost && !isJoined && handleJoin(e, m)}
                      >
                        <Text>{isHost ? '我发起的' : isJoined ? '已加入' : '加入'}</Text>
                      </View>
                    )
                  })()}
                </View>
              </View>
            </View>
          )
        })}

        {matches.length === 0 && (
          <View className="empty-state">
            <Text>暂无{activeFilter === '全部' ? '' : activeFilter}约球活动</Text>
          </View>
        )}
      </View>
    </View>
  )
}
