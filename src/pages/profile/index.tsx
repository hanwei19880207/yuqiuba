import { useState } from 'react'
import Taro, { useDidShow } from '@tarojs/taro'
import { View, Text, Image } from '@tarojs/components'
import { login, getProfile, isLoggedIn, getOpenid } from '../../services/user'
import { fetchRatingsForUser, computeAggregatedRating } from '../../services/rating'
import { fetchMyPosts } from '../../services/post'
import { actionsCollection } from '../../services/db'
import { resolveCloudFileUrls } from '../../services/cloud-file'
import { getBookmarkedPosts, getFavoriteVenues } from '../../data/storage'
import type { User, AggregatedRating } from '../../types'
import './index.scss'
import { useSharePage } from '../../services/share'

const defaultAvatar = '/assets/images/avatar.jpg'

async function resolveCloudUrls<T extends { avatar?: string; bgImage?: string }>(profile: T): Promise<T> {
  const ids = [profile.avatar || '', profile.bgImage || '']
  const [avatar, bgImage] = await resolveCloudFileUrls(ids)
  return { ...profile, avatar, bgImage }
}

const avatarImg = defaultAvatar

const GRID_ITEMS = [
  { icon: '🎾', label: '我的约球', countKey: 'matches', route: '/pages/my-matches/index' },
  { icon: '📝', label: '我的帖子', countKey: 'posts', route: '/pages/my-posts/index' },
  { icon: '📍', label: '收藏场馆', countKey: 'venues', route: '/pages/my-favorites/index' },
  { icon: '⭐', label: '收藏帖子', countKey: 'bookmarks', route: '/pages/bookmarked-posts/index' },
]

const LIST_ITEMS = [
  { icon: '💰', label: '我的钱包', route: '/pages/wallet/index' },
  { icon: '🏆', label: '运动成就', route: '/pages/achievements/index' },
  { icon: '📊', label: '运动数据', route: '/pages/sports-data/index' },
  { icon: '⚙️', label: '设置', route: '/pages/settings/index' },
]

export default function Profile() {
  useSharePage(() => ({ title: '我在玩来拼球，一起约球？', path: '/pages/profile/index' }))

  const [user, setUser] = useState<User | null>(null)
  const [loggedIn, setLoggedIn] = useState(false)
  const [loading, setLoading] = useState(true)
  const [aggRating, setAggRating] = useState<AggregatedRating>({ skill: 0, punctuality: 0, friendliness: 0, count: 0 })
  const [menuCounts, setMenuCounts] = useState({ matches: 0, posts: 0, venues: 0, bookmarks: 0 })
  const [isAdmin, setIsAdmin] = useState(false)

  const loadProfile = async () => {
    setLoading(true)
    try {
      if (!isLoggedIn()) { setLoading(false); return }
      setLoggedIn(true)
      const profile = await getProfile()
      if (!profile) { setLoading(false); return }

      const resolved = await resolveCloudUrls(profile)

      let realMatches = 0
      let avgRating = 0
      let agg = { skill: 0, punctuality: 0, friendliness: 0, count: 0 }
      let postCount = 0
      let isAdminFlag = false

      try {
        const openid = getOpenid()
        const { data: joins } = await actionsCollection().where({ type: 'join' }).get()
        realMatches = joins.length
        const ratings = await fetchRatingsForUser(openid)
        agg = computeAggregatedRating(ratings)
        avgRating = agg.count > 0 ? +((agg.skill + agg.punctuality + agg.friendliness) / 3).toFixed(1) : 0
      } catch {}

      try {
        const adminRes = await Taro.cloud.callFunction({ name: 'admin-auth', data: { action: 'checkAdmin' } }) as any
        isAdminFlag = adminRes.result?.isAdmin === true
      } catch {}

      try {
        const myPosts = await fetchMyPosts()
        postCount = myPosts.length
      } catch {}

      const venueCount = getFavoriteVenues().length
      const bookmarkCount = getBookmarkedPosts().length

      setIsAdmin(isAdminFlag)
      setAggRating(agg)
      setMenuCounts({ matches: realMatches, posts: postCount, venues: venueCount, bookmarks: bookmarkCount })
      setUser({
        ...resolved,
        stats: {
          ...resolved.stats,
          matches: realMatches,
          rating: avgRating,
        },
      })
    } catch {}
    setLoading(false)
  }

  useDidShow(() => {
    loadProfile()
  })

  const handleLogin = async () => {
    try {
      Taro.showLoading({ title: '登录中...' })
      const { isNew } = await login()
      setLoggedIn(true)
      await loadProfile()
      Taro.hideLoading()

      if (isNew) {
        Taro.showToast({ title: '登录成功，请完善资料', icon: 'none' })
        setTimeout(() => Taro.navigateTo({ url: '/pages/edit-profile/index' }), 1000)
      } else {
        const profile = await getProfile()
        if (!profile?.name || profile.name === '球友') {
          Taro.showToast({ title: '请完善你的资料', icon: 'none' })
          setTimeout(() => Taro.navigateTo({ url: '/pages/edit-profile/index' }), 1000)
        } else {
          Taro.showToast({ title: '登录成功', icon: 'success' })
        }
      }
    } catch {
      Taro.hideLoading()
      Taro.showToast({ title: '登录失败', icon: 'none' })
    }
  }

  if (loading) {
    return (
      <View className="profile">
        <View className="loading"><Text>加载中...</Text></View>
      </View>
    )
  }

  if (!loggedIn) {
    return (
      <View className="profile">
        <View className="login-card">
          <View className="login-avatar-placeholder">
            <Text className="login-emoji">🎾</Text>
          </View>
          <Text className="login-title">登录来拼球</Text>
          <Text className="login-desc">登录后可发布约球、收藏场馆、记录运动数据</Text>
          <View className="login-btn" onClick={handleLogin}>
            <Text>微信一键登录</Text>
          </View>
        </View>
      </View>
    )
  }

  const stats = [
    { num: String(user?.stats.matches || 0), label: '约球', icon: '🎾' },
    { num: String(user?.stats.rating || 0), label: '球友评分', icon: '⭐' },
    { num: String(user?.stats.friends || 0), label: '球友', icon: '👥' },
    { num: String(user?.stats.badges || 0), label: '徽章', icon: '🏆' },
  ]

  return (
    <View className="profile">
      <View className="profile-card">
        {user?.bgImage ? (
          <Image className="profile-bg profile-bg--image" src={user.bgImage} mode="aspectFill" />
        ) : (
          <View className="profile-bg profile-bg--gradient" />
        )}
        <View className="profile-overlay" />
        <View className="edit-btn" onClick={() => Taro.navigateTo({ url: '/pages/edit-profile/index' })}><Text>编辑资料</Text></View>
        <View className="profile-info">
          <Image className="profile-avatar" src={user?.avatar || avatarImg} mode="aspectFill" />
          <View className="profile-detail">
            <Text className="profile-name">{user?.name || '球友'}</Text>
            <View className="profile-tags">
              <View className="p-tag"><Text>{user?.level || 'NTRP 2.5'}</Text></View>
              <View className="p-tag"><Text>活跃球友</Text></View>
            </View>
            <Text className="profile-bio">{user?.bio || '热爱网球，享受每一次击球的快感'}</Text>
          </View>
        </View>

        <View className="stats-grid">
          {stats.map((s) => (
            <View key={s.label} className="stat-item">
              <Text className="stat-icon">{s.icon}</Text>
              <Text className="stat-num">{s.num}</Text>
              <Text className="stat-label">{s.label}</Text>
            </View>
          ))}
        </View>
      </View>

      <View className="rating-card">
        <View className="rating-header">
          <Text className="rating-title">球友对你的评价</Text>
          <Text className="rating-more" onClick={() => Taro.navigateTo({ url: '/pages/rating-history/index' })}>我的评价 ›</Text>
        </View>
        <View className="rating-body">
          <View className="rating-big">
            <Text className="rating-score">{aggRating.count > 0 ? ((aggRating.skill + aggRating.punctuality + aggRating.friendliness) / 3).toFixed(1) : '-'}</Text>
            <Text className="rating-stars">{aggRating.count > 0 ? '★'.repeat(Math.round((aggRating.skill + aggRating.punctuality + aggRating.friendliness) / 6)) + '☆'.repeat(5 - Math.round((aggRating.skill + aggRating.punctuality + aggRating.friendliness) / 6)) : '☆☆☆☆☆'}</Text>
            <Text className="rating-count">{aggRating.count}位球友评价</Text>
          </View>
          <View className="rating-dims">
            <View className="dim-row">
              <Text className="dim-label">技术水平</Text>
              <View className="dim-bar"><View className="dim-fill" style={{ width: `${aggRating.count > 0 ? aggRating.skill * 10 : 0}%` }} /></View>
              <Text className="dim-num">{aggRating.count > 0 ? aggRating.skill : '-'}</Text>
            </View>
            <View className="dim-row">
              <Text className="dim-label">守时靠谱</Text>
              <View className="dim-bar"><View className="dim-fill dim-fill--green" style={{ width: `${aggRating.count > 0 ? aggRating.punctuality * 10 : 0}%` }} /></View>
              <Text className="dim-num">{aggRating.count > 0 ? aggRating.punctuality : '-'}</Text>
            </View>
            <View className="dim-row">
              <Text className="dim-label">态度友好</Text>
              <View className="dim-bar"><View className="dim-fill dim-fill--blue" style={{ width: `${aggRating.count > 0 ? aggRating.friendliness * 10 : 0}%` }} /></View>
              <Text className="dim-num">{aggRating.count > 0 ? aggRating.friendliness : '-'}</Text>
            </View>
          </View>
        </View>
      </View>

      <View className="quick-grid">
        {GRID_ITEMS.map(item => {
          const count = menuCounts[item.countKey as keyof typeof menuCounts] || 0
          return (
            <View key={item.label} className="grid-item" onClick={() => Taro.navigateTo({ url: item.route })}>
              <Text className="grid-item__icon">{item.icon}</Text>
              <Text className="grid-item__count">{count}</Text>
              <Text className="grid-item__label">{item.label}</Text>
            </View>
          )
        })}
      </View>

      <View className="menu-card">
        {LIST_ITEMS.map(item => (
          <View key={item.label} className="menu-item" onClick={() => Taro.navigateTo({ url: item.route })}>
            <Text className="menu-icon">{item.icon}</Text>
            <Text className="menu-label">{item.label}</Text>
            <Text className="menu-arrow">›</Text>
          </View>
        ))}
      </View>

      <View className="venue-register-link" onClick={() => Taro.navigateTo({ url: '/pages/my-venues/index' })}>
        <Text>我的场馆 / 申请入驻 ›</Text>
      </View>

      {isAdmin && (
        <View className="admin-entry" onClick={async () => {
          try {
            Taro.showLoading({ title: '进入后台...' })
            const res = await Taro.cloud.callFunction({ name: 'admin-auth', data: { action: 'directLogin' } }) as any
            Taro.hideLoading()
            if (res.result?.token) {
              Taro.setStorageSync('admin_token', res.result.token)
              Taro.navigateTo({ url: '/pages/admin/dashboard/index' })
            } else {
              Taro.showToast({ title: '权限验证失败', icon: 'none' })
            }
          } catch {
            Taro.hideLoading()
            Taro.showToast({ title: '进入后台失败', icon: 'none' })
          }
        }}>
          <Text className="admin-entry__icon">🔧</Text>
          <Text className="admin-entry__text">管理后台</Text>
        </View>
      )}
    </View>
  )
}
