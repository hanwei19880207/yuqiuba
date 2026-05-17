import Taro from '@tarojs/taro'
import { callAdminApi } from './admin-api'

export function getAdminToken(): string {
  return Taro.getStorageSync('admin_token') || ''
}

export function setAdminToken(token: string) {
  Taro.setStorageSync('admin_token', token)
}

export function isAdminLoggedIn(): boolean {
  return !!getAdminToken()
}

export function logout() {
  Taro.removeStorageSync('admin_token')
}

export async function createLoginScene(): Promise<{ scene: string; qrUrl: string }> {
  const res = await callAdminApi('admin-auth', { action: 'createScene' })
  return { scene: res.scene, qrUrl: res.qrUrl || '' }
}

export async function checkLoginStatus(scene: string): Promise<{ status: string; token?: string }> {
  const res = await callAdminApi('admin-auth', { action: 'checkScene', scene })
  if (res.status === 'confirmed' && res.token) {
    setAdminToken(res.token)
  }
  return { status: res.status, token: res.token }
}

export async function validateSession(): Promise<boolean> {
  try {
    const res = await callAdminApi('admin-auth', { action: 'validateToken' })
    return res.errCode === 0
  } catch {
    return false
  }
}
