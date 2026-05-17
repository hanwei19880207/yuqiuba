import { postsCollection, actionsCollection, getDb } from './db'
import { getOpenid } from './user'
import { createNotification } from './notification'
import type { Post } from '../types'

function formatDate(val: any): string {
  if (!val) return ''
  if (typeof val === 'string') return val
  if (val instanceof Date) {
    const m = val.getMonth() + 1
    const d = val.getDate()
    return `${m}月${d}日`
  }
  if (val.$date) return formatDate(new Date(val.$date))
  return String(val)
}

function normalizePost(raw: any): Post {
  return {
    ...raw,
    id: raw.id || raw._id,
    createdAt: formatDate(raw.createdAt),
    comments: (raw.comments || []).map((c: any) => ({
      ...c,
      createdAt: formatDate(c.createdAt),
    })),
  }
}

export async function fetchPosts(page: number, pageSize = 6): Promise<Post[]> {
  const { data } = await postsCollection()
    .orderBy('createdAt', 'desc')
    .skip((page - 1) * pageSize)
    .limit(pageSize)
    .get()
  return (data as any[]).map(normalizePost)
}

export async function fetchPostById(id: string): Promise<Post | null> {
  const { data } = await postsCollection().doc(id).get()
  if (!data) return null
  return normalizePost(data)
}

export async function likePost(postId: string): Promise<boolean> {
  const db = getDb()
  const { data } = await actionsCollection()
    .where({ targetId: postId, type: 'like' })
    .get()

  if (data.length > 0) {
    await actionsCollection().doc(data[0]._id).remove()
    await postsCollection().doc(postId).update({
      data: { likes: db.command.inc(-1) },
    })
    return false
  } else {
    await actionsCollection().add({
      data: { targetId: postId, type: 'like', createdAt: db.serverDate() },
    })
    await postsCollection().doc(postId).update({
      data: { likes: db.command.inc(1) },
    })
    const postDoc = await postsCollection().doc(postId).field({ _openid: true }).get()
    const postData = postDoc.data as any
    if (postData?._openid) {
      const openid = getOpenid()
      if (postData._openid !== openid) {
        createNotification(postData._openid, 'like', '有人点赞了你的帖子', '你的帖子收到了一个赞', postId).catch(() => {})
      }
    }
    return true
  }
}

export async function getUserLikedPostIds(): Promise<string[]> {
  const { data } = await actionsCollection()
    .where({ type: 'like' })
    .field({ targetId: true })
    .get()
  return data.map((d: any) => d.targetId)
}

export async function addComment(postId: string, content: string, author: string, avatar: string) {
  const db = getDb()
  await postsCollection().doc(postId).update({
    data: {
      comments: db.command.push({
        each: [{ id: Date.now().toString(), author, avatar, content, createdAt: '刚刚' }],
      }),
    },
  })
  const postDoc = await postsCollection().doc(postId).field({ _openid: true }).get()
  const postData = postDoc.data as any
  if (postData?._openid) {
    const openid = getOpenid()
    if (postData._openid !== openid) {
      createNotification(postData._openid, 'comment', '有人评论了你的帖子', `${author}: ${content.slice(0, 30)}`, postId).catch(() => {})
    }
  }
}

export async function searchPosts(keyword: string): Promise<Post[]> {
  const db = getDb()
  const reg = db.RegExp({ regexp: keyword, options: 'i' })
  const { data } = await postsCollection()
    .where(db.command.or([
      { title: reg },
      { author: reg },
      { content: reg },
    ]))
    .orderBy('createdAt', 'desc')
    .limit(20)
    .get()
  return (data as any[]).map(normalizePost)
}

export async function searchPostsByTag(tag: string): Promise<Post[]> {
  const { data } = await postsCollection()
    .where({ tags: tag })
    .orderBy('createdAt', 'desc')
    .limit(20)
    .get()
  return (data as any[]).map(normalizePost)
}

export async function createPost(postData: { title: string; content: string; image?: string; author: string; avatar: string; tags?: string[] }): Promise<string> {
  const db = getDb()
  const openid = getOpenid()
  const { _id } = await postsCollection().add({
    data: {
      ...postData,
      openid,
      likes: 0,
      comments: [],
      createdAt: db.serverDate(),
    },
  })
  return _id as string
}

export async function fetchMyPosts(): Promise<Post[]> {
  const openid = getOpenid()
  const { data } = await postsCollection()
    .where({ openid })
    .orderBy('createdAt', 'desc')
    .limit(50)
    .get()
  return (data as any[]).map(normalizePost)
}

export async function deletePost(postId: string): Promise<void> {
  await postsCollection().doc(postId).remove()
}

export async function updatePost(postId: string, data: { title?: string; content?: string; image?: string; tags?: string[] }): Promise<void> {
  await postsCollection().doc(postId).update({ data })
}
