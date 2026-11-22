<template>
  <div class="character-outfit-picker">
    <el-segmented v-model="activeOutfitId" :options="outfits" :props="{ value: 'id', label: 'note' }" aria-label="服装列表">
      <template #default="{ item }">
        <span :title="item.note">{{ item.note }}</span>
      </template>
    </el-segmented>
  </div>
</template>

<script setup lang="ts">
defineProps<{ outfits: { id: string; note: string }[] }>()
const activeOutfitId = defineModel<string>({ required: true })
</script>
