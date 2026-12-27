<template>
  <el-popover trigger="click" placement="bottom-end" :width="280" @show="loadTeams">
    <template #reference>
      <span class="account-trigger">
        <el-tooltip :disabled="!account" :content="String(account?.credits)" placement="bottom">
          <el-button class="header-points-button" link :icon="JimengIcon" :loading="loading" aria-label="即梦账号">
            {{ account ? formatPoints(Number(account.credits)) : '登录即梦' }}
          </el-button>
        </el-tooltip>
      </span>
    </template>
    <div class="canvas-account">
      <strong>即梦画布</strong>
      <el-text :type="account ? 'success' : 'info'">{{ account ? '已连接' : '未连接' }}</el-text>
      <template v-if="account">
        <span>账号</span><span>{{ account.name }}</span>
        <span>空间</span>
        <el-select size="small" :placeholder="account.space" :model-value="account.space === '个人空间' ? '' : account.spaceId" :disabled="busy || loading" @change="id => act('space', id)">
          <el-option label="个人空间" value="" />
          <el-option v-for="team in teams" :key="team.teamId" :label="team.name || team.teamName" :value="team.teamId" />
        </el-select>
        <span>会员</span><span>{{ account.vip || '普通用户' }}</span>
        <span>可用积分</span><span>{{ account.credits }} 积分</span>
      </template>
      <span>CLI {{ version }}</span>
      <el-button link type="primary" :disabled="busy || loading" @click="act(version ? 'update' : 'install')">{{ version ? '检查并更新' : '安装指南' }}</el-button>
    </div>
    <el-divider />
    <div class="canvas-row">
      <el-button link :disabled="busy || loading" @click="act(account ? 'logout' : 'login')">{{ account ? '退出登录' : '登录即梦' }}</el-button>
      <el-button link type="primary" :disabled="loading || busy" @click="act('refresh')">刷新</el-button>
    </div>
  </el-popover>
</template>
<script setup lang="ts">
import { ref } from 'vue'
import { JimengIcon } from '../icons'
import { formatPoints } from '../pointLedger'
import { invoke, report, useCanvas } from '../canvas'
const { account, version, busy, refreshAccount } = useCanvas()
const teams=ref<{teamId:string;name:string;teamName:string}[]>([])
const loading=ref(false)
async function loadTeams() {
  if (account.value) teams.value=await invoke<typeof teams.value>('teams').catch(()=>[])
}
async function act(op:string,id?:string) {
  loading.value=true
  try {
    if(op!=='refresh') await invoke(op,{id})
    if(op!=='install') await refreshAccount()
    await loadTeams()
  } catch(e){ report(e) }
  finally { loading.value=false }
}
</script>
<style scoped>
.account-trigger { display: inline-flex; }
.canvas-account { display:grid; grid-template-columns:auto minmax(0,1fr); gap:12px; align-items:center; }
.canvas-account > :nth-child(even) { justify-self:end; }
.el-divider { margin:14px 0; }
</style>
