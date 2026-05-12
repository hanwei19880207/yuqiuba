import { useState } from 'react'
import Taro from '@tarojs/taro'
import { View, Text, Input, Textarea, Image } from '@tarojs/components'
import { createPost } from '../../services/post'
import { isLoggedIn, getProfile } from '../../services/user'
import './index.scss'

const TAGS = ['周末约球', '网球教学', '场馆推荐', '装备测评', '训练心得']

export default function CreatePost() {
  const [title, setTitle] = useState('')
  const [content, setContent] = useState('')
  const [image, setImage] = useState('')
  const [selectedTags, setSelectedTags] = useState<string[]>([])
  const [submitting, setSubmitting] = useState(false)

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
    if (!isLoggedIn()) {
      Taro.showToast({ title: '请先登录', icon: 'none' })
      return
    }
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
      const profile = await getProfile()
      const author = profile?.name || '球友'
      const avatar = profile?.avatar || '🎾'

      let uploadedImage = ''
      if (image) {
        const ext = image.split('.').pop() || 'jpg'
        const cloudPath = `post-images/${Date.now()}-${Math.random().toString(36).slice(2)}.${ext}`
        const uploadRes = await Taro.cloud.uploadFile({ cloudPath, filePath: image })
        uploadedImage = uploadRes.fileID
      }

      await createPost({
        title: title.trim(),
        content: content.trim(),
        image: uploadedImage,
        author,
        avatar,
        tags: selectedTags,
      })

      Taro.showToast({ title: '发布成功', icon: 'success' })
      setTimeout(() => Taro.navigateBack(), 1500)
    } catch {
      Taro.showToast({ title: '发布失败，请重试', icon: 'none' })
    } finally {
      setSubmitting(false)
    }
  }

  return (
    <View className="create-post">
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
        <Text>{submitting ? '发布中...' : '发布动态'}</Text>
      </View>
    </View>
  )
}
