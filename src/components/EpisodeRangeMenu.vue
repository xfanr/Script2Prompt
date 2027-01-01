<template>
  <el-dropdown-menu class="dialogue-episode-menu">
    <el-dropdown-item v-for="(name,i) in ranges" :key="name" :command="name"
      :style="{gridColumn:1,gridRow:i+1}" :aria-current="scope===name">{{name}}</el-dropdown-item>
    <template v-for="(group,column) in groups" :key="group[0].id">
      <el-dropdown-item v-for="(ep,i) in group" :key="ep.id" :command="ep.id" :aria-current="scope===ep.id"
        :style="{gridColumn:column+2,gridRow:i+1}">{{ep.title}}</el-dropdown-item>
    </template>
  </el-dropdown-menu>
</template>
<script setup lang="ts">
import {computed} from 'vue'
import {consecutiveEpisodeGroups} from '../episodeSplits'
import type {Episode} from '../types'
const props=defineProps<{episodes:Episode[];scope:string}>()
const ranges=['全部','邻集','本集']
const groups=computed(()=>consecutiveEpisodeGroups(props.episodes).reverse())
</script>
