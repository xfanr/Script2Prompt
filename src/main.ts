import { createApp } from 'vue'
import ElementPlus from 'element-plus'
import zhCn from 'element-plus/es/locale/lang/zh-cn'
import 'element-plus/dist/index.css'
import './styles.css'
import App from './App.vue'
import { loadInitialGlobalConfig } from './config'
import { LocalRepository } from './storage'

let previewPress: PointerEvent | undefined
document.addEventListener('pointerdown',event=>{
  if(event.target instanceof HTMLImageElement && event.target.matches('.el-image-viewer__img')) previewPress=event
},true)
document.addEventListener('click',event=>{
  const start=previewPress
  previewPress=undefined
  if(start && start.target===event.target && Math.hypot(event.clientX-start.clientX,event.clientY-start.clientY)<5){
    (event.target as HTMLElement).closest('.el-image-viewer__wrapper')?.querySelector<HTMLElement>('.el-image-viewer__close')?.click()
  }
},true)

async function bootstrap() {
  try {
    const initialGlobalConfig = await loadInitialGlobalConfig()
    const repository = new LocalRepository(localStorage)
    const initialState = await repository.load(initialGlobalConfig)
    createApp(App, { initialGlobalConfig, initialState, repository }).use(ElementPlus, { locale: zhCn }).mount('#app')
  } catch (error) {
    console.error('Failed to load runtime default config.', error)
    showConfigLoadError(error)
  }
  window.s2pDesktop?.ready?.()
}

function showConfigLoadError(error: unknown) {
  const root = document.querySelector('#app')

  if (!root) {
    return
  }

  const panel = document.createElement('main')
  const title = document.createElement('h1')
  const message = document.createElement('p')
  const retry = document.createElement('button')
  panel.className = 'startup-error'
  title.textContent = '数据或配置加载失败'
  message.textContent = `${error instanceof Error ? error.message : '请检查默认配置及浏览器存储。'}。原存档已保留，请勿清除浏览器数据。`
  retry.textContent = '重新加载'
  retry.addEventListener('click', () => window.location.reload())
  panel.append(title, message, retry)
  root.replaceChildren(panel)
}

void bootstrap()
