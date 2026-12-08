<template>
  <el-dialog
    :model-value="modelValue"
    title="全局设置"
    width="900px"
    align-center
    class="global-config-dialog app-modal"
    :before-close="handleBeforeClose"
    @update:model-value="emit('update:modelValue', $event)"
  >
    <template #header="{ titleId, titleClass }">
      <span :id="titleId" :class="titleClass">全局设置</span>
      <nav class="app-modal-sections" aria-label="全局设置分类">
        <el-link v-for="tab in configTabs" :key="tab.value" :type="activeTab === tab.value ? 'primary' : 'default'" underline="never" href="#" :aria-current="activeTab === tab.value ? 'page' : undefined" @click.prevent="activeTab = tab.value">{{ tab.label }}</el-link>
      </nav>
    </template>
    <el-tabs v-model="activeTab" class="global-config-tabs">
      <el-tab-pane label="提示词" name="prompt">
        <div class="global-config-scroll-pane">
          <el-form v-if="selectedProfile" class="global-config-form" label-position="top">
            <el-form-item>
              <SchemeSelect v-model="selectedProfileId" label="方案" item-label="方案" :items="draft.prompt.profiles"
                @add="addManagedScheme('prompt', $event)" @rename="(id, name) => renameManagedScheme(draft.prompt.profiles, id, name)"
                @remove="removeManagedScheme('prompt', $event)" @move="(id, direction) => moveManagedScheme(draft.prompt.profiles, id, direction)" />
            </el-form-item>
            <el-form-item label="基础设定前缀">
              <el-input v-model="selectedProfile.basePrefix" class="global-config-textarea" type="textarea" :rows="7" resize="vertical" />
            </el-form-item>
            <el-form-item label="基础设定后缀">
              <el-input v-model="selectedProfile.baseSuffix" />
              <div class="config-field-help">仅在当前分镜配置的有效角色超过 2 个时追加。</div>
            </el-form-item>
            <el-form-item label="场景与角色设定前缀">
              <el-input v-model="selectedProfile.sceneRolePrefix" />
            </el-form-item>
            <el-form-item label="场景与角色设定后缀">
              <el-input v-model="selectedProfile.sceneRoleSuffix" />
            </el-form-item>
            <el-form-item label="分镜详情前缀">
              <el-input v-model="selectedProfile.shotPrefix" />
            </el-form-item>
          </el-form>
        </div>
      </el-tab-pane>

      <el-tab-pane label="预设" name="presets" lazy>
        <div class="global-config-scroll-pane">
          <el-form class="global-config-form" label-position="top">
            <el-form-item>
              <SchemeSelect v-model="selectedShotPresetId" label="预设片段" item-label="预设" :items="shotPresetOptions" allow-empty
                @add="addShotPreset" @rename="renameShotPreset" @remove="removeShotPreset"
                @move="(id, direction) => moveManagedScheme(draft.shotPresets, id, direction)" />
            </el-form-item>
            <template v-if="selectedShotPreset && shotPresetTiming">
              <el-form-item label="预设片段">
                <div class="preset-editor-shell">
                  <ShotTextEditor :key="selectedShotPreset.id" :history-key="selectedShotPreset" :model-value="selectedShotPreset.content"
                    :characters="[]" :timing-character-names="[]" :voices="[]" :inline-blocks="[]" :first-frame-mode="false"
                    :timing-segments="selectedShotPreset.timingSegments ?? []" :precision-timing="selectedShotPreset.precisionTiming"
                    :timing="shotPresetTiming" timing-display="precise" :shot-presets="[]" :camera-presets="draft.shotCameraPresets"
                    preset-editor @update-content="updateShotPresetContent" />
                </div>
              </el-form-item>
            </template>
            <el-divider />
            <el-form-item>
              <SchemeSelect v-model="selectedCameraPresetId" label="预设镜头" item-label="预设" :items="draft.shotCameraPresets" allow-empty
                @add="addCameraPreset" @rename="(id, name) => renameManagedScheme(draft.shotCameraPresets, id, name)"
                @remove="removeCameraPreset" @move="(id, direction) => moveManagedScheme(draft.shotCameraPresets, id, direction)" />
            </el-form-item>
            <template v-if="selectedCameraPreset">
              <div class="camera-preset-fields">
                <el-form-item v-for="group in SHOT_CAMERA_GROUPS" :key="group.key" :label="group.label">
                  <el-select v-model="selectedCameraPreset.camera[group.key]" filterable allow-create default-first-option clearable
                    :value-on-clear="''" placeholder="不设置">
                    <el-option v-for="option in group.options" :key="option" :label="option" :value="option" />
                  </el-select>
                </el-form-item>
              </div>
              <el-form-item label="镜头说明">
                <el-input v-model="selectedCameraPreset.camera.text" type="textarea" :rows="3" resize="vertical" />
              </el-form-item>
            </template>
            <el-divider />
            <el-form-item>
              <SchemeSelect v-model="draft.prompt.activeEnsembleAppearanceTemplateId" label="群像模板" item-label="模板"
                :items="draft.prompt.ensembleAppearanceTemplates" @add="addManagedScheme('ensemble', $event)"
                @rename="(id, name) => renameManagedScheme(draft.prompt.ensembleAppearanceTemplates, id, name)" @remove="removeManagedScheme('ensemble', $event)"
                @move="(id, direction) => moveManagedScheme(draft.prompt.ensembleAppearanceTemplates, id, direction)" />
            </el-form-item>
            <el-form-item label="群像描述模板">
              <el-input v-model="selectedTemplate.content" type="textarea" :rows="3" resize="vertical" />
            </el-form-item>
          </el-form>
        </div>
      </el-tab-pane>

      <el-tab-pane label="数据收集" name="data">
        <div class="global-config-scroll-pane">
          <el-form class="global-config-form" label-position="top">
            <el-form-item>
              <div class="dialogue-rule-config">
                <div class="dialogue-rule-heading">
                  <span>对接人选项</span>
                  <div class="dialogue-rule-actions">
                    <el-button :icon="Plus" text type="primary" @click="addContactPersonOption">添加人员</el-button>
                    <el-dropdown trigger="click" placement="bottom-end" max-height="320px" :disabled="!draft.dataCollection.contactPersonOptions.length" @command="removeContactPersonOption">
                      <el-button :icon="Delete" text type="danger" title="删除对接人选项" aria-label="删除对接人选项" :disabled="!draft.dataCollection.contactPersonOptions.length" />
                      <template #dropdown>
                        <el-dropdown-menu>
                          <el-dropdown-item v-for="option in draft.dataCollection.contactPersonOptions" :key="option.id" :command="option.id">{{ option.label.trim() || '未命名人员' }}</el-dropdown-item>
                        </el-dropdown-menu>
                      </template>
                    </el-dropdown>
                  </div>
                </div>
                <div v-if="!draft.dataCollection.contactPersonOptions.length" class="empty-note">暂无对接人选项</div>
                <VueDraggable v-else v-model="draft.dataCollection.contactPersonOptions" class="dialogue-rule-list" :animation="150" :bubble-scroll="false" handle=".config-option-drag-handle" ghost-class="character-drag-ghost">
                  <div v-for="option in draft.dataCollection.contactPersonOptions" :key="option.id" class="contact-person-option-row">
                    <el-button class="config-option-drag-handle" :icon="Sort" text type="primary" :aria-label="`拖拽排序人员${option.label}`" title="拖拽排序" />
                    <el-input v-model="option.label" placeholder="输入对接人名称" aria-label="对接人名称" clearable />
                  </div>
                </VueDraggable>
              </div>
            </el-form-item>
            <el-form-item>
              <div class="dialogue-rule-config">
                <div class="dialogue-rule-heading">
                  <span>评分备注前缀</span>
                  <div class="dialogue-rule-actions">
                    <el-button :icon="Plus" text type="primary" @click="addReviewNotePrefixOption">添加选项</el-button>
                    <el-dropdown trigger="click" placement="bottom-end" max-height="320px" :disabled="!draft.dataCollection.reviewNotePrefixOptions.length" @command="removeReviewNotePrefixOption">
                      <el-button :icon="Delete" text type="danger" title="删除评分备注前缀" aria-label="删除评分备注前缀" :disabled="!draft.dataCollection.reviewNotePrefixOptions.length" />
                      <template #dropdown>
                        <el-dropdown-menu>
                          <el-dropdown-item v-for="option in draft.dataCollection.reviewNotePrefixOptions" :key="option.id" :command="option.id">
                            {{ option.category.trim() || '未命名分类' }} → {{ option.label.trim() || '未命名选项' }}
                          </el-dropdown-item>
                        </el-dropdown-menu>
                      </template>
                    </el-dropdown>
                  </div>
                </div>
                <div v-if="!draft.dataCollection.reviewNotePrefixOptions.length" class="empty-note">暂无评分备注前缀</div>
                <VueDraggable v-else v-model="draft.dataCollection.reviewNotePrefixOptions" class="dialogue-rule-list" :animation="150" :bubble-scroll="false" handle=".config-option-drag-handle" ghost-class="character-drag-ghost">
                  <div v-for="option in draft.dataCollection.reviewNotePrefixOptions" :key="option.id" class="review-note-prefix-option-row">
                    <el-button class="config-option-drag-handle" :icon="Sort" text type="primary" :aria-label="`拖拽排序评分备注${option.category}→${option.label}`" title="拖拽排序" />
                    <el-input v-model="option.category" placeholder="输入一级分类" clearable />
                    <el-input v-model="option.label" placeholder="输入二级选项" clearable />
                  </div>
                </VueDraggable>
              </div>
            </el-form-item>
          </el-form>
        </div>
      </el-tab-pane>

      <el-tab-pane label="提取台词" name="dialogue">
        <div class="global-config-scroll-pane">
          <el-form class="global-config-form" label-position="top">
            <el-form-item>
              <div class="dialogue-rule-config">
                <div class="dialogue-rule-heading">
                  <span>台词替换规则</span>
                  <div class="dialogue-rule-actions">
                    <el-button :icon="Plus" text type="primary" @click="addDialogueReplacementRule">添加规则</el-button>
                    <el-dropdown trigger="click" placement="bottom-end" max-height="320px" :disabled="!draft.dialogueExtraction.replacementRules.length" @command="removeDialogueReplacementRule">
                      <el-button :icon="Delete" text type="danger" title="删除替换规则" aria-label="删除替换规则" :disabled="!draft.dialogueExtraction.replacementRules.length" />
                      <template #dropdown>
                        <el-dropdown-menu>
                          <el-dropdown-item v-for="rule in draft.dialogueExtraction.replacementRules" :key="rule.id" :command="rule.id">
                            {{ rule.forbidden.trim() || '未填写词语' }} → {{ rule.replacement.trim() || '空文本' }}
                          </el-dropdown-item>
                        </el-dropdown-menu>
                      </template>
                    </el-dropdown>
                  </div>
                </div>
                <div v-if="!draft.dialogueExtraction.replacementRules.length" class="empty-note">暂无替换规则</div>
                <VueDraggable v-else v-model="draft.dialogueExtraction.replacementRules" class="dialogue-rule-list" :animation="150" :bubble-scroll="false" handle=".config-option-drag-handle" ghost-class="character-drag-ghost">
                  <div v-for="rule in draft.dialogueExtraction.replacementRules" :key="rule.id" class="dialogue-rule-row">
                    <el-button class="config-option-drag-handle" :icon="Sort" text type="primary" :aria-label="`拖拽排序替换规则${rule.forbidden}`" title="拖拽排序" />
                    <el-input v-model="rule.forbidden" placeholder="输入待替换词语" clearable />
                    <el-input v-model="rule.replacement" placeholder="输入替换内容，可留空" clearable />
                  </div>
                </VueDraggable>
              </div>
            </el-form-item>
          </el-form>
        </div>
      </el-tab-pane>

      <el-tab-pane label="外观" name="appearance" lazy>
        <div class="global-config-scroll-pane">
          <ShotAppearanceSettings v-if="modelValue && activeTab === 'appearance'" v-model="draft.appearance.shotColors" />
        </div>
      </el-tab-pane>

      <el-tab-pane label="WebDAV" name="webdav">
        <div class="global-config-scroll-pane">
          <el-form id="webdav-settings-form" name="webdav-settings" method="post" class="global-config-form" autocomplete="on" label-position="top" :disabled="Boolean(webDavAction)" @submit.prevent="saveWebDavSettingsDraft">
            <el-form-item label="WebDAV 地址">
              <el-input v-model="webDavDraft.baseUrl" placeholder="/webdav/" clearable />
            </el-form-item>
            <div class="webdav-credentials-grid">
              <el-form-item label="用户名" for="webdav-settings-username">
                <el-input id="webdav-settings-username" v-model="webDavDraft.username" name="username" autocomplete="username" clearable />
              </el-form-item>
              <el-form-item label="密码" for="webdav-settings-password">
                <el-input id="webdav-settings-password" v-model="webDavDraft.password" name="password" type="password" autocomplete="current-password" show-password />
              </el-form-item>
            </div>
            <div class="webdav-sync-status">
              <span>最近完整同步</span>
              <strong>{{ formattedWebDavSyncTime }}</strong>
            </div>
            <div class="webdav-backup-actions">
              <el-button @click="emit('import-backup')">导入单文件</el-button>
              <el-button @click="emit('export-backup')">导出单文件</el-button>
            </div>
          </el-form>
        </div>
      </el-tab-pane>
    </el-tabs>

    <template #footer>
      <template v-if="activeTab === 'webdav'">
        <el-button :loading="webDavAction === 'test'" :disabled="Boolean(webDavAction)" @click="testWebDavConnection">测试</el-button>
        <el-button type="primary" native-type="submit" form="webdav-settings-form" :disabled="Boolean(webDavAction)">保存</el-button>
      </template>
      <template v-else>
        <el-button :loading="isResetting" @click="resetFromServer">恢复初始配置</el-button>
        <el-button type="primary" @click="save">保存</el-button>
      </template>
    </template>
  </el-dialog>
</template>

<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import { VueDraggable } from 'vue-draggable-plus'
import { ElMessageBox } from 'element-plus'
import { Delete, Plus, Sort } from '../icons'
import SchemeSelect from './SchemeSelect.vue'
import ShotAppearanceSettings from './ShotAppearanceSettings.vue'
import ShotTextEditor from './ShotTextEditor.vue'
import { activeEnsembleAppearanceTemplate, cloneGlobalConfig, loadRuntimeDefaultConfig, normalizeGlobalConfig } from '../config'
import { createContactPersonOption, createDialogueReplacementRule, createId, createReviewNotePrefixOption } from '../defaults'
import { outputShotTiming } from '../precisionTiming'
import { reconcileTimingSegments } from '../timing'
import { SHOT_CAMERA_GROUPS, type GlobalConfig, type ShotInlineBlock, type ShotTimeBlock, type ShotTimingSegment } from '../types'
import { notify } from '../notification'
import { normalizeWebDavSettings, type WebDavAction, type WebDavSettings } from '../webdav'

type GlobalConfigTab = 'prompt' | 'presets' | 'data' | 'dialogue' | 'appearance' | 'webdav'
type SchemeKind = 'prompt' | 'ensemble'

const props = defineProps<{
  modelValue: boolean
  config: GlobalConfig
  webDavSettings: WebDavSettings
  webDavAction: WebDavAction | null
}>()

const emit = defineEmits<{
  'update:modelValue': [value: boolean]
  save: [config: GlobalConfig]
  'webdav-save': [settings: WebDavSettings]
  'webdav-test': [settings: WebDavSettings]
  'import-backup': []
  'export-backup': []
}>()

const activeTab = ref<GlobalConfigTab>('prompt')
const configTabs: { value: GlobalConfigTab; label: string }[] = [
  { value: 'prompt', label: '提示词' },
  { value: 'presets', label: '预设' },
  { value: 'data', label: '数据收集' },
  { value: 'dialogue', label: '提取台词' },
  { value: 'appearance', label: '外观' },
  { value: 'webdav', label: 'WebDAV' },
]
const draft = ref<GlobalConfig>(cloneGlobalConfig(props.config))
const selectedProfileId = ref(props.config.prompt.activeProfileId)
const selectedShotPresetId = ref(props.config.shotPresets[0]?.id ?? '')
const selectedCameraPresetId = ref(props.config.shotCameraPresets[0]?.id ?? '')
const initialSignature = ref('')
const webDavDraft = ref<WebDavSettings>({ ...props.webDavSettings })
const initialWebDavSignature = ref('')
const isResetting = ref(false)

const selectedProfile = computed(() => draft.value.prompt.profiles.find((profile) => profile.id === selectedProfileId.value) ?? null)
const selectedTemplate = computed(() => activeEnsembleAppearanceTemplate(draft.value))
const shotPresetOptions = computed(() => draft.value.shotPresets.map(({ id, title }) => ({ id, name: title })))
const selectedShotPreset = computed(() => draft.value.shotPresets.find(preset => preset.id === selectedShotPresetId.value))
const shotPresetTiming = computed(() => {
  const preset = selectedShotPreset.value
  if (!preset) return
  return outputShotTiming({
    text: preset.content, timingSegments: preset.timingSegments ?? [], precisionTiming: preset.precisionTiming,
    inlineBlocks: [], characters: [], firstFrameMode: false, thirtySecondMode: false, timingDisplay: 'precise', timingBlocks: 'initialized',
  })
})
const selectedCameraPreset = computed(() => draft.value.shotCameraPresets.find(preset => preset.id === selectedCameraPresetId.value))
const isGlobalConfigDirty = computed(() => JSON.stringify(draft.value) !== initialSignature.value)
const isWebDavDirty = computed(() => JSON.stringify(webDavDraft.value) !== initialWebDavSignature.value)
const isDirty = computed(() => isGlobalConfigDirty.value || isWebDavDirty.value)
const formattedWebDavSyncTime = computed(() => {
  if (!webDavDraft.value.lastSyncedAt) {
    return '尚未同步'
  }

  const date = new Date(webDavDraft.value.lastSyncedAt)
  return Number.isNaN(date.getTime()) ? '尚未同步' : date.toLocaleString('zh-CN', { hour12: false })
})

watch(() => props.modelValue, (visible) => {
  if (visible) initializeDraft(props.config, props.webDavSettings)
})

watch(() => props.webDavSettings, (settings) => {
  webDavDraft.value = { ...settings }
  initialWebDavSignature.value = JSON.stringify(webDavDraft.value)
}, { deep: true })

watch(() => props.config, (config) => {
  draft.value = cloneGlobalConfig(config)
  selectedProfileId.value = config.prompt.activeProfileId
  selectedShotPresetId.value = config.shotPresets[0]?.id ?? ''
  selectedCameraPresetId.value = config.shotCameraPresets[0]?.id ?? ''
  initialSignature.value = JSON.stringify(draft.value)
})

function initializeDraft(config: GlobalConfig, webDavSettings: WebDavSettings) {
  draft.value = cloneGlobalConfig(config)
  webDavDraft.value = { ...webDavSettings }
  selectedProfileId.value = config.prompt.activeProfileId
  selectedShotPresetId.value = config.shotPresets[0]?.id ?? ''
  selectedCameraPresetId.value = config.shotCameraPresets[0]?.id ?? ''
  activeTab.value = 'prompt'
  initialSignature.value = JSON.stringify(draft.value)
  initialWebDavSignature.value = JSON.stringify(webDavDraft.value)
}

function addManagedScheme(kind: SchemeKind, name: string) {
  const id = createId(kind === 'prompt' ? 'prompt-profile' : 'ensemble-template')
  if (kind === 'prompt') {
    draft.value.prompt.profiles.push({ id, name, basePrefix: '', baseSuffix: '', sceneRolePrefix: '', sceneRoleSuffix: '', shotPrefix: '' })
    selectedProfileId.value = id
  } else {
    draft.value.prompt.ensembleAppearanceTemplates.push({ id, name, content: '' })
    draft.value.prompt.activeEnsembleAppearanceTemplateId = id
  }
}

function renameManagedScheme(schemes: { id: string; name: string }[], id: string, name: string) {
  schemes.find(scheme => scheme.id === id)!.name = name
}

function moveManagedScheme<Item extends { id: string }>(schemes: Item[], id: string, direction: -1 | 1) {
  const index = schemes.findIndex(scheme => scheme.id === id)
  const next = index + direction
  if (next >= 0 && next < schemes.length) [schemes[index], schemes[next]] = [schemes[next], schemes[index]]
}

function removeManagedScheme(kind: SchemeKind, id: string) {
  const prompt = draft.value.prompt
  if (kind === 'prompt') {
    prompt.profiles = prompt.profiles.filter((profile) => profile.id !== id)
    if (prompt.activeProfileId === id) prompt.activeProfileId = prompt.profiles[0].id
    if (selectedProfileId.value === id) selectedProfileId.value = prompt.activeProfileId
  } else {
    prompt.ensembleAppearanceTemplates = prompt.ensembleAppearanceTemplates.filter((template) => template.id !== id)
    if (prompt.activeEnsembleAppearanceTemplateId === id) prompt.activeEnsembleAppearanceTemplateId = prompt.ensembleAppearanceTemplates[0].id
  }
}

function addShotPreset(title: string) {
  const id = createId('shot-preset')
  draft.value.shotPresets.push({ id, title, content: '', timingBlocks: 'initialized' })
  selectedShotPresetId.value = id
}

function updateShotPresetContent(text: string, _blocks: ShotInlineBlock[], durations: ShotTimeBlock[], timings?: ShotTimingSegment[]) {
  const preset = selectedShotPreset.value!
  preset.content = text
  preset.precisionTiming = durations.length ? durations : undefined
  const segments = reconcileTimingSegments(text, [], timings ?? preset.timingSegments, [])
  preset.timingSegments = segments.length ? segments : undefined
}

function renameShotPreset(id: string, title: string) {
  draft.value.shotPresets.find(preset => preset.id === id)!.title = title
}

function removeShotPreset(id: string) {
  draft.value.shotPresets = draft.value.shotPresets.filter(preset => preset.id !== id)
  if (selectedShotPresetId.value === id) selectedShotPresetId.value = draft.value.shotPresets[0]?.id ?? ''
}

function addCameraPreset(name: string) {
  const id = createId('shot-camera-preset')
  draft.value.shotCameraPresets.push({ id, name, camera: {} })
  selectedCameraPresetId.value = id
}

function removeCameraPreset(id: string) {
  draft.value.shotCameraPresets = draft.value.shotCameraPresets.filter(preset => preset.id !== id)
  if (selectedCameraPresetId.value === id) selectedCameraPresetId.value = draft.value.shotCameraPresets[0]?.id ?? ''
}

function addDialogueReplacementRule() {
  draft.value.dialogueExtraction.replacementRules.push(createDialogueReplacementRule())
}

function removeDialogueReplacementRule(id: string) {
  draft.value.dialogueExtraction.replacementRules = draft.value.dialogueExtraction.replacementRules.filter((rule) => rule.id !== id)
}

function addReviewNotePrefixOption() {
  draft.value.dataCollection.reviewNotePrefixOptions.push(createReviewNotePrefixOption())
}

function addContactPersonOption() {
  draft.value.dataCollection.contactPersonOptions.push(createContactPersonOption())
}

function removeContactPersonOption(id: string) {
  draft.value.dataCollection.contactPersonOptions = draft.value.dataCollection.contactPersonOptions.filter((option) => option.id !== id)
}

function removeReviewNotePrefixOption(id: string) {
  draft.value.dataCollection.reviewNotePrefixOptions = draft.value.dataCollection.reviewNotePrefixOptions.filter((option) => option.id !== id)
}

function save() {
  const normalized = validateDraft()
  const webDavSettings = isWebDavDirty.value ? validatedWebDavSettings() : null

  if (!normalized || (isWebDavDirty.value && !webDavSettings)) {
    return
  }

  initialSignature.value = JSON.stringify(normalized)
  emit('save', normalized)

  if (webDavSettings) {
    webDavDraft.value = webDavSettings
    initialWebDavSignature.value = JSON.stringify(webDavSettings)
    emit('webdav-save', webDavSettings)
  }

  emit('update:modelValue', false)
}

function saveWebDavSettingsDraft(event: SubmitEvent) {
  const form = new FormData(event.target as HTMLFormElement)
  webDavDraft.value.username = String(form.get('username') ?? '')
  webDavDraft.value.password = String(form.get('password') ?? '')
  const settings = validatedWebDavSettings()

  if (!settings) {
    return
  }

  webDavDraft.value = settings
  initialWebDavSignature.value = JSON.stringify(settings)
  emit('webdav-save', settings)
}

function testWebDavConnection() {
  const settings = validatedWebDavSettings()

  if (!settings) {
    return
  }

  webDavDraft.value = settings
  initialWebDavSignature.value = JSON.stringify(settings)

  emit('webdav-test', settings)
}

function validatedWebDavSettings() {
  try {
    return normalizeWebDavSettings(webDavDraft.value)
  } catch (error) {
    notify.warning(error instanceof Error ? error.message : 'WebDAV 连接设置无效')
    return null
  }
}

function validateDraft() {
  const contacts = draft.value.dataCollection.contactPersonOptions
  contacts.forEach((option) => { option.label = option.label.trim() })
  if (contacts.some((option) => !option.label)) {
    notify.warning('对接人名称不能为空')
    activeTab.value = 'data'
    return null
  }
  if (new Set(contacts.map((option) => option.label)).size !== contacts.length) {
    notify.warning('对接人名称不能重复')
    activeTab.value = 'data'
    return null
  }

  const rules = draft.value.dialogueExtraction.replacementRules
  rules.forEach((rule) => {
    rule.forbidden = rule.forbidden.trim()
  })

  if (rules.some((rule) => !rule.forbidden)) {
    notify.warning('违禁词不能为空')
    activeTab.value = 'dialogue'
    return null
  }

  if (new Set(rules.map((rule) => rule.forbidden)).size !== rules.length) {
    notify.warning('违禁词不能重复')
    activeTab.value = 'dialogue'
    return null
  }

  const options = draft.value.dataCollection.reviewNotePrefixOptions
  options.forEach((option) => {
    option.category = option.category.trim()
    option.label = option.label.trim()
  })

  if (options.some((option) => !option.category || !option.label)) {
    notify.warning('评分备注前缀的分类与选项不能为空')
    activeTab.value = 'data'
    return null
  }

  if (new Set(options.map((option) => `${option.category}→${option.label}`)).size !== options.length) {
    notify.warning('评分备注前缀的分类与选项组合不能重复')
    activeTab.value = 'data'
    return null
  }

  const incompletePreset = draft.value.shotPresets.find(preset => !preset.title.trim() || !preset.content.trim())
  if (incompletePreset) {
    notify.warning('请填写预设片段的标题和内容')
    activeTab.value = 'presets'
    selectedShotPresetId.value = incompletePreset.id
    return null
  }

  const normalized = normalizeGlobalConfig(draft.value)

  if (!normalized) {
    notify.warning('全局配置中存在无效内容')
    return null
  }

  return normalized
}

async function resetFromServer() {
  try {
    await ElMessageBox.confirm('将重新读取服务器初始配置并替换当前草稿；点击“保存”后生效。', '重置全局配置', {
      type: 'warning',
      confirmButtonText: '重置',
      showCancelButton: false,
    })
  } catch {
    return
  }

  isResetting.value = true

  try {
    const config = await loadRuntimeDefaultConfig({ fresh: true })
    draft.value = cloneGlobalConfig(config)
    selectedProfileId.value = config.prompt.activeProfileId
    selectedShotPresetId.value = config.shotPresets[0]?.id ?? ''
    selectedCameraPresetId.value = config.shotCameraPresets[0]?.id ?? ''
    activeTab.value = 'prompt'
    notify.success('已载入服务器初始配置，保存后生效')
  } catch {
    notify.error('服务器初始配置读取失败，当前草稿未改变')
  } finally {
    isResetting.value = false
  }
}

function handleBeforeClose(done: () => void) {
  if (props.webDavAction) return
  void canDiscardChanges().then((canClose) => {
    if (canClose) {
      done()
    }
  })
}

async function canDiscardChanges() {
  if (!isDirty.value) {
    return true
  }

  try {
    await ElMessageBox.confirm('设置中存在尚未保存的修改，确认放弃？', '放弃修改', {
      type: 'warning',
      confirmButtonText: '放弃修改',
      cancelButtonText: '继续编辑',
    })
    return true
  } catch {
    return false
  }
}

</script>

<style scoped>
.preset-editor-shell {
  position: relative;
  width: 100%;
  height: 180px;
  border: 1px solid var(--el-border-color);
  border-radius: var(--el-border-radius-base);
  background: var(--el-fill-color-extra-light);
}

.preset-editor-shell:focus-within {
  border-color: var(--el-color-primary);
}

.camera-preset-fields {
  display: grid;
  grid-template-columns: repeat(4, minmax(0, 1fr));
  column-gap: 12px;
}
</style>
