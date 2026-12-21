<template>
  <el-dropdown :persistent="false" trigger="click" @command="limit = $event" @dblclick.stop>
    <slot />
    <template #dropdown>
      <el-dropdown-menu>
        <el-dropdown-item v-for="seconds in SHOT_DURATION_LIMITS" :key="seconds"
          :command="seconds" :aria-current="limit === seconds">{{ seconds }} 秒</el-dropdown-item>
      </el-dropdown-menu>
    </template>
  </el-dropdown>
</template>

<script setup lang="ts">
import { SHOT_DURATION_LIMITS, type ShotDurationLimit } from '../types'

const limit = defineModel<ShotDurationLimit>({ required: true })
</script>
