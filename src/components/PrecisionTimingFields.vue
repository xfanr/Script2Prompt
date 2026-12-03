<template>
  <div class="precision-timing-panel">
    <div v-if="$slots.default" class="precision-timing-entry" @keydown.ctrl.enter.prevent="confirm" @keydown.meta.enter.prevent="confirm">
      <label class="precision-timing-title" :for="contentId">{{ title }}</label>
      <slot />
    </div>
    <div v-else-if="actionEditable" class="precision-timing-entry">
      <label class="precision-timing-title" :for="inputId">{{ title }}</label>
      <el-input-number :id="inputId" v-model="seconds" class="precision-timing-input" :step="0.1" :precision="1" :min="0"
        controls-position="right" align="left" :aria-label="row.spoken.length ? '额外时长（秒）' : '动作时长（秒）'">
        <template #suffix>秒</template>
      </el-input-number>
      <div class="precision-timing-presets" role="group" aria-label="快捷时长">
        <el-button v-for="preset in [0.5, 1, 2, 3]" :key="preset" size="small" text bg round
          :type="seconds === preset ? 'primary' : 'default'" :aria-pressed="seconds === preset" @click="seconds = preset">{{ preset }}</el-button>
      </div>
    </div>
    <div v-else class="precision-timing-title">{{ title }}</div>
    <div v-for="(line, index) in row.spoken" :key="line.from" class="precision-timing-rates">
      <span :id="`${inputId}-${index}`">台词语速{{ row.spoken.length > 1 ? ` · ${index + 1}` : '' }}</span>
      <el-segmented v-model="rates[index]" :options="speechRateOptions" :aria-labelledby="`${inputId}-${index}`"
        class="shot-popover-segmented" size="small" block />
    </div>
    <div v-if="row.spoken.length" class="precision-timing-total" aria-live="polite">
      <span v-if="actionEditable">额外 <b>{{ extraTenths === null ? '—' : (extraTenths / 10).toFixed(1) }}</b></span>
      <span>{{ actionEditable ? '+ ' : '' }}发音 <b>{{ (speechTenths.articulation / 10).toFixed(1) }}</b></span>
      <span>+ 停顿 <b>{{ (speechTenths.pause / 10).toFixed(1) }}</b></span>
      <strong>= <b>{{ extraTenths === null ? '—' : ((extraTenths + speechTenths.total) / 10).toFixed(1) }}</b>秒</strong>
    </div>
    <div class="precision-timing-actions">
      <el-button v-if="removable" class="precision-timing-remove" size="small" type="danger" text round
        @click="emit('remove')">删除</el-button>
      <el-button size="small" text round @click="emit('cancel')">取消</el-button>
      <el-button size="small" type="primary" round :disabled="confirmDisabled || extraTenths === null" @click="confirm">确认</el-button>
    </div>
  </div>
</template>

<script setup lang="ts">
import { computed, ref, useId } from 'vue'
import type { PrecisionTimingRow } from '../precisionTiming'
import { analyzeDialogueTiming } from '../timing'
import type { DialogueSpeechRate } from '../types'

const props = withDefaults(defineProps<{
  row: Pick<PrecisionTimingRow, 'extraTenths' | 'spoken'>
  title?: string
  contentId?: string
  actionEditable?: boolean
  confirmDisabled?: boolean
  removable: boolean
  speechRateOptions: { label: string; value: string }[]
}>(), { title: '输出时长', actionEditable: true })
const emit = defineEmits<{ confirm: [tenths: number, rates: DialogueSpeechRate[]]; cancel: []; remove: [] }>()
const inputId = useId()
const seconds = ref<number | undefined>(props.row.extraTenths / 10)
const rates = ref(props.row.spoken.map(line => line.speechRate))
const speechTenths = computed(() => {
  const seconds = props.row.spoken.reduce((sum, line, index) => {
    const timing = analyzeDialogueTiming(line.text, rates.value[index])
    return { total: sum.total + timing.totalSeconds, pause: sum.pause + timing.pauseSeconds }
  }, { total: 0, pause: 0 })
  const total = Math.round(seconds.total * 10)
  const pause = Math.round(seconds.pause * 10)
  return { total, pause, articulation: total - pause }
})
const extraTenths = computed(() => {
  const value = Math.round((seconds.value ?? NaN) * 10)
  return Number.isSafeInteger(value) && value >= 0 ? value : null
})

function confirm() {
  if (!props.confirmDisabled && extraTenths.value !== null) emit('confirm', extraTenths.value, rates.value)
}
</script>

<style scoped>
.precision-timing-panel,
.precision-timing-entry,
.precision-timing-rates {
  display: grid;
  min-width: 0;
  gap: 6px;
}

.precision-timing-panel { gap: 12px; }
.precision-timing-title { color: var(--el-text-color-primary); font-weight: 600; }
.precision-timing-input { width: 100%; }

.precision-timing-presets {
  display: grid;
  grid-template-columns: repeat(4, minmax(0, 1fr));
  gap: 6px;
}

.precision-timing-presets .el-button,
.precision-timing-actions .el-button { margin: 0; }

.precision-timing-rates {
  color: var(--el-text-color-secondary);
  font-size: var(--el-font-size-small);
}

.precision-timing-total {
  display: flex;
  align-items: baseline;
  flex-wrap: wrap;
  gap: 2px 6px;
  padding: 8px 10px;
  border-radius: var(--el-border-radius-base);
  background: var(--el-fill-color-light);
  color: var(--el-text-color-regular);
  font-size: var(--el-font-size-small);
}

.precision-timing-total > * { white-space: nowrap; }
.precision-timing-total strong { margin-inline-start: auto; color: var(--el-color-primary); }
.precision-timing-total b,
.precision-timing-presets .el-button,
.precision-timing-input :deep(input) { font-family: var(--font-mono); }
.precision-timing-total span b { font-weight: 400; }
.precision-timing-actions { display: flex; justify-content: flex-end; gap: 8px; }
.precision-timing-actions .precision-timing-remove { margin-right: auto; }
</style>
