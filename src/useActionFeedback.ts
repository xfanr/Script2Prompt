import { onBeforeUnmount, ref, type Component } from 'vue'
import { copyText } from './clipboard'
import { Check, CopyDocument } from './icons'
import { notify } from './notification'

export function useActionFeedback() {
  const feedback = ref('')
  let timer: number

  function flash(key: string) {
    window.clearTimeout(timer)
    feedback.value = key
    timer = window.setTimeout(() => { feedback.value = '' }, 1500)
  }

  async function copyWithFeedback(text: string, key: string) {
    if (await copyText(text)) flash(key)
    else notify.error('复制失败，请重试')
  }

  function copyIcon(key: string, icon: Component = CopyDocument) {
    return feedback.value === key ? { icon: Check, class: 'action-success' } : { icon }
  }

  onBeforeUnmount(() => window.clearTimeout(timer))
  return { feedback, flash, copyWithFeedback, copyIcon }
}
