import { useState, useEffect } from 'react'
import Taro from '@tarojs/taro'
import { View, Text, Image } from '@tarojs/components'
import { fetchMyPosts, deletePost } from '../../services/post'
import { getPostImage } from '../../data/images'
import type { Post } from '../../types'
import './index.scss'
import { useSharePage } from '../../services/share'

const heartIcon = '/assets/icons/heart.png'
const commentIcon = '/assets/icons/comment.png'

export default function MyPosts() {
  useSharePage(() => ({ title: '我的动态 · 来拼球', path: '/pages/my-posts/index' }))

  const [posts, setPosts] = useState<Post[]>([])
  const [loading, setLoading] = useState(true)

  const load = async () => {
    setLoading(true)
    try {
      const data = await fetchMyPosts()
      setPosts(data)
    } catch {
      setPosts([])
    }
    setLoading(false)
  }

  useEffect(() => { load() }, [])

  const handleDelete = (e, id: string) => {
    e.stopPropagation()
    Taro.showModal({
      title: '确认删除',
      content: '删除后不可恢复，确认删除这条帖子？',
      confirmColor: '#E63946',
      success: async (res) => {
        if (res.confirm) {
          try {
            await deletePost(id)
            setPosts(prev => prev.filter(p => (p.id || (p as any)._id) !== id))
            Taro.showToast({ title: '已删除', icon: 'success' })
          } catch {
            Taro.showToast({ title: '删除失败', icon: 'none' })
          }
        }
      },
    })
  }

  if (loading) {
    return <View className="my-posts"><View className="loading"><Text>加载中...</Text></View></View>
  }

  return (
    <View className="my-posts">
      {posts.length === 0 ? (
        <View className="empty-state">
          <Text className="empty-icon">📝</Text>
          <Text className="empty-text">还没有发布过帖子</Text>
          <View className="empty-btn" onClick={() => Taro.navigateTo({ url: '/pages/create-post/index' })}>
            <Text>去发布</Text>
          </View>
        </View>
      ) : (
        posts.map((post) => {
          const id = post.id || (post as any)._id
          return (
            <View key={id} className="post-item" onClick={() => Taro.navigateTo({ url: `/pages/post-detail/index?id=${id}&source=cloud` })}>
              <Image className="post-item__image" src={post.image || getPostImage(id)} mode="aspectFill" />
              <View className="post-item__info">
                <Text className="post-item__title">{post.title}</Text>
                <Text className="post-item__time">{post.createdAt}</Text>
                <View className="post-item__stats">
                  <View className="post-item__stat">
                    <Image className="post-item__stat-icon" src={heartIcon} />
                    <Text>{post.likes || 0}</Text>
                  </View>
                  <View className="post-item__stat">
                    <Image className="post-item__stat-icon" src={commentIcon} />
                    <Text>{(post.comments || []).length}</Text>
                  </View>
                </View>
              </View>
              <View className="post-item__actions">
                <View className="post-item__edit" onClick={(e) => { e.stopPropagation(); Taro.navigateTo({ url: `/pages/edit-post/index?id=${id}` }) }}>
                  <Text>编辑</Text>
                </View>
                <View className="post-item__delete" onClick={(e) => handleDelete(e, id)}>
                  <Text>删除</Text>
                </View>
              </View>
            </View>
          )
        })
      )}
    </View>
  )
}
