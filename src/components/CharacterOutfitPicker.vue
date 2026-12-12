<template>
  <div class="character-outfit-picker">
    <AddOutfitButton icon-only :names="outfits.map(outfit => outfit.note)" @add="emit('add', $event)" />
    <el-segmented class="shot-popover-segmented compact-segmented" size="small" v-model="activeOutfitId" :options="outfits" :props="{ value: 'id', label: 'note' }" aria-label="服装列表">
      <template #default="{ item }">
        <span :title="item.note">{{ item.note }}</span>
      </template>
    </el-segmented>
  </div>
</template>

<script setup lang="ts">
import AddOutfitButton from './AddOutfitButton.vue'

const emit = defineEmits<{ add: [name: string] }>()
defineProps<{ outfits: { id: string; note: string }[] }>()
const activeOutfitId = defineModel<string>({ required: true })
</script>
