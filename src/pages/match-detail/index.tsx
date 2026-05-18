import { useState, useEffect } from 'react'
import Taro, { getCurrentInstance, useDidShow } from '@tarojs/taro'
import { View, Text, Image } from '@tarojs/components'
import { fetchMatchById, getUserJoinedMatchIds, joinMatchCloud, completeMatch, isMatchHost, isMatchCompleted } from '../../services/match'
import { getMyRatingsForMatch } from '../../services/rating'
import { getOpenid, getProfile, isLoggedIn } from '../../services/user'
import { getMatchById } from '../../data/mock'
import { getJoinedMatches, joinMatch as joinMatchLocal } from '../../data/storage'
import { getMatchImage } from '../../data/images'
import { resolveCloudFileUrls } from '../../services/cloud-file'
import { useSharePage } from '../../services/share'

async function resolveMatchAssets(m: Match): Promise<Match> {
  const ids: string[] = []
  if (m.image && m.image.startsWith('cloud://')) ids.push(m.image)
  if (m.hostAvatar && m.hostAvatar.startsWith('cloud://')) ids.push(m.hostAvatar)
  ;(m.participants || []).forEach(p => { if (p.avatar && p.avatar.startsWith('cloud://')) ids.push(p.avatar) })
  if (ids.length === 0) return m
  const resolved = await resolveCloudFileUrls(ids)
  const map: Record<string, string> = {}
  ids.forEach((id, i) => { if (resolved[i]) map[id] = resolved[i] })
  const fixImg = (v?: string) => {
    if (!v) return v
    if (v.startsWith('cloud://')) return map[v] || ''
    if (v.startsWith('https://')) return v
    return v.length <= 4 ? v : ''
  }
  // For participant avatars: if tempURL fails to resolve, keep the original cloud:// so we can still
  // try rendering it (some clients can load cloud:// directly), otherwise fall back to 🎾 emoji.
  const fixParticipantAvatar = (v?: string) => {
    if (!v) return '🎾'
    if (v.startsWith('cloud://')) return map[v] || v
    if (v.startsWith('https://')) return v
    return v.length <= 4 ? v : '🎾'
  }
  return {
    ...m,
    image: fixImg(m.image),
    hostAvatar: fixImg(m.hostAvatar),
    participants: (m.participants || []).map(p => ({ ...p, avatar: fixParticipantAvatar(p.avatar) || '🎾' })),
  }
}
import { createPayOrder, requestPayment, getCommissionConfig, calcTotalWithCommission } from '../../services/payment'
import type { Match } from '../../types'
import './index.scss'

function isUrl(str: string) {
  return !!str && (str.startsWith('https://') || str.startsWith('cloud://'))
}

export default function MatchDetail() {
  const [match, setMatch] = useState<Match | null>(null)
  const [joined, setJoined] = useState(false)
  const [joining, setJoining] = useState(false)
  const [useCloud, setUseCloud] = useState(true)
  const [ratedOpenids, setRatedOpenids] = useState<string[]>([])
  const [commConfig, setCommConfig] = useState<{ commissionType: string; commissionValue: number }>({ commissionType: 'percent', commissionValue: 5 })

  useSharePage(() => {
    const id = match?.id || (match as any)?._id || ''
    const title = match?.title ? `${match.title} · 一起来约球吧` : '来拼球 · 约一场好球'
    return {
      title,
      path: id ? `/pages/match-detail/index?id=${id}&source=cloud` : '/pages/match/index',
      imageUrl: match?.image && (match.image.startsWith('https://') || match.image.startsWith('cloud://')) ? match.image : '',
    }
  })

  const loadMatch = async () => {
    const params = getCurrentInstance().router?.params
    const id = params?.id
    if (!id) return
    const source = params?.source

    getCommissionConfig().then(setCommConfig).catch(() => {})
    if (source !== 'mock') {
      try {
        const data = await Promise.race([
          fetchMatchById(id),
          new Promise<null>((_, reject) => setTimeout(() => reject(new Error('timeout')), 3000)),
        ])
        if (data) {
          const resolved = await resolveMatchAssets(data)
          setMatch(resolved)
          setUseCloud(true)
          const myOpenid = getOpenid()
          if (data.participants?.some(p => p.openid === myOpenid)) {
            setJoined(true)
          } else {
            try {
              const joinedIds = await getUserJoinedMatchIds()
              setJoined(joinedIds.includes(id))
            } catch {}
          }
          if (data.status === 'completed') {
            try {
              const myRatings = await getMyRatingsForMatch(id)
              setRatedOpenids(myRatings.map(r => r.toOpenid))
            } catch {}
          }
          return
        }
      } catch {}
    }
    setUseCloud(false)
    const fallback = getMatchById(id)
    if (fallback) {
      setMatch(fallback)
      setJoined(getJoinedMatches().includes(id))
    }
  }

  useEffect(() => { loadMatch() }, [])

  useDidShow(() => { loadMatch() })

  const handleJoin = async () => {
    if (!match || joined || joining) return
    const myOpenid = getOpenid()
    if (myOpenid && match.hostOpenid === myOpenid) {
      Taro.showToast({ title: '你已是发起人', icon: 'none' })
      return
    }
    if (match.participants?.some(p => p.openid === myOpenid)) {
      setJoined(true)
      Taro.showToast({ title: '你已参加', icon: 'none' })
      return
    }
    const id = match.id || (match as any)._id
    if (match.spots.current >= match.spots.total) {
      Taro.showToast({ title: '名额已满', icon: 'none' })
      return
    }

    setJoining(true)

    if (match.paymentRequired && match.perPersonFee) {
      try {
        const res = await createPayOrder('join', { matchId: id })
        if (res.errCode && res.errCode !== 0) throw new Error(res.errMsg)
        const paid = await requestPayment(res.payment)
        if (!paid) {
          Taro.showToast({ title: '支付已取消', icon: 'none' })
          setJoining(false)
          return
        }
        const newParticipants = [...(match.participants || []), { id: myOpenid, openid: myOpenid, name: '球友', avatar: '🎾', level: '3.0' }]
        setMatch({ ...match, spots: { ...match.spots, current: match.spots.current + 1 }, participants: newParticipants })
        setJoined(true)
        Taro.showToast({ title: '支付成功，已加入！', icon: 'success' })
        // Refresh from server so the participant's real profile (avatar/name/level) loads
        loadMatch().catch(() => {})
      } catch (e: any) {
        Taro.showToast({ title: e.message || '支付失败', icon: 'none' })
      }
      setJoining(false)
      return
    }

    if (useCloud) {
      try {
        let participant = { name: '球友', avatar: '🎾', level: '3.0' }
        if (isLoggedIn()) {
          const profile = await getProfile()
          if (profile) {
            participant = {
              name: profile.name || '球友',
              avatar: profile.avatar || '🎾',
              level: profile.level?.replace('NTRP ', '') || '3.0',
            }
          }
        }
        await joinMatchCloud(id, participant)
        // Re-fetch so the new participant's avatar goes through resolveMatchAssets (cloud:// → tempURL)
        await loadMatch()
        setJoined(true)
        Taro.showToast({ title: '加入成功！', icon: 'success' })
      } catch (err: any) {
        const msg = err?.errMsg || err?.message || '加入失败，请重试'
        Taro.showModal({ title: '加入失败', content: msg.slice(0, 200), showCancel: false })
      }
      setJoining(false)
      return
    }
    joinMatchLocal(id)
    setMatch({ ...match, spots: { ...match.spots, current: match.spots.current + 1 } })
    setJoined(true)
    Taro.showToast({ title: '加入成功！', icon: 'success' })
    setJoining(false)
  }

  const handleComplete = async () => {
    if (!match) return
    const id = match.id || (match as any)._id
    try {
      await completeMatch(id)
      setMatch({ ...match, status: 'completed' })
      Taro.showToast({ title: '已标记完成', icon: 'success' })
    } catch {
      Taro.showToast({ title: '操作失败', icon: 'none' })
    }
  }

  const handleEdit = () => {
    if (!match) return
    const id = match.id || (match as any)._id
    Taro.navigateTo({ url: `/pages/edit-match/index?matchId=${id}` })
  }

  const handleRate = (participant: { openid?: string; name: string; avatar: string }) => {
    if (!match || !participant.openid) return
    const matchId = match.id || (match as any)._id
    Taro.navigateTo({
      url: `/pages/rate/index?matchId=${matchId}&toOpenid=${participant.openid}&toName=${encodeURIComponent(participant.name)}&toAvatar=${encodeURIComponent(participant.avatar)}`,
    })
  }

  if (!match) {
    return (
      <View className="match-detail">
        <View className="loading"><Text>加载中...</Text></View>
      </View>
    )
  }

  const levelClass = match.level === '初级' ? 'beginner' : match.level === '中级' ? 'mid' : 'advanced'
  const emptySlots = match.spots.total - (match.participants?.length || 0)
  const completed = isMatchCompleted(match)
  const isHost = useCloud && isMatchHost(match)
  const canComplete = isHost && !completed
  const myOpenid = getOpenid()

  return (
    <View className="match-detail">
      <Image className="match-detail__hero" src={match.image || getMatchImage(match.id || (match as any)._id || '0')} mode="aspectFill" />

      <View className="match-detail__body">
        <View className="match-detail__header">
          <Text className="match-detail__title">{match.title}</Text>
          <View className={`level-badge level-badge--${levelClass}`}>
            <Text>{match.level}</Text>
          </View>
        </View>

        {completed && (
          <View className="match-detail__status">
            <Text>✅ 比赛已结束</Text>
          </View>
        )}

        <View className="match-detail__host-card">
          {isUrl(match.hostAvatar || '') ? (
            <Image className="host-avatar-lg host-avatar-img" src={match.hostAvatar!} mode="aspectFill" />
          ) : (
            <View className="host-avatar-lg"><Text>{match.hostAvatar || '🎾'}</Text></View>
          )}
          <View className="host-info">
            <Text className="host-name">{match.host}</Text>
            <Text className="host-rating">NTRP {match.hostLevel}</Text>
          </View>
          <Text className="host-label">发起人</Text>
        </View>

        <View className="match-detail__info">
          <View className="info-row" onClick={() => {
            if (match.venueId) {
              Taro.navigateTo({ url: `/pages/venue-detail/index?id=${match.venueId}` })
            }
          }}>
            <Text className="info-icon">📍</Text>
            <Text className="info-label">地点</Text>
            <Text className={`info-value ${match.venueId ? 'info-value--link' : ''}`}>
              {match.venueName ? `${match.venueName}${match.courtName ? ' · ' + match.courtName : ''}` : match.location}
            </Text>
            {match.venueId && <Text className="info-arrow">›</Text>}
          </View>
          <View className="info-row">
            <Text className="info-icon">🕐</Text>
            <Text className="info-label">时间</Text>
            <Text className="info-value">{match.time}</Text>
          </View>
          <View className="info-row">
            <Text className="info-icon">💰</Text>
            <Text className="info-label">费用</Text>
            <Text className="info-value">
              {match.venuePrice
                ? `¥${Math.ceil(match.venuePrice / match.spots.total)}/人`
                : `¥${match.fee}/人`
              }
            </Text>
          </View>
          <View className="info-row">
            <Text className="info-icon">👥</Text>
            <Text className="info-label">名额</Text>
            <Text className="info-value">{match.spots.current}/{match.spots.total}人</Text>
          </View>
        </View>

        {match.venuePrice && (
          <View className="match-detail__fee-card">
            <Text className="fee-card-title">费用分摊</Text>
            <View className="fee-card-row">
              <Text className="fee-card-label">场地总价</Text>
              <Text className="fee-card-value">¥{match.venuePrice}</Text>
            </View>
            <View className="fee-card-row">
              <Text className="fee-card-label">预计人数</Text>
              <Text className="fee-card-value">{match.spots.total}人</Text>
            </View>
            <View className="fee-card-divider" />
            <View className="fee-card-row fee-card-row--total">
              <Text className="fee-card-label">人均约</Text>
              <Text className="fee-card-value fee-card-value--total">¥{Math.ceil(match.venuePrice / match.spots.total)}</Text>
            </View>
            <Text className="fee-card-note">{match.paymentRequired ? '加入时在线支付，含平台服务费' : '费用线下AA，到场后与球友结算'}</Text>
          </View>
        )}

        <View className="match-detail__tags">
          {match.tags.map(tag => (
            <View key={tag} className="tag-chip"><Text>{tag}</Text></View>
          ))}
        </View>

        {match.description && (
          <View className="match-detail__desc">
            <Text className="desc-title">活动说明</Text>
            <Text className="desc-text">{match.description}</Text>
          </View>
        )}

        <View className="match-detail__participants">
          <Text className="participants-title">参与球友 ({match.participants?.length || 0}/{match.spots.total})</Text>
          <View className="participants-grid">
            {match.participants?.map(p => (
              <View key={p.id || p.openid} className="participant">
                <View className="participant-avatar">
                  {isUrl(p.avatar) ? (
                    <Image className="participant-avatar-img" src={p.avatar} mode="aspectFill" />
                  ) : (
                    <Text>{p.avatar || '🎾'}</Text>
                  )}
                </View>
                <Text className="participant-name">{p.name}</Text>
                <Text className="participant-level">{p.level}</Text>
                {completed && p.openid && p.openid !== myOpenid && (
                  <View
                    className={`rate-btn ${ratedOpenids.includes(p.openid) ? 'rate-btn--done' : ''}`}
                    onClick={() => handleRate(p)}
                  >
                    <Text>{ratedOpenids.includes(p.openid) ? '已评' : '评价'}</Text>
                  </View>
                )}
              </View>
            ))}
            {Array.from({ length: emptySlots > 0 ? emptySlots : 0 }).map((_, i) => (
              <View key={`empty-${i}`} className="participant participant--empty">
                <View className="participant-avatar participant-avatar--empty"><Text>?</Text></View>
                <Text className="participant-name">等你加入</Text>
              </View>
            ))}
          </View>
        </View>
      </View>

      <View className="match-detail__bar">
        {isHost && !completed ? (
          <>
            <View className="bar-btn bar-btn--edit" onClick={handleEdit}>
              <Text>编辑约球</Text>
            </View>
            <View className="bar-btn bar-btn--complete" onClick={handleComplete}>
              <Text>完成比赛</Text>
            </View>
          </>
        ) : canComplete ? (
          <View className="bar-btn bar-btn--complete" onClick={handleComplete}>
            <Text>完成比赛</Text>
          </View>
        ) : (
          <>
            <View className="bar-price">
              <Text className="price-amount">¥{match.paymentRequired && match.perPersonFee ? (match.perPersonFee / 100).toFixed(0) : match.venuePrice ? Math.ceil(match.venuePrice / match.spots.total) : match.fee}</Text>
              <Text className="price-unit">/人</Text>
            </View>
            <View
              className={`bar-btn ${joined ? 'bar-btn--joined' : ''} ${match.spots.current >= match.spots.total ? 'bar-btn--full' : ''} ${joining ? 'bar-btn--disabled' : ''}`}
              onClick={handleJoin}
            >
              <Text>{joined ? '已加入' : match.spots.current >= match.spots.total ? '名额已满' : joining ? '处理中...' : match.paymentRequired ? '支付加入' : '加入约球'}</Text>
            </View>
          </>
        )}
      </View>
    </View>
  )
}
