import { useState, useEffect } from 'react'
import Taro, { getCurrentInstance } from '@tarojs/taro'
import { View, Text, Input, Textarea, Image } from '@tarojs/components'
import { fetchPostById, updatePost } from '../../services/post'
import './index.scss'

const TAGS = ['周末约球', '网球教学', '场馆推荐', '装备测评', '训练心得']

export default function EditPost() {
  const [title, setTitle] = useState('')
  const [content, setContent] = useState('')
  const [image, setImage] = useState('')
  const [selectedTags, setSelectedTags] = useState<string[]>([])
  const [submitting, setSubmitting] = useState(false)
  const [postId, setPostId] = useState('')

  useEffect(() => {
    const params = getCurrentInstance().router?.params
    const id = params?.id
    if (!id) return
    setPostId(id)

    const load = async () => {
      try {
        const post = await fetchPostById(id)
        if (post) {
          setTitle(post.title || '')
          setContent(post.content || '')
          setImage(post.image || '')
          setSelectedTags(post.tags || [])
        }
      } catch {}
    }
    load()
  }, [])

  const handleChooseImage = () => {
    Taro.chooseImage({
      count: 1,
      sizeType: ['compressed'],
      sourceType: ['album', 'camera'],
      success: (res) => {
        setImage(res.tempFilePaths[0])
      },
    })
  }

  const toggleTag = (tag: string) => {
    setSelectedTags(prev =>
      prev.includes(tag) ? prev.filter(t => t !== tag) : [...prev, tag]
    )
  }

  const handleSubmit = async () => {
    if (!title.trim()) {
      Taro.showToast({ title: '请输入标题', icon: 'none' })
      return
    }
    if (!content.trim()) {
      Taro.showToast({ title: '请输入内容', icon: 'none' })
      return
    }
    if (submitting) return
    setSubmitting(true)

    try {
      let finalImage = image
      if (image && (image.startsWith('http://tmp') || image.startsWith('wxfile://'))) {
        const ext = image.split('.').pop() || 'jpg'
        const cloudPath = `post-images/${Date.now()}-${Math.random().toString(36).slice(2)}.${ext}`
        const uploadRes = await Taro.cloud.uploadFile({ cloudPath, filePath: image })
        finalImage = uploadRes.fileID
      }

      await updatePost(postId, {
        title: title.trim(),
        content: content.trim(),
        image: finalImage,
        tags: selectedTags,
      })

      Taro.showToast({ title: '保存成功', icon: 'success' })
      setTimeout(() => Taro.navigateBack(), 1000)
    } catch {
      Taro.showToast({ title: '保存失败', icon: 'none' })
    } finally {
      setSubmitting(false)
    }
  }

  return (
    <View className="edit-post">
      <View className="form-section">
        <Text className="form-label">封面图片</Text>
        <View className="image-picker" onClick={handleChooseImage}>
          {image ? (
            <Image className="preview-image" src={image} mode="aspectFill" />
          ) : (
            <View className="image-placeholder">
              <Text className="placeholder-icon">📷</Text>
              <Text className="placeholder-text">点击上传封面</Text>
            </View>
          )}
        </View>
      </View>

      <View className="form-section">
        <Text className="form-label">标题</Text>
        <Input
          className="form-input"
          placeholder="输入标题..."
          value={title}
          onInput={(e) => setTitle(e.detail.value)}
          maxlength={50}
        />
      </View>

      <View className="form-section">
        <Text className="form-label">正文</Text>
        <Textarea
          className="form-textarea"
          placeholder="分享你的运动故事..."
          value={content}
          onInput={(e) => setContent(e.detail.value)}
          maxlength={2000}
        />
      </View>

      <View className="form-section">
        <Text className="form-label">话题标签</Text>
        <View className="tag-chips">
          {TAGS.map(tag => (
            <View
              key={tag}
              className={`tag-chip ${selectedTags.includes(tag) ? 'tag-chip--active' : ''}`}
              onClick={() => toggleTag(tag)}
            >
              <Text>{tag}</Text>
            </View>
          ))}
        </View>
      </View>

      <View className={`submit-btn ${submitting ? 'submit-btn--disabled' : ''}`} onClick={handleSubmit}>
        <Text>{submitting ? '保存中...' : '保存修改'}</Text>
      </View>
    </View>
  )
}
