<template>
  <el-popover v-model:visible="visible" role="dialog" trigger="click" placement="bottom-start" :width="popupWidth"
    :popper-style="{ padding: '8px', maxWidth: 'calc(100vw - 24px)' }" :append-to="dialogHost"
    @before-enter="popupWidth = trigger?.getBoundingClientRect().width ?? 260" @before-leave="editing = null">
    <template #reference>
      <button ref="trigger" type="button" class="scheme-select-trigger" role="combobox" :aria-label="label">
        <span class="scheme-select-label">{{ label }}</span>
        <span class="scheme-select-value" :title="selectedName">{{ selectedName }}</span>
        <el-icon><ArrowDown /></el-icon>
      </button>
    </template>
    <div ref="panel" class="scheme-select-panel" role="group" :aria-label="`${label}列表`">
      <div class="scheme-select-list">
        <div v-for="(item, index) in items" :key="item.id" class="episode-manager-row" :class="{ active: item.id === modelValue }">
          <div v-if="editing?.id === item.id" class="rename-inline" @keydown.stop>
            <el-input v-model="editing.name" size="small" :placeholder="`输入${itemLabel}名称`" :aria-label="`${itemLabel}名称`"
              @keydown.enter.prevent="confirmName" @keydown.esc.prevent="cancelEdit" />
            <el-button type="primary" size="small" aria-label="确认命名" :disabled="!editing.name.trim()" @click="confirmName">确认</el-button>
            <el-button size="small" aria-label="取消命名" @click="cancelEdit">取消</el-button>
          </div>
          <template v-else>
            <button type="button" class="scheme-select-option stage-title-switch-option" :aria-pressed="item.id === modelValue" @click="select(item.id)">
              <span :title="item.name">{{ item.name }}</span>
              <el-icon v-if="item.id === modelValue" class="stage-title-switch-check"><Check /></el-icon>
            </button>
            <el-dropdown trigger="click" placement="bottom-end" :append-to="panel" :persistent="false" @command="handleCommand($event, item)">
              <el-button class="sidebar-row-action-button" :icon="MoreFilled" text :aria-label="`${item.name}更多操作`" />
              <template #dropdown>
                <el-dropdown-menu>
                  <el-dropdown-item command="rename" :icon="WriteIcon">命名</el-dropdown-item>
                  <el-dropdown-item command="up" :icon="ArrowUp" :disabled="index === 0">上移</el-dropdown-item>
                  <el-dropdown-item command="down" :icon="ArrowDown" :disabled="index === items.length - 1">下移</el-dropdown-item>
                  <el-dropdown-item command="delete" :icon="Delete" :disabled="!allowEmpty && items.length === 1">删除</el-dropdown-item>
                </el-dropdown-menu>
              </template>
            </el-dropdown>
          </template>
        </div>
      </div>
      <div class="scheme-select-footer">
        <div v-if="editing && !editing.id" class="rename-inline" @keydown.stop>
          <el-input v-model="editing.name" size="small" :placeholder="`输入${itemLabel}名称`" :aria-label="`新${itemLabel}名称`"
            @keydown.enter.prevent="confirmName" @keydown.esc.prevent="cancelEdit" />
          <el-button type="primary" size="small" aria-label="确认添加" :disabled="!editing.name.trim()" @click="confirmName">确认</el-button>
          <el-button size="small" aria-label="取消添加" @click="cancelEdit">取消</el-button>
        </div>
        <el-button v-else :icon="Plus" text class="scheme-select-add" @click="beginEdit()">添加配置</el-button>
      </div>
    </div>
  </el-popover>
</template>

<script setup lang="ts">
import { computed, nextTick, ref } from 'vue'
import { ElMessageBox } from 'element-plus'
import { ArrowDown, ArrowUp, Check, Delete, MoreFilled, Plus, WriteIcon } from '../icons'
import { notify } from '../notification'

interface SchemeItem { id: string; name: string }

const props = defineProps<{ label: string; itemLabel: '方案' | '模板' | '预设'; modelValue: string; items: SchemeItem[]; allowEmpty?: boolean }>()
const emit = defineEmits<{
  'update:modelValue': [id: string]
  add: [name: string]
  rename: [id: string, name: string]
  remove: [id: string]
  move: [id: string, direction: -1 | 1]
}>()
const trigger = ref<HTMLElement>()
const panel = ref<HTMLElement>()
const visible = ref(false)
const popupWidth = ref(260)
const editing = ref<{ id?: string; name: string } | null>(null)
const selectedName = computed(() => props.items.find(item => item.id === props.modelValue)?.name ?? '暂无配置')
const dialogHost = computed(() => trigger.value?.closest<HTMLElement>('.el-dialog') ?? undefined)

function select(id: string) {
  emit('update:modelValue', id)
  visible.value = false
}

async function beginEdit(item?: SchemeItem) {
  editing.value = { id: item?.id, name: item?.name ?? '' }
  await nextTick()
  const input = panel.value?.querySelector('input')
  input?.focus()
  input?.select()
}

function cancelEdit() {
  editing.value = null
  trigger.value?.focus()
}

function confirmName() {
  const { id, name: draft } = editing.value!
  const name = draft.trim()
  if (!name) return
  if (props.items.some(item => item.id !== id && item.name === name)) {
    notify.warning(`${props.itemLabel}名称不能重复`)
    return
  }
  if (id) emit('rename', id, name)
  else emit('add', name)
  cancelEdit()
}

async function handleCommand(command: 'rename' | 'up' | 'down' | 'delete', item: SchemeItem) {
  if (command === 'rename') {
    await beginEdit(item)
  } else if (command === 'up' || command === 'down') {
    emit('move', item.id, command === 'up' ? -1 : 1)
  } else {
    visible.value = false
    try {
      await ElMessageBox.confirm(`确认删除“${item.name}”？`, `删除${props.itemLabel}`, {
        type: 'warning', confirmButtonText: '删除', showCancelButton: false,
      })
    } catch {
      return
    }
    emit('remove', item.id)
  }
}
</script>

<style scoped>
.scheme-select-trigger {
  display: flex;
  align-items: stretch;
  gap: 11px;
  width: 50%;
  min-width: 0;
  height: var(--el-component-size);
  padding: 0 11px 0 0;
  border: 1px solid var(--el-border-color);
  border-radius: var(--el-border-radius-base);
  background: var(--el-fill-color-blank);
  color: var(--el-text-color-regular);
  font: inherit;
  cursor: pointer;
}

.scheme-select-trigger:hover { border-color: var(--el-border-color-hover); }
.scheme-select-trigger[aria-expanded='true'] { border-color: var(--el-color-primary); }
.scheme-select-trigger .el-icon { align-self: center; color: var(--el-text-color-placeholder); }
.scheme-select-trigger[aria-expanded='true'] .el-icon { transform: rotate(180deg); }
.scheme-select-label {
  display: flex;
  align-items: center;
  width: 6em;
  flex: none;
  padding-inline: 11px 6px;
  border-right: 1px solid var(--el-border-color);
  border-radius: inherit;
  background: var(--el-fill-color-light);
  white-space: nowrap;
}
.scheme-select-value { flex: 1; align-self: center; overflow: hidden; text-align: left; text-overflow: ellipsis; white-space: nowrap; }
.scheme-select-list { max-height: min(300px, 42vh); overflow-y: auto; }
.scheme-select-list :deep(.el-dropdown) { flex: none; }
.scheme-select-option {
  justify-content: space-between;
  min-width: 0;
  min-height: 30px;
  padding: 0 6px;
  border: 0;
  background: transparent;
  color: inherit;
  font: inherit;
  text-align: left;
  cursor: pointer;
}
.scheme-select-option span { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.scheme-select-footer {
  display: grid;
  grid-template-rows: var(--el-component-size);
  align-items: center;
  margin-top: 4px;
  padding: 6px 4px 0;
  border-top: 1px solid var(--el-border-color-lighter);
}
.scheme-select-add.el-button { justify-content: flex-start; width: 100%; padding-inline: 6px; }
</style>
