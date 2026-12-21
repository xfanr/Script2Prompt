import { ElNotification } from 'element-plus'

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
