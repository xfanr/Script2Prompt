import { ElMessageBox } from 'element-plus'

export function closeDraft(changed: boolean, done: () => void) {
  if (!changed) return done()
  void ElMessageBox.confirm('有尚未保存的修改，确认放弃？', '放弃修改', {
    type: 'warning', confirmButtonText: '放弃修改', cancelButtonText: '继续编辑',
  }).then(() => done(), () => {})
}
