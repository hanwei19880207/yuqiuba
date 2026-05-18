import { useState, useEffect } from 'react'
import Taro from '@tarojs/taro'
import { View, Text, Image } from '@tarojs/components'
import { fetchPostById } from '../../services/post'
import { getBookmarkedPosts } from '../../data/storage'
import { getPostById } from '../../data/mock'
import { getPostImage } from '../../data/images'
import type { Post } from '../../types'
import './index.scss'
import { useSharePage } from '../../services/share'

export default function BookmarkedPosts() {
  useSharePage(() => ({ title: '我收藏的内容 · 来拼球', path: '/pages/bookmarked-posts/index' }))

  const [posts, setPosts] = useState<Post[]>([])
  const [loading, setLoading] = useState(true)

  useEffect(() => {
    const load = async () => {
      const ids = getBookmarkedPosts()
      if (ids.length === 0) { setLoading(false); return }

      const results: Post[] = []
      for (const id of ids) {
        try {
          const post = await fetchPostById(id)
          if (post) { results.push(post); continue }
        } catch {}
        const mock = getPostById(id)
        if (mock) results.push(mock)
      }
      setPosts(results)
      setLoading(false)
    }
    load()
  }, [])

  if (loading) {
    return <View className="bookmarked-posts"><View className="loading"><Text>加载中...</Text></View></View>
  }

  return (
    <View className="bookmarked-posts">
      {posts.length === 0 ? (
        <View className="empty-state">
          <Text className="empty-icon">⭐</Text>
          <Text className="empty-text">还没有收藏帖子</Text>
          <View className="empty-btn" onClick={() => Taro.switchTab({ url: '/pages/discover/index' })}>
            <Text>去发现</Text>
          </View>
        </View>
      ) : (
        <View className="post-list">
          {posts.map((p, idx) => {
            const id = p.id || (p as any)._id
            return (
              <View key={id} className="post-item" onClick={() => Taro.navigateTo({ url: `/pages/post-detail/index?id=${id}` })}>
                <Image className="post-item__image" src={p.image || getPostImage(idx)} mode="aspectFill" />
                <View className="post-item__info">
                  <Text className="post-item__title">{p.title}</Text>
                  <View className="post-item__meta">
                    <Text className="post-item__author">{p.author}</Text>
                    <Text className="post-item__likes">❤️ {p.likes}</Text>
                  </View>
                </View>
              </View>
            )
          })}
        </View>
      )}
    </View>
  )
}
