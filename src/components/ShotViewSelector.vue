<template>
  <el-segmented
    :model-value="state.singleExpandedShotId ?? undefined"
    :options="options"
    size="small"
    class="segmented-circle segmented-primary shot-view-segmented"
    aria-label="分镜展开模式"
    @change="$emit('change', $event)"
  >
    <template #default="{ item }">
      <el-badge class="shot-view-status completion-indicator" is-dot type="danger" :hidden="!(item as ShotViewOption).incomplete">
        <span class="shot-view-index"
          :title="`${(item as ShotViewOption).label}${(item as ShotViewOption).incomplete ? ' · 未完成' : ''}`"
          :aria-label="(item as ShotViewOption).label" :aria-description="(item as ShotViewOption).incomplete ? '未完成' : undefined">
          {{ (item as ShotViewOption).number }}
        </span>
        <template #content>
          <span class="shot-view-badge-action" role="button" tabindex="0"
            :aria-label="`标记${(item as ShotViewOption).label}为已完成`" title="标记为已完成"
            @click.stop.prevent="$emit('complete', (item as ShotViewOption).value)"
            @keydown.enter.stop.prevent="$emit('complete', (item as ShotViewOption).value)"
            @keydown.space.stop.prevent="$emit('complete', (item as ShotViewOption).value)" />
        </template>
      </el-badge>
    </template>
  </el-segmented>
</template>

<script setup lang="ts">
import type { AppState } from '../types'

type ShotViewOption = { label: string; value: string; number: string | number; disabled: boolean; incomplete: boolean }

// Read the selection here so ordinary numeric navigation updates only the selector.
defineProps<{ state: Pick<AppState, 'singleExpandedShotId'>; options: ShotViewOption[] }>()
defineEmits<{ change: [value: string | number | boolean | undefined]; complete: [shotId: string] }>()
</script>
