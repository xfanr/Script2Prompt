<template>
  <el-dialog v-model="visible" title="WebDAV 设置" width="560px" align-center class="app-modal"
    :before-close="beforeClose" @open="draft = { ...settings }">
    <el-form id="webdav-settings-form" name="webdav-settings" method="post" autocomplete="on" label-position="top" :disabled="Boolean(action)" @submit.prevent="submit($event)">
      <el-form-item label="WebDAV 地址">
        <div class="webdav-address-row">
          <el-input v-model="draft.baseUrl" :placeholder="addressPlaceholder" clearable />
          <el-button :loading="action === 'test'" @click="submit()">测试</el-button>
        </div>
      </el-form-item>
      <div class="webdav-credentials-grid">
        <el-form-item label="用户名" for="webdav-settings-username">
          <el-input id="webdav-settings-username" v-model="draft.username" name="username" autocomplete="username" clearable />
        </el-form-item>
        <el-form-item label="密码" for="webdav-settings-password">
          <el-input id="webdav-settings-password" v-model="draft.password" name="password" type="password" autocomplete="current-password" show-password />
        </el-form-item>
      </div>
      <div class="webdav-sync-status">
        <span>最近完整同步</span>
        <strong>{{ syncTime }}</strong>
      </div>
    </el-form>
    <template #footer>
      <el-button :disabled="Boolean(action)" @click="emit('import-backup')">导入单文件</el-button>
      <el-button :disabled="Boolean(action)" @click="emit('export-backup')">导出单文件</el-button>
      <el-button type="primary" native-type="submit" form="webdav-settings-form" :disabled="Boolean(action)">保存</el-button>
    </template>
  </el-dialog>
</template>

<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import { ElMessageBox } from 'element-plus'
import { notify } from '../notification'
import { normalizeWebDavSettings, type WebDavAction, type WebDavSettings } from '../webdav'

const visible = defineModel<boolean>({ required: true })
const props = defineProps<{ settings: WebDavSettings; action: WebDavAction | null }>()
const emit = defineEmits<{
  save: [settings: WebDavSettings]
  test: [settings: WebDavSettings]
  'import-backup': []
  'export-backup': []
}>()
const draft = ref({ ...props.settings })
const addressPlaceholder = window.s2pDesktop ? 'https://example.com/webdav/' : '/webdav/'
watch(() => props.settings, settings => { draft.value = { ...settings } })

const syncTime = computed(() => {
  if (!draft.value.lastSyncedAt) return '尚未同步'
  const date = new Date(draft.value.lastSyncedAt)
  return Number.isNaN(date.getTime()) ? '尚未同步' : date.toLocaleString('zh-CN', { hour12: false })
})

function submit(event?: SubmitEvent) {
  if (event) {
    const form = new FormData(event.target as HTMLFormElement)
    draft.value.username = String(form.get('username') ?? '')
    draft.value.password = String(form.get('password') ?? '')
  }
  try {
    const settings = normalizeWebDavSettings(draft.value)
    if (event) emit('save', settings)
    else emit('test', settings)
  } catch (error) {
    notify.warning(error instanceof Error ? error.message : 'WebDAV 设置有误，请检查连接信息')
  }
}

function beforeClose(done: () => void) {
  if (props.action) return
  if (JSON.stringify(draft.value) === JSON.stringify(props.settings)) return done()
  void ElMessageBox.confirm('设置中存在尚未保存的修改，确认放弃？', '放弃修改', {
    type: 'warning', confirmButtonText: '放弃修改', cancelButtonText: '继续编辑',
  }).then(() => done(), () => {})
}
</script>
