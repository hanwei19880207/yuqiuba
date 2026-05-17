import { useEffect, useState } from 'react'
import Taro, { getCurrentInstance } from '@tarojs/taro'
import { View, Text, Input, Textarea, Image, Picker } from '@tarojs/components'
import { fetchMyVenueById, updateMyVenue } from '../../services/venue'
import { resolveCloudFileUrls } from '../../services/cloud-file'
import './index.scss'

const FACILITY_OPTIONS = ['淋浴', '更衣室', '停车场', '球拍租赁', '教练服务', '空调', '灯光', '饮水机', '餐厅', 'WiFi']
const TAG_OPTIONS = ['室内', '室外', '硬地', '红土', '草地', '新开业', '性价比高', '专业', '灯光好', '停车方便']
const MAX_IMAGES = 5

type ImageItem = { fileID: string; previewUrl: string }

const isRemote = (s: string) => !!s && (s.startsWith('cloud://') || s.startsWith('https://'))

export default function EditVenue() {
  const [venueId, setVenueId] = useState('')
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
  const [images, setImages] = useState<ImageItem[]>([])
  const [contactPerson, setContactPerson] = useState('')
  const [description, setDescription] = useState('')
  const [status, setStatus] = useState('')
  const [loading, setLoading] = useState(true)
  const [submitting, setSubmitting] = useState(false)

  useEffect(() => {
    const id = getCurrentInstance().router?.params.venueId || ''
    if (!id) {
      Taro.showToast({ title: '场馆 ID 缺失', icon: 'none' })
      setLoading(false)
      return
    }
    setVenueId(id)
    load(id)
  }, [])

  const load = async (id: string) => {
    setLoading(true)
    try {
      const v = await fetchMyVenueById(id)
      setName(v.name || '')
      setAddress(v.address || '')
      setLatitude((v as any).latitude || 0)
      setLongitude((v as any).longitude || 0)
      setPhone(v.phone || '')
      if (v.openHours && v.openHours.includes('-')) {
        const [s, e] = v.openHours.split('-')
        if (s) setOpenStart(s)
        if (e) setOpenEnd(e)
      }
      setPrice(v.price ? String(v.price) : '')
      setFacilities(v.facilities || [])
      setTags(v.tags || [])
      setContactPerson((v as any).contactPerson || '')
      setDescription((v as any).description || '')
      setStatus(v.status || '')

      // Filter out dirty refs from DB (http://tmp/..., undefined, etc.)
      const cleanFileIDs: string[] = (v.images || [])
        .filter(i => isRemote(i))

      const cloudIds = cleanFileIDs.filter(i => i.startsWith('cloud://'))
      const resolved = cloudIds.length > 0 ? await resolveCloudFileUrls(cloudIds) : []
      const map: Record<string, string> = {}
      cloudIds.forEach((id, i) => { if (resolved[i]) map[id] = resolved[i] })

      const items: ImageItem[] = cleanFileIDs.map(fid => ({
        fileID: fid,
        previewUrl: fid.startsWith('cloud://') ? (map[fid] || '') : fid,
      })).filter(it => it.previewUrl)

      setImages(items)
    } catch (e: any) {
      Taro.showToast({ title: e?.message || '加载失败', icon: 'none' })
    } finally {
      setLoading(false)
    }
  }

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
    if (list.includes(item)) setter(list.filter(i => i !== item))
    else setter([...list, item])
  }

  const handleChooseImages = () => {
    const remain = MAX_IMAGES - images.length
    if (remain <= 0) {
      Taro.showToast({ title: `最多 ${MAX_IMAGES} 张`, icon: 'none' })
      return
    }
    Taro.chooseImage({
      count: remain,
      sizeType: ['compressed'],
      sourceType: ['album', 'camera'],
      success: (res) => {
        const added: ImageItem[] = res.tempFilePaths.map(p => ({ fileID: p, previewUrl: p }))
        setImages([...images, ...added])
      },
      fail: (err) => {
        const msg = String(err?.errMsg || '')
        if (msg.includes('cancel')) return
        Taro.showToast({ title: '选择失败', icon: 'none' })
      },
    })
  }

  const removeImage = (idx: number) => {
    setImages(images.filter((_, i) => i !== idx))
  }

  const handleSubmit = async () => {
    if (submitting) return
    if (!name.trim()) { Taro.showToast({ title: '请填写名称', icon: 'none' }); return }
    if (!address.trim()) { Taro.showToast({ title: '请选择地址', icon: 'none' }); return }
    if (!phone.trim()) { Taro.showToast({ title: '请填写电话', icon: 'none' }); return }
    if (images.length === 0) { Taro.showToast({ title: '请至少保留 1 张图片', icon: 'none' }); return }

    setSubmitting(true)
    const uploaded: string[] = []
    for (const it of images) {
      if (isRemote(it.fileID)) {
        uploaded.push(it.fileID)
        continue
      }
      try {
        const ext = (it.fileID.split('.').pop() || 'jpg').split('?')[0].slice(0, 5)
        const cloudPath = `venue-images/${Date.now()}-${Math.random().toString(36).slice(2)}.${ext}`
        const res = await Taro.cloud.uploadFile({ cloudPath, filePath: it.fileID })
        if (!res.fileID) throw new Error('上传未返回 fileID')
        uploaded.push(res.fileID)
      } catch (e: any) {
        Taro.showToast({ title: '图片上传失败：' + (e?.errMsg || e?.message || '').slice(0, 20), icon: 'none' })
        setSubmitting(false)
        return
      }
    }

    try {
      await updateMyVenue(venueId, {
        name: name.trim(),
        address: address.trim(),
        latitude,
        longitude,
        phone: phone.trim(),
        openHours: `${openStart}-${openEnd}`,
        price: Number(price) || 0,
        facilities,
        tags,
        images: uploaded,
        image: uploaded[0],
        contactPerson: contactPerson.trim(),
        description: description.trim(),
      } as any)
      Taro.showToast({ title: '保存成功', icon: 'success' })
      setTimeout(() => Taro.navigateBack(), 1000)
    } catch (e: any) {
      Taro.showToast({ title: e?.message || '保存失败', icon: 'none' })
    } finally {
      setSubmitting(false)
    }
  }

  if (loading) {
    return <View className="edit-venue"><View className="loading"><Text>加载中...</Text></View></View>
  }

  return (
    <View className="edit-venue">
      {status && (
        <View className={`status-banner status-banner--${status}`}>
          <Text>当前状态：{status === 'pending' ? '审核中' : status === 'approved' ? '已通过' : status === 'rejected' ? '已驳回' : status}</Text>
          {status !== 'pending' && <Text className="status-banner__hint">修改后将重新进入审核</Text>}
        </View>
      )}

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
        <Input className="form-input" placeholder="010-12345678" type="number" value={phone} onInput={e => setPhone(e.detail.value)} />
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
        <Text className="form-label">场馆图片 * （最多 {MAX_IMAGES} 张）</Text>
        <View className="image-grid">
          {images.map((img, idx) => (
            <View key={`${img.fileID}-${idx}`} className="image-item">
              <Image className="image-preview" src={img.previewUrl} mode="aspectFill" />
              <View className="image-remove" onClick={() => removeImage(idx)}>
                <Text>×</Text>
              </View>
            </View>
          ))}
          {images.length < MAX_IMAGES && (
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
        <Text>{submitting ? '保存中...' : '保存修改'}</Text>
      </View>
    </View>
  )
}
