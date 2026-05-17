import { useState, useEffect } from 'react'
import Taro from '@tarojs/taro'
import { View, Text, Input, Textarea, Image, Picker } from '@tarojs/components'
import { getProfile, updateProfile } from '../../services/user'
import { resolveCloudFileUrls } from '../../services/cloud-file'
import './index.scss'

const defaultAvatar = '/assets/images/avatar.jpg'

const isRemoteUrl = (p: string) => p.startsWith('cloud://') || p.startsWith('https://')

const LEVELS = ['NTRP 1.0', 'NTRP 1.5', 'NTRP 2.0', 'NTRP 2.5', 'NTRP 3.0', 'NTRP 3.5', 'NTRP 4.0', 'NTRP 4.5', 'NTRP 5.0']

export default function EditProfile() {
  const [nickName, setNickName] = useState('')
  const [level, setLevel] = useState('NTRP 2.5')
  const [bio, setBio] = useState('')
  const [avatarUrl, setAvatarUrl] = useState('')
  const [bgImageUrl, setBgImageUrl] = useState('')
  const [avatarFileID, setAvatarFileID] = useState('')
  const [bgFileID, setBgFileID] = useState('')
  const [submitting, setSubmitting] = useState(false)

  useEffect(() => {
    const load = async () => {
      const profile = await getProfile()
      if (profile) {
        setNickName(profile.name || '')
        setLevel(profile.level || 'NTRP 2.5')
        setBio(profile.bio || '')
        const rawAvatar = profile.avatar || ''
        const rawBg = (profile as any).bgImage || ''
        setAvatarFileID(rawAvatar.startsWith('cloud://') ? rawAvatar : '')
        setBgFileID(rawBg.startsWith('cloud://') ? rawBg : '')
        const [a, b] = await resolveCloudFileUrls([rawAvatar, rawBg])
        setAvatarUrl(a)
        setBgImageUrl(b)
      }
    }
    load()
  }, [])

  const handleChooseAvatar = () => {
    Taro.chooseImage({
      count: 1,
      sizeType: ['compressed'],
      sourceType: ['album', 'camera'],
      success: (res) => {
        const path = res.tempFilePaths?.[0]
        if (path) {
          setAvatarUrl(path)
          setAvatarFileID('')
        } else {
          Taro.showToast({ title: '未获取到图片', icon: 'none' })
        }
      },
      fail: (err) => {
        const msg = String(err?.errMsg || '')
        if (msg.includes('cancel')) return
        Taro.showToast({ title: '选择失败: ' + msg, icon: 'none' })
      },
    })
  }

  const handleChooseBg = () => {
    Taro.chooseImage({
      count: 1,
      sizeType: ['compressed'],
      sourceType: ['album', 'camera'],
      success: (res) => {
        const path = res.tempFilePaths?.[0]
        if (path) {
          setBgImageUrl(path)
          setBgFileID('')
        } else {
          Taro.showToast({ title: '未获取到图片', icon: 'none' })
        }
      },
      fail: (err) => {
        const msg = String(err?.errMsg || '')
        if (msg.includes('cancel')) return
        Taro.showToast({ title: '选择失败: ' + msg, icon: 'none' })
      },
    })
  }

  const handleSave = async () => {
    if (!nickName.trim()) {
      Taro.showToast({ title: '请输入昵称', icon: 'none' })
      return
    }
    setSubmitting(true)
    try {
      let finalAvatarFileID = avatarFileID
      const needUploadAvatar = !!avatarUrl && !avatarFileID && !isRemoteUrl(avatarUrl)
      if (needUploadAvatar) {
        const ext = (avatarUrl.split('.').pop() || 'jpg').split('?')[0].slice(0, 5)
        const cloudPath = `avatars/${Date.now()}-${Math.random().toString(36).slice(2)}.${ext}`
        const uploadRes = await Taro.cloud.uploadFile({ cloudPath, filePath: avatarUrl })
        if (!uploadRes.fileID) throw new Error('头像上传失败')
        finalAvatarFileID = uploadRes.fileID
      }

      let finalBgFileID = bgFileID
      const needUploadBg = !!bgImageUrl && !bgFileID && !isRemoteUrl(bgImageUrl)
      if (needUploadBg) {
        const ext = (bgImageUrl.split('.').pop() || 'jpg').split('?')[0].slice(0, 5)
        const cloudPath = `bg-images/${Date.now()}-${Math.random().toString(36).slice(2)}.${ext}`
        const uploadRes = await Taro.cloud.uploadFile({ cloudPath, filePath: bgImageUrl })
        if (!uploadRes.fileID) throw new Error('背景图上传失败')
        finalBgFileID = uploadRes.fileID
      }

      const persistedAvatar = finalAvatarFileID || (avatarUrl.startsWith('https://') ? avatarUrl : '')
      const persistedBg = finalBgFileID || (bgImageUrl.startsWith('https://') ? bgImageUrl : '')
      await updateProfile({ nickName: nickName.trim(), avatarUrl: persistedAvatar, level, bio: bio.trim(), bgImage: persistedBg })
      Taro.showToast({ title: '保存成功', icon: 'success' })
      setTimeout(() => Taro.navigateBack(), 1000)
    } catch (err: any) {
      const msg = err?.errMsg || err?.message || '保存失败'
      Taro.showToast({ title: msg.slice(0, 30), icon: 'none' })
    }
    setSubmitting(false)
  }

  return (
    <View className="edit-profile">
      <View className="form-section avatar-section">
        <Text className="form-label">头像</Text>
        <View className="avatar-picker" onClick={handleChooseAvatar}>
          <Image key={avatarUrl || 'default'} className="avatar-preview" src={avatarUrl || defaultAvatar} mode="aspectFill" />
          <View className="avatar-overlay">
            <Text>更换</Text>
          </View>
        </View>
      </View>

      <View className="form-section bg-section">
        <Text className="form-label">背景图</Text>
        <View className="bg-picker" onClick={handleChooseBg}>
          {bgImageUrl ? (
            <Image key={bgImageUrl} className="bg-preview" src={bgImageUrl} mode="aspectFill" />
          ) : (
            <View className="bg-placeholder"><Text>点击选择背景图</Text></View>
          )}
          <View className="bg-overlay"><Text>更换</Text></View>
        </View>
      </View>

      <View className="form-section">
        <Text className="form-label">昵称</Text>
        <Input
          className="form-input"
          placeholder="输入昵称"
          value={nickName}
          onInput={(e) => setNickName(e.detail.value)}
          maxlength={20}
        />
      </View>

      <View className="form-section">
        <Text className="form-label">水平等级</Text>
        <Picker mode="selector" range={LEVELS} value={LEVELS.indexOf(level)} onChange={(e) => setLevel(LEVELS[e.detail.value])}>
          <View className="form-picker">
            <Text className="picker-text picker-text--selected">{level}</Text>
          </View>
        </Picker>
      </View>

      <View className="form-section">
        <Text className="form-label">个人简介</Text>
        <Textarea
          className="form-textarea"
          placeholder="介绍一下自己..."
          value={bio}
          onInput={(e) => setBio(e.detail.value)}
          maxlength={100}
        />
      </View>

      <View className={`save-btn ${submitting ? 'save-btn--disabled' : ''}`} onClick={submitting ? undefined : handleSave}>
        <Text>{submitting ? '保存中...' : '保存'}</Text>
      </View>
    </View>
  )
}
