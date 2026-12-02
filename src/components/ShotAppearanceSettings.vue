<template>
  <section class="shot-appearance-settings" aria-label="分镜详情着色">
    <p class="config-field-help">选择浅色，自动生成深色。清空取色器可恢复该项默认颜色。</p>
    <table>
      <thead>
        <tr><th scope="col">着色项目</th><th scope="col">浅色</th><th scope="col">深色预览</th></tr>
      </thead>
      <tbody>
        <tr v-for="rule in shotColorRules" :key="rule.key">
          <th scope="row">{{ rule.label }}</th>
          <td>
            <div class="shot-appearance-picker">
              <el-color-picker :model-value="colors.light[rule.key]" :predefine="predefinedColors" color-format="hex" size="small"
                popper-class="shot-appearance-color-picker" :aria-label="`${rule.label}浅色`" @change="updateColor(rule, $event)" />
              <span class="shot-color-sample" :style="sampleStyle(rule, 'light')"><UiEmoji v-if="'emoji' in rule" :emoji="rule.emoji" />{{ rule.sample }}</span>
            </div>
          </td>
          <td>
            <span class="shot-color-sample" :style="sampleStyle(rule, 'dark')" :title="colors.dark[rule.key]"><UiEmoji v-if="'emoji' in rule" :emoji="rule.emoji" />{{ rule.sample }}</span>
          </td>
        </tr>
      </tbody>
    </table>
  </section>
</template>

<script setup lang="ts">
import { computed } from 'vue'
import { resolveShotColors, shotColorRules, type ShotColors } from '../shotAppearance'
import UiEmoji from './UiEmoji.vue'

type ColorRule = typeof shotColorRules[number]
const overrides = defineModel<ShotColors>({ required: true })
const colors = computed(() => resolveShotColors(overrides.value))
const themeStyles = getComputedStyle(document.documentElement)
const shadeSuffixes = ['', '-light-3', '-light-5', '-light-7', '-light-8', '-light-9', '-dark-2']
const predefinedColors = ['primary', 'success', 'warning', 'danger', 'info'].flatMap(name =>
  shadeSuffixes.map(shade => themeStyles.getPropertyValue(`--el-color-${name}${shade}`).trim()),
)

function updateColor(rule: ColorRule, color: string | null) {
  const next = { ...overrides.value }
  if (color && color.toLowerCase() !== rule.light) next[rule.key] = color.toLowerCase()
  else delete next[rule.key]
  overrides.value = next
}

function sampleStyle(rule: ColorRule, theme: 'light' | 'dark') {
  const palette = colors.value[theme]
  const note = rule.key === 'note-text' || rule.key === 'note-brackets'
  return {
    color: rule.kind === 'text' ? palette[rule.key] : palette[note ? 'note-text' : 'editor-text'],
    backgroundColor: rule.kind === 'fill' ? palette[rule.key] : palette['editor-background'],
  }
}
</script>

<style scoped>
.shot-appearance-settings {
  max-width: 620px;
  margin: 0 auto;
}

.shot-appearance-settings .config-field-help {
  margin: 0 0 12px;
}

.shot-appearance-settings table {
  width: 100%;
  border-collapse: collapse;
}

.shot-appearance-settings th,
.shot-appearance-settings td {
  padding: 6px 8px;
  text-align: start;
  border-bottom: 1px solid var(--el-border-color-lighter);
}

.shot-appearance-settings thead th {
  color: var(--el-text-color-secondary);
  font-size: var(--el-font-size-small);
  font-weight: 500;
}

.shot-appearance-settings tbody th {
  font-weight: 500;
}

.shot-appearance-picker {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 8px;
}

.shot-color-sample {
  display: inline-block;
  padding: 2px 6px;
  font-size: var(--el-font-size-small);
  line-height: 1.5;
}

.shot-color-sample .ui-emoji {
  margin-inline-end: 0.25em;
}

:global(.shot-appearance-color-picker .el-color-predefine__colors) {
  display: grid;
  grid-template-columns: repeat(7, minmax(0, 1fr));
}

:global(.shot-appearance-color-picker .el-color-predefine__color-selector) {
  width: 100%;
}

:global(.shot-appearance-color-picker .el-color-predefine__color-selector > div) {
  box-shadow: inset 0 0 0 1px var(--el-border-color-lighter);
}
</style>
