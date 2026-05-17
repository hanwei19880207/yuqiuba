import { PropsWithChildren } from 'react'
import Taro from '@tarojs/taro'
import { CLOUD_ENV_ID } from './config/cloud'
import './app.scss'

let cloudInitialized = false
function initCloudOnce() {
  if (cloudInitialized) return
  if (process.env.TARO_ENV === 'weapp' && Taro.cloud) {
    try {
      Taro.cloud.init({ env: CLOUD_ENV_ID, traceUser: true })
      cloudInitialized = true
    } catch (e) {
      console.error('cloud.init failed', e)
    }
  }
}

initCloudOnce()

function App({ children }: PropsWithChildren) {
  return <>{children}</>
}

export default App
