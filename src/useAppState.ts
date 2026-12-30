import { computed, nextTick, onBeforeUnmount, onMounted, onUnmounted, reactive, ref, toRaw, watch } from 'vue'
import { LocalRepository, type SyncTarget } from './storage'
import { notify } from './notification'
import type { AppState } from './types'

export function useAppState(initialState: AppState, repository: LocalRepository) {
  const state = reactive<AppState>(initialState)
  const saveError = ref('')
  const isReplacing = ref(false)
  let applying = false
  let lastSignature = signature()
  let saving: Promise<boolean> | null = null
  let inputSaveTimer: number | undefined
  let inputSaveStartedAt = 0

  function signature() {
    const { lastSavedAt, ...data } = toRaw(state)
    return JSON.stringify(data)
  }

  async function drainSaves() {
    try {
      while (inputSaveTimer === undefined) {
        const nextSignature = signature()
        if (nextSignature === lastSignature && !saveError.value) break
        state.lastSavedAt = await repository.save(toRaw(state))
        lastSignature = nextSignature
        saveError.value = ''
      }
      saveError.value = ''
      return true
    } catch (error) {
      const message = error instanceof Error ? error.message : '浏览器存储空间不足或不可用'
      if (saveError.value !== message) notify.error(`自动保存失败：${message}`)
      saveError.value = message
      return false
    }
  }

  function saveNow(): Promise<boolean> {
    if (inputSaveTimer !== undefined) {
      window.clearTimeout(inputSaveTimer)
      inputSaveTimer = undefined
      saveWatcher.resume()
    }
    if (!saving) saving = drainSaves().finally(() => { saving = null })
    return saving
  }

  function deferInputSave() {
    const now = performance.now()
    if (inputSaveTimer === undefined) {
      inputSaveStartedAt = now
      saveWatcher.pause()
    }
    window.clearTimeout(inputSaveTimer)
    inputSaveTimer = window.setTimeout(() => { void saveNow() }, Math.min(450, Math.max(0, 5000 - (now - inputSaveStartedAt))))
  }

  async function replaceState(next: AppState, syncUpdate?: { identity: string; update: (target: SyncTarget) => void }) {
    const before = signature()
    if (!await saveNow()) throw new Error(saveError.value)
    if (signature() !== before) throw new Error('保存期间本地数据已变化，请重新下载后确认')
    isReplacing.value = true
    await nextTick()
    // Persist before touching the live UI, including the new sync baselines.
    try {
      next.lastSavedAt = await repository.save(next, syncUpdate)
      applying = true
      Object.assign(state, next)
      lastSignature = signature()
      saveError.value = ''
      await nextTick()
    } finally {
      applying = false
      isReplacing.value = false
      if (signature() !== lastSignature) void saveNow()
    }
  }

  const activeEpisode = computed(() =>
    state.episodes.find((episode) => episode.id === state.activeEpisodeId) ?? state.episodes[0],
  )

  function saveChanges() {
    if (inputSaveTimer === undefined && !applying && !isReplacing.value) void saveNow()
  }
  watch(() => [state.activeEpisodeId, state.singleExpandedShotId, state.shotViewMode], saveChanges)
  const saveWatcher = watch(() => [state.version, state.globalConfig, state.pointInvoices, state.episodeGroups, state.episodes], saveChanges, { deep: true })

  function beforeUnload(event: BeforeUnloadEvent) {
    if (inputSaveTimer !== undefined || saving || isReplacing.value || signature() !== lastSignature) {
      event.preventDefault()
      event.returnValue = ''
      if (window.s2pDesktop && !isReplacing.value) {
        void saveNow().then(saved => { if (saved) window.close() })
      }
    }
  }
  function saveWhenHidden() {
    if (document.hidden && inputSaveTimer !== undefined) void saveNow()
  }
  onMounted(() => {
    window.addEventListener('beforeunload', beforeUnload)
    document.addEventListener('visibilitychange', saveWhenHidden)
  })
  onBeforeUnmount(() => { if (inputSaveTimer !== undefined) void saveNow() })
  onUnmounted(() => {
    window.removeEventListener('beforeunload', beforeUnload)
    document.removeEventListener('visibilitychange', saveWhenHidden)
  })

  return { state, activeEpisode, saveError, saveNow, deferInputSave, replaceState, isReplacing }
}
