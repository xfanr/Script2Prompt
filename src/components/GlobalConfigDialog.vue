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
              <SchemeSelect v-model="imagePresetId" label="图片预设" item-label="预设" :items="draft.imagePresets" allow-empty
                @add="addImagePreset" @rename="(id,name)=>renameManagedScheme(draft.imagePresets,id,name)"
                @remove="removeImagePreset" @move="(id,direction)=>moveManagedScheme(draft.imagePresets,id,direction)" />
            </el-form-item>
            <el-form-item v-if="imagePreset" label="图片提示词">
              <el-input v-model="imagePreset.content" type="textarea" :rows="4" resize="vertical" placeholder="填写图片生成提示词" />
            </el-form-item>
            <el-divider />
            <el-form-item>
              <SchemeSelect v-model="selectedShotPresetId" label="预设片段" item-label="预设" :items="shotPresetOptions" allow-empty
                @add="addShotPreset" @rename="renameShotPreset" @remove="removeShotPreset"
                @move="(id, direction) => moveManagedScheme(draft.shotPresets, id, direction)" />
            </el-form-item>
            <template v-if="selectedShotPreset && shotPresetEditor">
              <el-form-item label="预设片段">
                <div class="preset-editor-shell">
                  <ShotTextEditor :key="selectedShotPreset.id" :history-key="selectedShotPreset" :model-value="shotPresetEditor.document"
                    :characters="[]" :timing-character-names="[]" :voices="[]"
                    :timing="shotPresetEditor.timing" :shot-presets="[]" :camera-presets="draft.shotCameraPresets"
                    preset-editor @update:model-value="updateShotPresetContent" />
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
          <el-form class="global-config-form scrollable-rules-form" label-position="top">
            <el-form-item>
              <div class="dialogue-rule-config">
                <div class="dialogue-rule-heading">
                  <span class="el-form-item__label">对接人选项</span>
                  <el-button :icon="Plus" link type="primary" @click="addContactPersonOption">添加人员</el-button>
                </div>
                <div v-if="!draft.dataCollection.contactPersonOptions.length" class="empty-note">暂无对接人选项</div>
                <VueDraggable v-else v-model="draft.dataCollection.contactPersonOptions" class="dialogue-rule-list" :animation="150" :bubble-scroll="false" handle=".character-drag-handle" ghost-class="character-drag-ghost">
                  <div v-for="option in draft.dataCollection.contactPersonOptions" :key="option.id" class="contact-person-option-row">
                    <el-button class="config-side-action character-drag-handle" :icon="Sort" text type="primary" :aria-label="`拖拽排序人员${option.label}`" title="拖拽排序" />
                    <el-input v-model="option.label" placeholder="输入对接人名称" aria-label="对接人名称" clearable />
                    <el-button class="config-side-action config-edit-button" :icon="Delete" text type="danger" title="删除" :aria-label="`删除对接人选项${option.label}`" @click="removeContactPersonOption(option.id)" />
                  </div>
                </VueDraggable>
              </div>
            </el-form-item>
            <el-form-item>
              <div class="dialogue-rule-config">
                <div class="dialogue-rule-heading">
                  <span class="el-form-item__label">评分备注前缀</span>
                  <el-button :icon="Plus" link type="primary" @click="addReviewNotePrefixOption">添加选项</el-button>
                </div>
                <div v-if="!draft.dataCollection.reviewNotePrefixOptions.length" class="empty-note">暂无评分备注前缀</div>
                <VueDraggable v-else v-model="draft.dataCollection.reviewNotePrefixOptions" class="dialogue-rule-list" :animation="150" :bubble-scroll="false" handle=".character-drag-handle" ghost-class="character-drag-ghost">
                  <div v-for="option in draft.dataCollection.reviewNotePrefixOptions" :key="option.id" class="review-note-prefix-option-row">
                    <el-button class="config-side-action character-drag-handle" :icon="Sort" text type="primary" :aria-label="`拖拽排序评分备注${option.category}→${option.label}`" title="拖拽排序" />
                    <el-input v-model="option.category" placeholder="输入一级分类" clearable />
                    <el-input v-model="option.label" placeholder="输入二级选项" clearable />
                    <el-button class="config-side-action config-edit-button" :icon="Delete" text type="danger" title="删除" :aria-label="`删除评分备注前缀${option.category}→${option.label}`" @click="removeReviewNotePrefixOption(option.id)" />
                  </div>
                </VueDraggable>
              </div>
            </el-form-item>
          </el-form>
        </div>
      </el-tab-pane>

      <el-tab-pane label="提取台词" name="dialogue">
        <div class="global-config-scroll-pane">
          <el-form class="global-config-form scrollable-rules-form" label-position="top">
            <el-form-item>
              <ReplacementRules v-model="draft.dialogueExtraction.replacementRules" title="台词替换规则" placeholder="多个原词用顿号分隔" />
            </el-form-item>
          </el-form>
        </div>
      </el-tab-pane>

      <el-tab-pane label="外观" name="appearance" lazy>
        <div class="global-config-scroll-pane">
          <ShotAppearanceSettings v-if="modelValue && activeTab === 'appearance'" v-model="draft.appearance.shotColors"
            v-model:keywords="draft.appearance.shotKeywords" />
        </div>
      </el-tab-pane>

    </el-tabs>

    <template #footer>
      <el-button :loading="isResetting" @click="resetFromServer">恢复初始配置</el-button>
      <el-button round type="primary" @click="save">保存</el-button>
    </template>
  </el-dialog>
</template>

<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import { VueDraggable } from 'vue-draggable-plus'
import { closeDraft } from '../closeDraft'
import { Delete, Plus, Sort } from '../icons'
import ReplacementRules from './ReplacementRules.vue'
import { expandDialogueRules, replacementRuleError } from '../dialogue'
import SchemeSelect from './SchemeSelect.vue'
import ShotAppearanceSettings from './ShotAppearanceSettings.vue'
import ShotTextEditor from './ShotTextEditor.vue'
import { activeEnsembleAppearanceTemplate, cloneGlobalConfig, loadRuntimeDefaultConfig, normalizeGlobalConfig } from '../config'
import { createContactPersonOption, createId, createReviewNotePrefixOption } from '../defaults'
import { outputShotTiming } from '../precisionTiming'
import { shotText, type ShotDocument } from '../shotDocument'
import { SHOT_CAMERA_GROUPS, type GlobalConfig } from '../types'
import { notify, notifyUndo } from '../notification'

type GlobalConfigTab = 'prompt' | 'presets' | 'data' | 'dialogue' | 'appearance'
type SchemeKind = 'prompt' | 'ensemble'

const props = defineProps<{
  modelValue: boolean
  config: GlobalConfig
}>()

const emit = defineEmits<{
  'update:modelValue': [value: boolean]
  save: [config: GlobalConfig]
}>()

const activeTab = ref<GlobalConfigTab>('prompt')
const configTabs: { value: GlobalConfigTab; label: string }[] = [
  { value: 'prompt', label: '提示词' },
  { value: 'presets', label: '预设' },
  { value: 'data', label: '数据收集' },
  { value: 'dialogue', label: '提取台词' },
  { value: 'appearance', label: '外观' },
]
const draft = ref<GlobalConfig>(cloneGlobalConfig(props.config))
const selectedProfileId = ref(props.config.prompt.activeProfileId)
const imagePresetId=ref(props.config.imagePresets[0]?.id ?? '')
const imagePreset=computed(()=>draft.value.imagePresets.find(p=>p.id===imagePresetId.value))
const selectedShotPresetId = ref(props.config.shotPresets[0]?.id ?? '')
const selectedCameraPresetId = ref(props.config.shotCameraPresets[0]?.id ?? '')
const initialSignature = ref('')
const isResetting = ref(false)

const selectedProfile = computed(() => draft.value.prompt.profiles.find((profile) => profile.id === selectedProfileId.value) ?? null)
const selectedTemplate = computed(() => activeEnsembleAppearanceTemplate(draft.value))
const shotPresetOptions = computed(() => draft.value.shotPresets.map(({ id, title }) => ({ id, name: title })))
const selectedShotPreset = computed(() => draft.value.shotPresets.find(preset => preset.id === selectedShotPresetId.value))
const shotPresetEditor = computed(() => {
  const preset = selectedShotPreset.value
  if (!preset) return
  return { timing: outputShotTiming({ content: preset.content, durationLimitSeconds: 15 }), document: preset.content }
})
const selectedCameraPreset = computed(() => draft.value.shotCameraPresets.find(preset => preset.id === selectedCameraPresetId.value))
const isDirty = computed(() => JSON.stringify(draft.value) !== initialSignature.value)
let closeResetUndo: (() => void) | undefined
watch(() => props.modelValue, (visible) => {
  if (visible) {
    initializeDraft(props.config)
    activeTab.value = 'prompt'
  } else closeResetUndo?.()
})
watch(() => props.config, config => initializeDraft(config))

function initializeDraft(config: GlobalConfig, saved = true) {
  draft.value = cloneGlobalConfig(config)
  selectedProfileId.value = config.prompt.activeProfileId
  imagePresetId.value=config.imagePresets[0]?.id ?? ''
  selectedShotPresetId.value = config.shotPresets[0]?.id ?? ''
  selectedCameraPresetId.value = config.shotCameraPresets[0]?.id ?? ''
  if (saved) initialSignature.value = JSON.stringify(draft.value)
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

function addImagePreset(name:string){
  imagePresetId.value=createId('image-preset')
  draft.value.imagePresets.push({id:imagePresetId.value,name,content:''})
}
function removeImagePreset(id:string){
  draft.value.imagePresets=draft.value.imagePresets.filter(p=>p.id!==id)
  if(imagePresetId.value===id)imagePresetId.value=draft.value.imagePresets[0]?.id??''
}

function addShotPreset(title: string) {
  const id = createId('shot-preset')
  draft.value.shotPresets.push({ id, title, content: [] })
  selectedShotPresetId.value = id
}

function updateShotPresetContent(document: ShotDocument) {
  const preset = selectedShotPreset.value!
  preset.content = document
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
  if (!normalized) return
  initialSignature.value = JSON.stringify(normalized)
  emit('save', normalized)

  emit('update:modelValue', false)
}

function validateDraft() {
  const contacts = draft.value.dataCollection.contactPersonOptions
  contacts.forEach((option) => { option.label = option.label.trim() })
  if (contacts.some((option) => !option.label)) {
    notify.warning('请填写对接人名称')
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

  const ruleError = replacementRuleError(expandDialogueRules(rules))
  if (ruleError) {
    notify.warning(ruleError)
    activeTab.value = 'dialogue'
    return null
  }

  const options = draft.value.dataCollection.reviewNotePrefixOptions
  options.forEach((option) => {
    option.category = option.category.trim()
    option.label = option.label.trim()
  })

  if (options.some((option) => !option.category || !option.label)) {
    notify.warning('请填写评分备注的分类和选项')
    activeTab.value = 'data'
    return null
  }

  if (new Set(options.map((option) => `${option.category}→${option.label}`)).size !== options.length) {
    notify.warning('同一分类下的评分选项不能重复')
    activeTab.value = 'data'
    return null
  }

  const incompleteImage=draft.value.imagePresets.find(p=>!p.content.trim())
  if(incompleteImage){
    notify.warning('请填写图片提示词')
    activeTab.value='presets'
    imagePresetId.value=incompleteImage.id
    return null
  }
  const incompletePreset = draft.value.shotPresets.find(preset => !preset.title.trim() || !shotText(preset).trim())
  if (incompletePreset) {
    notify.warning('请填写预设标题和内容')
    activeTab.value = 'presets'
    selectedShotPresetId.value = incompletePreset.id
    return null
  }

  const normalized = normalizeGlobalConfig(draft.value)

  if (!normalized) {
    notify.warning('全局设置有误，请检查填写内容')
    return null
  }

  return normalized
}

async function resetFromServer() {
  isResetting.value = true

  try {
    const config = await loadRuntimeDefaultConfig({ fresh: true })
    if (!props.modelValue) return
    closeResetUndo?.()
    const before = draft.value
    const profile = selectedProfileId.value
    const shot = selectedShotPresetId.value
    const image = imagePresetId.value
    const camera = selectedCameraPresetId.value
    const tab = activeTab.value
    initializeDraft(config, false)
    activeTab.value = 'prompt'
    closeResetUndo = notifyUndo('已恢复初始配置', () => {
      draft.value = before
      selectedProfileId.value = profile
      selectedShotPresetId.value = shot
      imagePresetId.value = image
      selectedCameraPresetId.value = camera
      activeTab.value = tab
    }, () => { closeResetUndo = undefined })
  } catch {
    notify.error('初始配置读取失败，已保留当前设置')
  } finally {
    isResetting.value = false
  }
}

function handleBeforeClose(done: () => void) {
  closeDraft(isDirty.value, done)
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
