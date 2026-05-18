import { useState } from 'react'
import Taro from '@tarojs/taro'
import { View, Text, Input, Textarea, Image, Picker } from '@tarojs/components'
import { isLoggedIn, getOpenid } from '../../services/user'
import './index.scss'
import { useSharePage } from '../../services/share'

const FACILITY_OPTIONS = ['淋浴', '更衣室', '停车场', '球拍租赁', '教练服务', '空调', '灯光', '饮水机', '餐厅', 'WiFi']
const TAG_OPTIONS = ['室内', '室外', '硬地', '红土', '草地', '新开业', '性价比高', '专业', '灯光好', '停车方便']

export default function VenueRegister() {
  useSharePage(() => ({ title: '场馆入驻 · 来拼球', path: '/pages/venue-register/index' }))

  const [name, setName] = useState('')
  const [address, setAddress] = useState('')
  const [latitude, setLatitude] = useState(0)
  const [longitude, setLongitude] = useState(0)
  const [phone, setPhone] = useState('')
  const [openStart, setOpenStart] = useState('08:00')
  const [openEnd, setOpenEnd] = useState('22:00')
  const [price, setPrice] = useState('')
  const [facilities, setFacilities] = useState<string[]>([])
  const [tags, setTags] = useState<string[]>([])
  const [images, setImages] = useState<string[]>([])
  const [contactPerson, setContactPerson] = useState('')
  const [description, setDescription] = useState('')
  const [submitting, setSubmitting] = useState(false)

  const handleChooseLocation = () => {
    Taro.chooseLocation({
      success: (res) => {
        setAddress(res.address || res.name || '')
        setLatitude(res.latitude)
        setLongitude(res.longitude)
      },
    })
  }

  const toggleChip = (list: string[], item: string, setter: (v: string[]) => void) => {
    if (list.includes(item)) {
      setter(list.filter(i => i !== item))
    } else {
      setter([...list, item])
    }
  }

  const handleChooseImages = () => {
    const remain = 5 - images.length
    if (remain <= 0) {
      Taro.showToast({ title: '最多上传5张', icon: 'none' })
      return
    }
    Taro.chooseImage({
      count: remain,
      sizeType: ['compressed'],
      sourceType: ['album', 'camera'],
      success: (res) => {
        setImages([...images, ...res.tempFilePaths])
      },
    })
  }

  const removeImage = (idx: number) => {
    setImages(images.filter((_, i) => i !== idx))
  }

  const handleSubmit = async () => {
    if (!isLoggedIn()) {
      Taro.showToast({ title: '请先在"我的"页面登录', icon: 'none' })
      return
    }
    if (!name.trim()) {
      Taro.showToast({ title: '请填写场馆名称', icon: 'none' })
      return
    }
    if (!address.trim()) {
      Taro.showToast({ title: '请选择场馆地址', icon: 'none' })
      return
    }
    if (!phone.trim()) {
      Taro.showToast({ title: '请填写联系电话', icon: 'none' })
      return
    }
    if (images.length === 0) {
      Taro.showToast({ title: '请至少上传1张图片', icon: 'none' })
      return
    }
    if (submitting) return
    setSubmitting(true)

    try {
      const uploadedImages: string[] = []
      for (const img of images) {
        if (img.startsWith('cloud://') || img.startsWith('https://')) {
          uploadedImages.push(img)
          continue
        }
        try {
          const ext = (img.split('.').pop() || 'jpg').split('?')[0].slice(0, 5)
          const cloudPath = `venue-images/${Date.now()}-${Math.random().toString(36).slice(2)}.${ext}`
          const res = await Taro.cloud.uploadFile({ cloudPath, filePath: img })
          if (!res.fileID) throw new Error('上传未返回 fileID')
          uploadedImages.push(res.fileID)
        } catch (e: any) {
          Taro.showToast({ title: '图片上传失败：' + (e?.errMsg || e?.message || '').slice(0, 20), icon: 'none' })
          setSubmitting(false)
          return
        }
      }

      if (uploadedImages.length !== images.length) {
        Taro.showToast({ title: '部分图片未上传成功', icon: 'none' })
        setSubmitting(false)
        return
      }

      await Taro.cloud.callFunction({
        name: 'venue-register',
        data: {
          action: 'register',
          name: name.trim(),
          address: address.trim(),
          latitude,
          longitude,
          phone: phone.trim(),
          openHours: `${openStart}-${openEnd}`,
          price: Number(price) || 0,
          facilities,
          tags,
          images: uploadedImages,
          image: uploadedImages[0],
          contactPerson: contactPerson.trim(),
          description: description.trim(),
        },
      }).then((res: any) => {
        const r = res?.result
        if (r && r.errCode && r.errCode !== 0) {
          throw new Error(r.errMsg || '提交失败')
        }
        return r
      })

      Taro.showModal({
        title: '提交成功',
        content: '场馆资料已提交，等待平台审核。审核通过后将出现在公开场馆列表。',
        showCancel: false,
        confirmText: '好的',
        success: () => {
          Taro.redirectTo({ url: '/pages/my-venues/index' })
        },
      })
      return
    } catch (e: any) {
      const msg = e?.errMsg || e?.message || '提交失败，请重试'
      Taro.showModal({ title: '提交失败', content: msg, showCancel: false })
    } finally {
      setSubmitting(false)
    }
  }

  return (
    <View className="venue-register">
      <View className="form-section">
        <Text className="form-label">场馆名称 *</Text>
        <Input className="form-input" placeholder="如：望京网球馆" maxlength={50} value={name} onInput={e => setName(e.detail.value)} />
      </View>

      <View className="form-section">
        <Text className="form-label">场馆地址 *</Text>
        <View className="form-picker" onClick={handleChooseLocation}>
          <Text className={`picker-text ${address ? 'picker-text--selected' : ''}`}>{address || '点击选择位置'}</Text>
        </View>
      </View>

      <View className="form-section">
        <Text className="form-label">联系电话 *</Text>
        <Input className="form-input" placeholder="如：010-12345678" type="number" value={phone} onInput={e => setPhone(e.detail.value)} />
      </View>

      <View className="form-section">
        <Text className="form-label">联系人</Text>
        <Input className="form-input" placeholder="负责人姓名" maxlength={20} value={contactPerson} onInput={e => setContactPerson(e.detail.value)} />
      </View>

      <View className="form-section">
        <Text className="form-label">营业时间</Text>
        <View className="time-row">
          <Picker mode="time" value={openStart} onChange={e => setOpenStart(e.detail.value)}>
            <View className="form-picker form-picker--half">
              <Text className="picker-text picker-text--selected">{openStart}</Text>
            </View>
          </Picker>
          <Text className="time-sep">至</Text>
          <Picker mode="time" value={openEnd} onChange={e => setOpenEnd(e.detail.value)}>
            <View className="form-picker form-picker--half">
              <Text className="picker-text picker-text--selected">{openEnd}</Text>
            </View>
          </Picker>
        </View>
      </View>

      <View className="form-section">
        <Text className="form-label">参考价格（元/小时）</Text>
        <Input className="form-input" placeholder="0" type="digit" value={price} onInput={e => setPrice(e.detail.value)} />
      </View>

      <View className="form-section">
        <Text className="form-label">场馆设施</Text>
        <View className="chip-grid">
          {FACILITY_OPTIONS.map(f => (
            <View key={f} className={`chip ${facilities.includes(f) ? 'chip--active' : ''}`} onClick={() => toggleChip(facilities, f, setFacilities)}>
              <Text>{f}</Text>
            </View>
          ))}
        </View>
      </View>

      <View className="form-section">
        <Text className="form-label">标签</Text>
        <View className="chip-grid">
          {TAG_OPTIONS.map(t => (
            <View key={t} className={`chip ${tags.includes(t) ? 'chip--active' : ''}`} onClick={() => toggleChip(tags, t, setTags)}>
              <Text>{t}</Text>
            </View>
          ))}
        </View>
      </View>

      <View className="form-section">
        <Text className="form-label">场馆图片 * （最多5张）</Text>
        <View className="image-grid">
          {images.map((img, idx) => (
            <View key={idx} className="image-item">
              <Image className="image-preview" src={img} mode="aspectFill" />
              <View className="image-remove" onClick={() => removeImage(idx)}>
                <Text>×</Text>
              </View>
            </View>
          ))}
          {images.length < 5 && (
            <View className="image-add" onClick={handleChooseImages}>
              <Text className="image-add-icon">+</Text>
              <Text className="image-add-text">添加</Text>
            </View>
          )}
        </View>
      </View>

      <View className="form-section">
        <Text className="form-label">场馆描述</Text>
        <Textarea className="form-textarea" placeholder="介绍一下你的场馆..." maxlength={500} value={description} onInput={e => setDescription(e.detail.value)} />
      </View>

      <View className={`submit-btn ${submitting ? 'submit-btn--disabled' : ''}`} onClick={handleSubmit}>
        <Text>{submitting ? '提交中...' : '提交入驻申请'}</Text>
      </View>
    </View>
  )
}
