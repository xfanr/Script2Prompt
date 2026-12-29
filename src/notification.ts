import { ElNotification, ElLink } from 'element-plus'
import { h, onScopeDispose } from 'vue'

export function notifyUndo(message:string, undo:()=>void, onClose?:()=>void) {
  return notifyAction(message,'撤销',undo,'success',onClose)
}

export function notifyAction(message:string, label:string, action:()=>void, type:'success'|'warning'='success', onClose?:()=>void) {
  const note=ElNotification({
    type, onClose, position:'bottom-left', customClass:'app-notification',
    duration:8000, progress:true, pauseOnHover:true, showClose:true,
    message:()=>h('span',{class:'notification-action'},[message,h(ElLink,{type:'primary',underline:'never',onClick:()=>{
      note.close()
      action()
    }},()=>label)]),
  })
  return note.close
}

// Draft changes can only be undone while their editor is open.
export function useDraftUndo() {
  const pending = new Set<() => void>()
  onScopeDispose(() => pending.forEach(close => close()))
  return (message: string, undo: () => void) => {
    const close = notifyUndo(message, undo, () => pending.delete(close))
    pending.add(close)
  }
}

type NotificationType = 'success' | 'warning' | 'info' | 'error'

const duration = { success: 2000, info: 3000, warning: 4500, error: 6000 }

function openNotification(type: NotificationType, message: string) {
  ElNotification({
    type,
    message,
    position: 'bottom-left',
    customClass: 'app-notification',
    showClose: true,
    progress: true,
    pauseOnHover: true,
    duration: duration[type],
  })
}

export const notify = {
  success: (message: string) => openNotification('success', message),
  warning: (message: string) => openNotification('warning', message),
  info: (message: string) => openNotification('info', message),
  error: (message: string) => openNotification('error', message),
}
