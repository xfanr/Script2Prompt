<template>
  <section class="preparation-workspace" aria-label="剧本">
    <header class="preparation-projectbar">
      <slot name="brand" />
      <div class="preparation-header-main">
        <div class="stage-page-title">
          <el-button class="workspace-back-button" :icon="HomeBackIcon" aria-label="返回工作区" title="返回工作区" @click="closeWorkspace" />
          <span class="preparation-project-title" :title="groupTitle">{{ groupTitle }}</span>
        </div>
        <nav class="preparation-header-menu stage-header workbench-menu" aria-label="剧本操作">
          <el-button size="large" text :icon="PreparationScriptImportIcon" @click="importVisible = true">导入剧本</el-button>
          <el-button size="large" text :icon="PreparationCharacterImportIcon" @click="characterImportVisible = true">导入角色</el-button>
        </nav>
        <el-button class="workspace-back-button preparation-exit-button" :icon="CloseIcon" aria-label="退出剧本处理" title="退出剧本处理" @click="closeWorkspace" />
      </div>
    </header>
    <div class="preparation-layout">
      <aside class="sidebar preparation-tree" aria-label="单元目录">
        <section class="panel episode-panel material-library-panel">
          <div class="preparation-tree-content">
          <div class="material-library-header preparation-tree-heading">
            <h2 class="material-sidebar-title">单元目录</h2>
            <div class="preparation-tree-actions">
              <el-popover v-model:visible="createUnitVisible" trigger="click" placement="bottom-start" :width="240"
                @show="nextTick(() => { newUnitInput?.focus(); newUnitInput?.select() })">
                <template #reference><el-button :icon="AddIcon" size="small" text circle aria-label="新建单元" title="新建单元" @click="prepareNewUnit" /></template>
                <el-form class="preparation-create-unit-form" label-position="top" @submit.prevent="createUnit">
                  <el-form-item label="单元编号">
                    <el-input ref="newUnitInput" v-model="newUnitNumber" class="joined-primary-input" placeholder="集号-单元号" aria-label="新建单元编号" @keydown.enter.stop.prevent="createUnit">
                      <template #append><el-button type="primary" @click="createUnit">新建</el-button></template>
                    </el-input>
                  </el-form-item>
                </el-form>
              </el-popover>
              <span ref="deleteUnitAnchor" class="preparation-delete-anchor">
                <el-dropdown trigger="click" placement="bottom-end" :disabled="!allUnits.length" max-height="320px" @command="unitToDelete = $event">
                  <el-button :icon="Delete" size="small" text circle :disabled="!allUnits.length" aria-label="删除单元" title="删除单元" />
                  <template #dropdown>
                    <el-dropdown-menu aria-label="选择要删除的单元">
                      <el-dropdown-item v-for="item in allUnits" :key="item.unit.id" :command="item">
                        {{ item.episode.number }}-{{ item.unit.unitNumber }}
                      </el-dropdown-item>
                    </el-dropdown-menu>
                  </template>
                </el-dropdown>
              </span>
              <el-popconfirm virtual-triggering :virtual-ref="deleteUnitAnchor" :trigger="[]" :visible="Boolean(unitToDelete)"
                :title="`删除单元 ${unitToDelete?.episode.number}-${unitToDelete?.unit.unitNumber} 及其分镜？`"
                placement="bottom-end" :width="240" confirm-button-text="删除"
                @update:visible="(visible: boolean) => { if (!visible) unitToDelete = null }" @confirm="deleteUnit" />
            </div>
          </div>
          <el-scrollbar class="material-management-scrollbar">
            <div class="material-library-folders">
              <div
                v-for="{ episode, unit } in allUnits"
                :key="unit.id"
                class="material-library-folder preparation-unit-row"
                :class="{ active: unit.id === activeUnitId, skipped: episode.action === 'skip' }"
              >
                <button
                  class="preparation-unit-link"
                  type="button"
                  :data-preparation-unit="unit.id"
                  :aria-label="`查看单元${episode.number}-${unit.unitNumber}`"
                  :aria-description="unitWarningIds.has(unit.id) ? (batch.materialView === 'character' ? '服装待分配' : batch.materialView === 'english' ? '译文行数不匹配' : '分镜待拆分') : undefined"
                  :aria-current="unit.id === activeUnitId ? 'page' : undefined"
                  :disabled="batch.materialView === 'english' && (episode.action === 'skip' || !hasDialogue(unit))"
                  @click="navigateUnit(unit.id)"
                >
                  <span class="unit-number" :title="`${episode.number}-${unit.unitNumber}`">{{ episode.number }}-{{ unit.unitNumber }}</span>
                  <span class="unit-place">{{ defaultSceneFor(unit)?.name || '待定场景' }}</span>
                  <el-tag v-if="episode.action === 'skip'" size="small" type="info">跳过</el-tag>
                  <span v-else-if="unitWarningIds.has(unit.id)" class="preparation-dot" :class="{ untranslated: batch.materialView === 'english' }" aria-hidden="true" />
                </button>
              </div>
            </div>
            <el-empty v-if="!allUnits.length" description="导入多集剧本开始核对" :image-size="50" />
          </el-scrollbar>
          </div>
        </section>
      </aside>
      <main class="preparation-main is-material-review">
        <el-steps v-if="current" class="preparation-steps" :active="batch.materialView === 'character' ? 0 : english && batch.materialView === 'shots' ? 2 : 1"
          simple finish-status="success" role="group" aria-label="处理进度">
          <el-step title="角色处理" :icon="batch.materialView !== 'character' ? Check : PreparationCharacterIcon"
            role="group" :aria-label="batch.materialView !== 'character' ? '角色处理，已完成' : undefined"
            :aria-current="batch.materialView === 'character' ? 'step' : undefined" />
          <el-step v-if="english" title="台词处理" :icon="batch.materialView === 'shots' ? Check : PreparationDialogueIcon" :aria-current="batch.materialView === 'english' ? 'step' : undefined" />
          <el-step title="分镜处理" :icon="PreparationShotIcon" :aria-current="batch.materialView === 'shots' ? 'step' : undefined" />
        </el-steps>
        <div v-if="batch.aliases.length" class="preparation-aliases">
          <strong>疑似同一角色</strong>
          <div v-for="alias in batch.aliases" :key="alias.name">
            <span>{{ alias.name }}</span
            ><span>→</span
            ><el-select v-model="alias.targetId" placeholder="选择对应角色" :aria-label="`${alias.name}对应角色`"
              ><el-option
                v-for="asset in batch.characters.filter((asset) => asset.name !== alias.name)"
                :key="asset.id"
                :value="asset.id"
                :label="asset.name" /></el-select
            ><el-link underline="never" @click="mergeAlias(alias)">合并</el-link
            ><el-link underline="never" @click="batch.aliases = batch.aliases.filter((item) => item !== alias)">保留独立角色</el-link>
          </div>
        </div>
        <el-empty v-if="!current" class="preparation-empty" description="尚未导入剧本" />
        <EnglishDialoguePane ref="dialoguePane" v-else-if="batch.materialView === 'english' && translations"
          :batch="batch" :episode="current.episode" :unit="current.unit" :translations="translations" @track="trackedUnitId = $event" />
        <template v-else>
          <div class="preparation-columns preparation-review-columns" :class="{ 'is-character': batch.materialView === 'character' }">
            <section class="preparation-surface preparation-script">
              <div class="preparation-section-heading preparation-heading-actions">
                <h2>单元编号</h2>
                <el-link type="primary" underline="never" :disabled="unitNumberDraft === current.unit.initialNumber"
                  aria-label="还原单元编号" title="还原初始识别的单元编号" @mousedown.prevent
                  @click="updateUnitNumber(current.unit.initialNumber)">还原</el-link>
              </div>
              <el-input v-model="unitNumberDraft" class="preparation-unit-controls" placeholder="26-1" aria-label="单元编号"
                @blur="updateUnitNumber(unitNumberDraft)" @keydown.enter.prevent="updateUnitNumber(unitNumberDraft)">
                <template v-for="link in unitLinks" #[link.slot]>
                  <el-button :key="link.direction" text circle size="small" :icon="link.icon" :bg="link.active"
                    :aria-label="link.label" :title="link.label" :aria-pressed="link.active" :disabled="link.disabled"
                    @click.stop="toggleUnitLink(link.number, link.direction, link.active)" />
                </template>
              </el-input>

              <div class="preparation-section-heading preparation-heading-actions">
                <h2>单元正文</h2>
                <el-link type="primary" underline="never" href="#" class="organize-script" aria-label="整理" :class="{ 'action-success': feedback === current.unit.id }"
                  @click.prevent="current.unit.scriptText = organizeScriptText(current.unit.scriptText); updateSplitShots(current.unit.scriptText); flash(current.unit.id)">{{ feedback === current.unit.id ? '已整理' : '整理' }}</el-link>
              </div>
              <el-input
                v-model="current.unit.scriptText"
                type="textarea"
                class="preparation-unit-text"
                :rows="3"
                aria-label="单元正文"
                placeholder="使用 --- 划分分镜；使用 --- #备注# 添加分镜备注。"
                resize="none"
                @input="updateSplitShots"
              />

            </section>
            <section class="preparation-surface preparation-material-content" aria-label="素材核对内容">
              <div v-show="batch.materialView === 'character'" ref="characterPane" role="region" aria-label="角色处理" tabindex="-1" class="preparation-person-pane">
                <div class="preparation-section-heading preparation-heading-actions">
                  <h2 class="preparation-scene-label">单元场景
                    <el-tooltip v-if="currentIssues.length" placement="top">
                      <template #content><div v-for="issue in currentIssues" :key="issue">{{ issue }}</div></template>
                      <el-icon class="preparation-scene-warning" tabindex="0" aria-label="场次核对警告"><WarningFilled /></el-icon>
                    </el-tooltip>
                  </h2>
                  <el-link type="primary" underline="never" :disabled="!canRestoreDefaultScene" aria-label="还原单元场景"
                    title="还原导入时识别的场景" @click="restoreDefaultScene">还原</el-link>
                </div>
                <div class="preparation-scene-tabs" role="group" aria-label="单元场景">
                  <div v-for="scene in reviewScenes" :key="sceneAssetKey(scene)" class="preparation-material-tab">
                    <el-button class="preparation-material-select" :type="sceneAssetKey(scene) === current.unit.defaultSceneKey ? 'primary' : 'default'"
                      :aria-pressed="sceneAssetKey(scene) === current.unit.defaultSceneKey" :title="sceneLabel(scene)"
                      plain round @click="setDefaultScene(sceneAssetKey(scene))">
                      <span class="preparation-tab-icon"><UiEmoji emoji="🧭" /></span>
                      <span class="preparation-tab-name">{{ scene.name }}</span>
                      <span class="preparation-scene-meta">{{ scene.time }}·{{ scene.space }}</span>
                    </el-button>
                    <div class="preparation-material-actions">
                      <el-button :icon="WriteIcon" text circle size="small" title="修改场景" :aria-label="'修改场景' + sceneLabel(scene)"
                        @click="emit('edit-scene', scene, current.unit.id)" />
                      <el-popconfirm :title="`删除本次导入中的「${sceneLabel(scene)}」？使用该场景的单元将待定，相关分镜将跟随单元。`"
                        :width="280" confirm-button-text="删除"
                        @confirm="deleteScene(sceneAssetKey(scene))">
                        <template #reference>
                          <el-button :icon="Delete" text circle size="small" title="删除本次导入的场景" :aria-label="'删除本次导入的场景' + sceneLabel(scene)" />
                        </template>
                      </el-popconfirm>
                    </div>
                  </div>
                  <el-button class="preparation-material-add preparation-material-select" round
                    @click="emit('add-material', 'scenes', [current.unit.id])">
                    <span class="preparation-tab-icon"><el-icon aria-hidden="true"><AddIcon /></el-icon></span>
                    <span>添加场景</span>
                  </el-button>
                </div>
                <div class="preparation-section-heading"><h2>角色管理</h2></div>
                <div class="preparation-character-tabs">
                  <div v-for="asset in visibleCharacters" :key="asset.id" class="preparation-material-tab">
                    <el-button
                      class="preparation-material-select"
                      :type="selectedCharacter?.id === asset.id ? 'primary' : 'default'"
                      :aria-pressed="selectedCharacter?.id === asset.id"
                      :aria-description="pendingCharacterIds.has(asset.id) ? '服装待分配' : undefined"
                      :title="asset.name"
                      plain round
                      @click="batch.selectedCharacterId = asset.id"
                    >
                      <span class="preparation-tab-icon"><UiEmoji :emoji="characterTypeEmoji(asset)" /></span>
                      <span class="preparation-tab-name">{{ asset.name }}</span>
                      <span v-if="pendingCharacterIds.has(asset.id)" class="preparation-dot" aria-hidden="true" />
                    </el-button>
                    <div class="preparation-material-actions">
                      <el-button v-bind="copyIcon(asset.id)" text circle size="small" :title="feedback === asset.id ? '已复制角色名称' : '复制角色名称'" :aria-label="feedback === asset.id ? '已复制角色名称' : `复制角色名称「${asset.name}」`"
                        @click="copyWithFeedback(asset.name, asset.id)" />
                      <el-button :icon="WriteIcon" text circle size="small" title="修改角色" :aria-label="`修改角色${asset.name}`"
                        @click="emit('edit-character', asset.id)" />
                      <el-popconfirm :title="`删除「${asset.name}」在本次导入中的角色配置？`" :width="260"
                        confirm-button-text="删除" @confirm="deleteCharacter(asset)">
                        <template #reference>
                          <el-button :icon="Delete" text circle size="small" title="删除本次导入的角色" :aria-label="`删除本次导入的角色${asset.name}`" />
                        </template>
                      </el-popconfirm>
                    </div>
                  </div>
                  <el-button class="preparation-material-add preparation-material-select" round
                    @click="emit('add-material', 'characters', [current.unit.id])">
                    <span class="preparation-tab-icon"><el-icon aria-hidden="true"><AddIcon /></el-icon></span>
                    <span class="preparation-tab-name">添加角色</span>
                  </el-button>
                </div>

                <template v-if="selectedCharacter">
                  <div class="preparation-section-heading"><h2>服装分配</h2></div>
                  <section class="material-card preparation-person-card">
                    <el-form class="preparation-person-fields" label-position="top">
                      <CharacterUnitAssignment :units="assignmentUnits" :active-outfit-id="activeOutfitId" @assign-units="assignOutfit">
                        <template #assignment-label>
                          <span class="material-card-name-area">
                            <UiEmoji class="material-card-type" :emoji="characterTypeEmoji(selectedCharacter)" />
                            <span class="material-card-name" :title="selectedCharacter.name">{{ selectedCharacter.name }}</span>
                          </span>
                        </template>
                        <template #picker>
                          <CharacterOutfitPicker v-model="activeOutfitId" :outfits="assignmentOutfits" @add="addOutfit" />
                        </template>
                      </CharacterUnitAssignment>
                    </el-form>
                  </section>

                </template>
              </div>
              <div v-show="batch.materialView === 'shots'" ref="shotPane" role="region" aria-label="分镜处理" tabindex="-1" class="preparation-shot-pane">
                <aside class="preparation-shot-preview">
                  <div class="preparation-section-heading preparation-heading-actions"><h2>分镜列表</h2>
                    <el-link type="danger" underline="never" href="#" @click.prevent="resetSplitDraft">重置</el-link>
                  </div>
                  <div class="preparation-shot-preview-list" aria-label="分镜列表">
                    <article v-for="item in shotPreviews" :key="item.shot.id" class="material-card preparation-role-row preparation-shot-preview-card" :class="{ selected: selectedShot?.id === item.shot.id }">
                      <span class="preparation-shot-preview-head">
                        <button type="button" class="preparation-shot-preview-number"
                          :aria-pressed="selectedShot?.id === item.shot.id" :aria-label="`选择分镜${current.episode.number}-${current.unit.unitNumber}-${item.index + 1}`"
                          :aria-description="item.unsplit ? '分镜待拆分' : undefined" @click="selectedShotId = item.shot.id">{{ current.episode.number }}-{{ current.unit.unitNumber }}-{{ item.index + 1 }}</button>
                        <ShotDurationLimitMenu v-model="item.shot.durationLimitSeconds">
                          <el-button link :aria-label="`时长上限 ${item.shot.durationLimitSeconds} 秒`">{{ item.shot.durationLimitSeconds }} 秒上限<el-icon><ArrowDown /></el-icon></el-button>
                        </ShotDurationLimitMenu>
                        <span class="preparation-shot-preview-meta">
                          <span v-if="item.unsplit" class="preparation-dot" aria-hidden="true" />
                          <span class="preparation-shot-preview-stat">
                            {{ item.characters }} 人 · {{ item.timing.dialogueCharacters }}{{ english ? ' 词' : ' / ' + item.timing.totalCharacters + ' 字' }} ·
                            <span :class="{ 'preparation-shot-duration-warning': item.unsplit }">{{ item.timing.totalSeconds.toFixed(1) }} 秒</span>
                          </span>
                        </span>
                      </span>
                      <span class="preparation-shot-preview-content selectable-text">
                        <span v-if="item.shot.remark" class="secondary preparation-shot-preview-remark">{{ item.shot.remark }}</span>
                        <span class="preparation-shot-preview-text">{{ shotText(item.shot) }}</span>
                      </span>
                    </article>
                    <p v-if="!shotPreviews.length" class="empty-note">使用 --- 划分分镜，实时预览拆分结果。</p>
                  </div>
                </aside>
                <section v-if="selectedShot" class="preparation-shot-config">
                  <div class="preparation-section-heading preparation-heading-actions">
                    <h2>分镜 {{ current.episode.number }}-{{ current.unit.unitNumber }}-{{ current.unit.shots.indexOf(selectedShot) + 1 }}</h2>
                    <el-link type="primary" underline="never" href="#" @click.prevent="followUnit">全部跟随</el-link>
                    <el-dropdown class="preparation-shot-remove" trigger="click" :disabled="!shotCharacterRows.length" @command="removeUnitCharacter">
                      <el-button :icon="CloseIcon" link title="从本单元移除角色" aria-label="从本单元移除角色" :disabled="!shotCharacterRows.length" />
                      <template #dropdown>
                        <el-dropdown-menu>
                          <el-dropdown-item v-for="{ asset } in shotCharacterRows" :key="asset.id" :command="asset.id">{{ asset.name }}</el-dropdown-item>
                        </el-dropdown-menu>
                      </template>
                    </el-dropdown>
                  </div>
                  <div class="preparation-role-list" aria-label="分镜场景角色列表">
                    <article class="material-card has-references is-compact preparation-role-row">
                      <span class="preparation-shot-scene-name"><UiEmoji emoji="🧭" /> 场景</span>
                      <el-select :model-value="selectedShotSceneKey || current.unit.defaultSceneKey" :clearable="!currentDefaultScene"
                        placeholder="跟随单元" aria-label="准备分镜场景" @update:model-value="setShotScene">
                        <el-option v-for="[key, scene] in shotSceneOptions" :key="key" :value="key" :label="sceneLabel(scene)">
                          {{ sceneLabel(scene) }}<UiEmoji v-if="key === current.unit.defaultSceneKey" class="follow-unit" emoji="💡" label="跟随单元" />
                        </el-option>
                      </el-select>
                    </article>
                    <article v-for="{ usage, asset, selection } in shotCharacterRows" :key="usage.characterId" class="material-card has-references is-compact preparation-role-row">
                      <div class="material-card-name-area">
                        <UiEmoji class="material-card-type" :emoji="characterTypeEmoji(asset)" />
                        <span class="material-card-name" :title="asset.name">{{ asset.name }}</span>
                        <div class="material-card-meta">
                          <span class="material-card-description">{{ asset.isMain ? '主角' : asset.isEnsemble ? '群像' : '配角' }}</span>
                        </div>
                      </div>
                      <div class="preparation-shot-outfit" :class="{ 'el-input el-input-group el-input-group--append': !asset.isEnsemble }">
                        <el-select :disabled="usage.voiceOnly && !asset.isEnsemble" :model-value="selection.value" :empty-values="[null, undefined]" :aria-label="`${asset.name}分镜服装`" @change="id => setShotOutfit(usage.characterId, id)">
                          <template #label>{{ selection.label }}</template>
                          <el-option v-for="outfit in selection.options" :key="outfit.value" :value="outfit.value" :label="outfit.label">{{ outfit.label }}<UiEmoji v-if="outfit.value === ''" class="follow-unit" emoji="💡" label="跟随单元" /></el-option>
                        </el-select>
                        <div v-if="!asset.isEnsemble" class="el-input-group__append" :class="{ 'is-voice-only': usage.voiceOnly }" title="作用于整个单元">
                          <el-button class="preparation-shot-voice-toggle" :aria-label="`${asset.name}在本单元仅音色`" :aria-pressed="usage.voiceOnly"
                            @click="usage.voiceOnly = !usage.voiceOnly">仅音色</el-button>
                        </div>
                      </div>
                    </article>
                  </div>
                </section>
              </div>
            </section>
          </div>
        </template>
        <div class="preparation-columns preparation-step-footer" role="group" aria-label="步骤操作">
          <el-popconfirm title="清空本项目的剧本和角色草稿？" :width="230" confirm-button-text="清空"
            :disabled="saving || !canClearPreparation" @confirm="clearPreparation">
            <template #reference>
              <el-button class="preparation-clear" type="danger" text round :disabled="saving || !canClearPreparation">清空</el-button>
            </template>
          </el-popconfirm>
          <div v-if="current" class="preparation-step-actions">
            <el-button v-if="pending.length" type="warning" link :disabled="saving" @click="showPending">{{ pending.length }} 项服装待分配</el-button>
            <el-button v-if="batch.materialView === 'character'" type="primary" round :disabled="Boolean(pending.length)" @click="setMaterialStep(english ? 'english' : 'shots')">下一步</el-button>
            <template v-else>
              <el-button v-if="batch.materialView === 'shots' && unsplitShots.length" type="warning" link :disabled="saving" @click="showUnsplitShot">{{ unsplitShots.length }} 条分镜待拆分</el-button>
              <el-button v-if="excess.length" type="danger" link @click="showExcess">多出 {{ excess.length }} 行译文</el-button>
              <el-button v-if="missing.length" type="danger" link @click="showMissing">还有 {{ missing.length }} 行译文未填写</el-button>
              <el-button round :disabled="saving" @click="setMaterialStep(batch.materialView === 'shots' && english ? 'english' : 'character')">上一步</el-button>
              <el-button v-if="batch.materialView === 'english'" round type="primary" :disabled="!!excess.length || !!missing.length || !!pending.length" @click="setMaterialStep('shots')">下一步</el-button>
              <template v-else>
                <el-button-group>
                  <el-button type="primary" plain round :loading="saving && !shotImportVisible" :disabled="!canApply" @click="emit('apply')">应用原文</el-button>
                  <el-button type="primary" round :disabled="!canApply" @click="shotImportVisible = true">应用文件</el-button>
                </el-button-group>
              </template>
            </template>
          </div>
        </div>
      </main>
    </div>
    <PreparationShotExchange v-if="shotImportVisible && current" :episodes="batch.episodes" :current-number="current.episode.number"
      :saving="saving" @close="shotImportVisible = false" @apply="emit('apply', $event)" />
    <el-dialog v-model="characterImportVisible" title="导入角色" width="720px" align-center append-to-body class="app-modal"
      @closed="characterImportText = ''; simpleCharacterImport = false">
      <el-input v-model="characterImportText" type="textarea" :rows="14" :aria-label="simpleCharacterImport ? '角色姓名' : '人物小传'"
        :placeholder="simpleCharacterImport ? '苏禾、陆远，王娇 沈曼曼' : '苏禾（女主）\n沈家二小姐，冷静果决。\n\n陆远：男主，苏禾的学长。'" />
      <div v-if="characterImportText.trim()" class="preparation-character-import-preview" aria-live="polite">
        <span class="secondary">识别到 {{ recognizedCharacterNames.length }} 个角色，可新增 {{ newCharacterNames.length }} 个主角</span>
        <div><el-tag v-for="name in recognizedCharacterNames" :key="name" :type="newCharacterNames.includes(name) ? 'primary' : 'info'">{{ name }}{{ newCharacterNames.includes(name) ? '' : '（已存在）' }}</el-tag></div>
      </div>
      <template #footer>
        <el-button class="circle-toggle" :icon="CharacterNameListIcon" text circle :bg="simpleCharacterImport"
          :aria-pressed="simpleCharacterImport" aria-label="简易识别" title="简易识别" @click="simpleCharacterImport = !simpleCharacterImport" />
        <el-button type="primary" round :disabled="!newCharacterNames.length" @click="importMainCharacters">导入角色</el-button>
      </template>
    </el-dialog>
    <el-dialog v-model="importVisible" title="整段导入剧本" width="720px" align-center append-to-body class="app-modal">
      <el-input
        v-model="batch.sourceText"
        type="textarea"
        :rows="18"
        aria-label="批量剧本"
        placeholder="第1集&#10;1-1 日 内 客厅&#10;人物：……"
      />
      <template #footer>
        <el-button class="circle-toggle" :icon="OrganizeScriptIcon" text circle :bg="organizeOnImport" :aria-pressed="organizeOnImport" aria-label="自动整理正文" title="自动整理正文" @click="organizeOnImport = !organizeOnImport" />
        <el-button type="primary" round @click="analyze">识别分集</el-button>
      </template>
    </el-dialog>
  </section>
</template>

<script setup lang="ts">
import { useActionFeedback } from '../useActionFeedback'
import { shotText, type ShotDocument } from '../shotDocument'
import { computed, nextTick, ref, watch } from 'vue'
import type { InputInstance } from 'element-plus'
import {
  createCharacterAsset,
  createCharacterConfig,
  createId,
  createSceneAsset,
  createSceneConfig,
  createShot,
  DEFAULT_ENSEMBLE_APPEARANCE_TEMPLATE,
  DEFAULT_OUTFIT_NAME,
  sceneAssetKey,
} from '../defaults'
import { analyzeScript, initialUnitScene, legacyEpisodeUnits, outfitOptions, parseCharacterBiographies, parseCharacterNames, preparationLinks, preparationPending, preparationUnsplitShots, unitTimings, setPreparedUnitScript, stripScriptMetadata } from '../scriptPreparation'
import { normalizeSplitScriptText, organizeScriptText } from '../episodeScript'
import { detectCharacters } from '../prompt'
import { HomeBackIcon, AddIcon, ArrowDown, CharacterNameListIcon, Check, CloseIcon, Delete, NextEpisodeUnit, PreviousEpisodeUnit, OrganizeScriptIcon, PreparationCharacterIcon, PreparationCharacterImportIcon, PreparationDialogueIcon, PreparationScriptImportIcon, PreparationShotIcon, WarningFilled, WriteIcon } from '../icons'
import EnglishDialoguePane from './EnglishDialoguePane.vue'
import { missingLines, prepareLines } from '../translations'
import PreparationShotExchange from './PreparationShotExchange.vue'
import ShotDurationLimitMenu from './ShotDurationLimitMenu.vue'
import CharacterOutfitPicker from './CharacterOutfitPicker.vue'
import CharacterUnitAssignment from './CharacterUnitAssignment.vue'
import { mapCharacterUnitReferences } from '../characterScopes'
import { preparedSceneAssets } from '../sceneAssets'
import { characterTypeEmoji, characterUnits as formalCharacterUnits, shotOutfitSelection } from '../sharedCharacters'
import UiEmoji from './UiEmoji.vue'
import { activeEnsembleAppearanceTemplate } from '../config'
import { notify, useDraftUndo } from '../notification'
import type { AppState, CharacterAsset, Episode, PreparedEpisode, PreparedUnit, SceneAsset, ScriptPreparation, Shot } from '../types'

const { feedback, flash, copyIcon, copyWithFeedback } = useActionFeedback()
const batch = defineModel<ScriptPreparation>({ required: true })
const props = defineProps<{ state: AppState; groupId: string | null; groupTitle: string; appliedEpisode?: Episode; appliedCharacters: CharacterAsset[]; saving: boolean }>()
const emit = defineEmits<{
  close: []
  apply: [documents?: ReadonlyMap<string, ShotDocument>]
  'add-material': [kind: 'characters' | 'scenes', unitIds: string[]]
  'edit-character': [characterId: string]
  'edit-scene': [scene: SceneAsset, unitId: string]
}>()
const shotImportVisible = ref(false)
const importVisible = ref(false)
const organizeOnImport = ref(true)
const characterImportVisible = ref(false)
const characterImportText = ref('')
const simpleCharacterImport = ref(false)
const recognizedCharacterNames = computed(() => simpleCharacterImport.value ? parseCharacterNames(characterImportText.value) : parseCharacterBiographies(characterImportText.value))
const newCharacterNames = computed(() => recognizedCharacterNames.value.filter(name => !batch.value.characters.some(character => character.name === name)))
const createUnitVisible = ref(false)
const newUnitNumber = ref('')
const newUnitInput = ref<InputInstance>()
const deleteUnitAnchor = ref<HTMLElement>()
const unitToDelete = ref<{ episode: PreparedEpisode; unit: PreparedUnit } | null>(null)
const dialoguePane = ref<InstanceType<typeof EnglishDialoguePane>>()
const hasDialogue = (unit: PreparedUnit) => Boolean(unit.dialogueLinks?.length || unit.extraTranslations?.length)
const characterPane = ref<HTMLElement>()
const shotPane = ref<HTMLElement>()
const selectedShotId = ref<string | null>(null)
const unitNumberDraft = ref('')
let splitShotPool: Shot[] = []
const allUnits = computed(() => batch.value.episodes.flatMap((episode) => episode.units.map((unit) => ({ episode, unit }))))
const current = computed(() => allUnits.value.find((item) => item.unit.id === batch.value.selectedUnitId) ?? allUnits.value[0])
// Scrolling only highlights the directory. Commit the position when leaving the dialogue step.
const trackedUnitId = ref<string>()
const activeUnitId = computed(() => trackedUnitId.value ?? current.value?.unit.id)
watch(() => current.value?.unit.id, () => { trackedUnitId.value = undefined })
const links = computed(() => preparationLinks(props.state, batch.value, props.groupId))
const unitLinks = computed(() => {
  const { episode, unit } = current.value!
  return (['previous', 'next'] as const).map(direction => {
    const previous = direction === 'previous'
    const number = previous ? episode.number - 1 : episode.number
    const disabled = episode.action === 'skip' || unit !== episode.units.at(previous ? 0 : -1) || !links.value.has(number)
    return { direction, number, slot: previous ? 'prefix' : 'suffix', icon: previous ? PreviousEpisodeUnit : NextEpisodeUnit, label: previous ? '衔接上集' : '衔接下集', disabled, active: !disabled && links.value.get(number) === direction }
  })
})
function toggleUnitLink(number: number, direction: 'previous' | 'next', active: boolean) {
  const overrides = batch.value.linkOverrides ??= {}
  overrides[number] = active ? 'none' : direction
}
const canClearPreparation = computed(() => Boolean(
  batch.value.sourceText.trim() || current.value
  || batch.value.episodes.some(episode => !episode.existing || episode.scriptText.trim())
  || batch.value.characters.some(asset => !props.appliedCharacters.some(applied => applied.id === asset.id)),
))
const currentIssues = computed(() => current.value ? [...new Set([...current.value.episode.issues, ...current.value.unit.issues])] : [])
const pending = computed(() => preparationPending(batch.value))
const project = computed(() => props.state.episodeGroups.find(group => group.id === props.groupId))
const english = computed(() => project.value?.dialogueLanguage === 'en')
const translations = computed(() => english.value ? project.value!.translations : undefined)
watch(() => english.value && [
  batch.value.characters.map(asset => asset.name),
  allUnits.value.map(({ unit }) => unit.shots.map(shotText)),
], enabled => {
  if (enabled) prepareLines(batch.value, props.state.episodes)
}, { immediate: true })
watch(english, enabled => {
  if (!enabled && batch.value.materialView === 'english') setMaterialStep('character')
  if (enabled && batch.value.materialView === 'shots') setMaterialStep('english')
})
watch(() => batch.value.materialView === 'english' && current.value, item => {
  if (!item || (item.episode.action !== 'skip' && hasDialogue(item.unit))) return
  const next = allUnits.value.find(({ episode, unit }) => episode.action !== 'skip' && hasDialogue(unit))
  if (next) selectUnit(next.unit.id)
}, { immediate: true })
watch(() => batch.value.materialView === 'english' && activeUnitId.value, id => {
  if (id) document.querySelector('.preparation-unit-link[aria-current="page"]')?.scrollIntoView({ block: 'nearest' })
}, { flush: 'post' })
const missing = computed(() => translations.value ? missingLines(batch.value, translations.value) : [])
async function showMissing() {
  const { unit, line } = missing.value[0]
  selectUnit(unit.id)
  await setMaterialStep('english')
  document.getElementById('english-' + line.id)?.focus()
}
const excess = computed(() => english.value ? allUnits.value.flatMap(({ episode, unit }) =>
  episode.action === 'skip' ? [] : (unit.extraTranslations ?? []).map(() => ({ unit }))) : [])
async function showExcess() {
  const { unit } = excess.value[0]
  selectUnit(unit.id)
  await setMaterialStep('english')
  document.getElementById('extra-' + unit.id + '-0')?.focus()
}
const unsplitShots = computed(() => batch.value.materialView === 'shots' ? preparationUnsplitShots(batch.value, translations.value) : [])
const canApply = computed(() => !props.saving && !excess.value.length && !missing.value.length && !pending.value.length && !unsplitShots.value.length)
const pendingCharacterIds = computed(() => new Set(pending.value.map(({ asset }) => asset.id)))
const unsplitShotIds = computed(() => new Set(unsplitShots.value.map(({ shot }) => shot.id)))
const unitWarningIds = computed(() => {
  const warnings = batch.value.materialView === 'character' ? pending.value : batch.value.materialView === 'english' ? [...missing.value, ...excess.value] : unsplitShots.value
  return new Set(warnings.map(({ unit }) => unit.id))
})
const reviewScenes = computed(() => {
  if (!current.value) return []
  const { episode, unit } = current.value
  const local = new Map(preparedSceneAssets(episode).map(scene => [sceneAssetKey(scene), scene]))
  const allScenes = batch.value.episodes.flatMap(preparedSceneAssets)
  const restricted = new Set(allScenes.filter(scene => scene.availableUnits !== undefined).map(sceneAssetKey))
  const scenes = new Map<string, SceneAsset>()
  for (const scene of allScenes) {
    const key = sceneAssetKey(scene)
    const available = !restricted.has(key) || local.get(key)?.availableUnits?.includes(unit.unitNumber)
    if (available || key === unit.defaultSceneKey) scenes.set(key, local.get(key) ?? scene)
  }
  return [...scenes.values()]
})
const defaultSceneFor = (unit: PreparedUnit) => unit.scenes.find(scene => sceneAssetKey(scene) === unit.defaultSceneKey)
const currentDefaultScene = computed(() => current.value && defaultSceneFor(current.value.unit))
const initialDefaultScene = computed(() => current.value ? initialUnitScene(current.value.unit, current.value.episode.units) : null)
const canRestoreDefaultScene = computed(() => {
  const selected = currentDefaultScene.value
  const initial = initialDefaultScene.value
  return initial ? !selected || sceneAssetKey(initial) !== sceneAssetKey(selected) || initial.space !== selected.space : Boolean(selected)
})
const unitCharacters = computed(() => [...current.value?.unit.characters ?? []].sort((a, b) =>
  Number(assetFor(b.characterId)!.isMain) - Number(assetFor(a.characterId)!.isMain) ||
  Number(assetFor(a.characterId)!.isEnsemble) - Number(assetFor(b.characterId)!.isEnsemble),
))
const selectedCharacter = computed(
  () => visibleCharacters.value.find((asset) => asset.id === batch.value.selectedCharacterId) ?? visibleCharacters.value[0],
)
const visibleCharacters = computed(() =>
  batch.value.characters
    .filter((asset) => allUnits.value.some((item) => item.unit.characters.some((c) => c.characterId === asset.id)))
    .sort(
      (a, b) =>
        Number(b.isMain) - Number(a.isMain) ||
        Number(a.isEnsemble) - Number(b.isEnsemble) ||
        a.name.localeCompare(b.name, 'zh-CN', { numeric: true }),
    ),
)
const characterUnits = computed(() =>
  selectedCharacter.value
    ? allUnits.value.flatMap((item) => {
        const usage = item.unit.characters.find((c) => c.characterId === selectedCharacter.value!.id)
        return usage ? [{ ...item, usage }] : []
      })
    : [],
)
const assignmentOutfits = computed(() => selectedCharacter.value
  ? outfitOptions(selectedCharacter.value).map(({ id, note }) => ({ id, note: note.trim() || '未命名服装' }))
  : [],
)
const activeOutfitId = ref('')
watch(assignmentOutfits, outfits => {
  if (!outfits.some(outfit => outfit.id === activeOutfitId.value)) activeOutfitId.value = outfits[0]?.id ?? ''
}, { immediate: true })
const assignmentUnits = computed(() => characterUnits.value.map(item => {
  const asset = selectedCharacter.value!
  const voiceOnly = item.usage.voiceOnly && !asset.isEnsemble
  const outfitId = item.usage.outfitId ?? (asset.isEnsemble && asset.outfits.length < 2 ? 'original' : null)
  const outfit = outfitId === 'original' ? assignmentOutfits.value[0] : assignmentOutfits.value.find(option => option.id === outfitId)
  return {
    id: item.unit.id,
    label: `${item.episode.number}-${item.unit.unitNumber}`,
    note: voiceOnly ? '仅音色' : outfit?.note ?? '待分配',
    pending: !outfitId && !voiceOnly,
    disabled: voiceOnly,
    outfitId: voiceOnly ? undefined : outfit?.id,
  }
}))
const selectedShot = computed(
  () => current.value?.unit.shots.find((shot) => shot.id === selectedShotId.value) ?? current.value?.unit.shots[0],
)
const shotCharacterRows = computed(() => unitCharacters.value.map(usage => {
  const asset = assetFor(usage.characterId)!
  const shotOutfitId = selectedShot.value?.characters.find(character => character.characterId === usage.characterId)?.outfitId
  return { usage, asset, selection: shotOutfitSelection(outfitOptions(asset), usage.outfitId, shotOutfitId) }
}))
const selectedShotSceneKey = computed(() => {
  const scene = selectedShot.value?.scenes[0]
  return scene?.name ? sceneAssetKey(scene) : ''
})
const shotSceneOptions = computed(() => {
  const options = new Map<string, SceneAsset>()
  if (!current.value) return options
  const { episode, unit } = current.value
  const local = preparedSceneAssets(episode)
  const scopedKeys = new Set(local.filter(scene => scene.availableUnits !== undefined).map(sceneAssetKey))
  for (const scene of unit.scenes) {
    const key = sceneAssetKey(scene)
    if (!scopedKeys.has(key) || key === unit.defaultSceneKey) options.set(key, scene)
  }
  for (const scene of local) {
    if (scene.availableUnits?.includes(unit.unitNumber)) options.set(sceneAssetKey(scene), scene)
  }
  const selected = selectedShot.value?.scenes[0]
  if (selected?.name && !options.has(selectedShotSceneKey.value)) options.set(selectedShotSceneKey.value, selected)
  return options
})
watch(() => current.value ? `${current.value.episode.number}-${current.value.unit.unitNumber}` : '', value => {
  unitNumberDraft.value = value
}, { immediate: true })
watch(() => current.value?.unit, unit => {
  splitShotPool = [...(unit?.shots ?? [])]
  selectedShotId.value = unit?.shots[0]?.id ?? null
  if (unit && (unit.shots.length > 1 || unit.shots.some(shot => shot.remark.trim())) && !/^\s*---/m.test(unit.scriptText)) {
    unit.scriptText = normalizeSplitScriptText(undefined, unit.shots) ?? unit.scriptText
  }
  if (unit) {
    const body = stripScriptMetadata(unit.scriptText)
    if (body !== unit.scriptText || (body.trim() && !unit.shots.some(shot => shotText(shot).trim()))) updateSplitShots(body)
  }
}, { immediate: true })
const shotPreviews = computed(() => {
  const names = batch.value.characters.map(asset => asset.name)
  const unitNames = unitCharacters.value.map(usage => assetFor(usage.characterId)!.name)
  if (!current.value) return []
  const timings = unitTimings(current.value.unit, names, translations.value)
  return current.value.unit.shots.map((shot, index) => ({ shot, index,
    characters: detectCharacters(shotText(shot), unitNames).length,
    timing: timings[index],
    unsplit: unsplitShotIds.value.has(shot.id),
  })).filter(item => shotText(item.shot).trim()) ?? []
})
const assetFor = (id: string) => batch.value.characters.find((asset) => asset.id === id)
const sceneLabel = (scene: SceneAsset) => `${scene.time} · ${scene.space} · ${scene.name}`
function closeWorkspace() {
  if (trackedUnitId.value) selectUnit(trackedUnitId.value)
  emit('close')
}
async function setMaterialStep(view: ScriptPreparation['materialView']) {
  if (trackedUnitId.value) selectUnit(trackedUnitId.value)
  batch.value.materialView = view
  await nextTick()
  if (view === 'character') characterPane.value?.focus()
  if (view === 'shots') shotPane.value?.focus()
}
function setDefaultScene(key: string) {
  const unit = current.value!.unit
  unit.defaultSceneKey = key
  const scene = reviewScenes.value.find(item => sceneAssetKey(item) === key)
  if (scene && !unit.scenes.some(item => sceneAssetKey(item) === key)) unit.scenes.push(createSceneAsset(scene.name, scene.time, scene.space))
}
function restoreDefaultScene() {
  const unit = current.value!.unit
  const scene = initialDefaultScene.value
  unit.defaultSceneKey = scene ? sceneAssetKey(scene) : null
  if (!scene) return
  const index = unit.scenes.findIndex(item => sceneAssetKey(item) === unit.defaultSceneKey)
  if (index < 0) unit.scenes.push({ ...scene })
  else unit.scenes[index] = { ...scene }
}
function navigateUnit(id: string) {
  if (dialoguePane.value?.locate(id)) trackedUnitId.value = id
  else selectUnit(id)
}
function selectUnit(id: string) {
  trackedUnitId.value = undefined
  batch.value.selectedUnitId = id
}
function deleteScene(key: string) {
  const keep = (scene: SceneAsset) => sceneAssetKey(scene) !== key
  for (const episode of batch.value.episodes) {
    if (episode.scenes) episode.scenes = episode.scenes.filter(keep)
    for (const unit of episode.units) {
      unit.scenes = unit.scenes.filter(keep)
      if (unit.defaultSceneKey === key) unit.defaultSceneKey = null
      for (const shot of unit === current.value?.unit ? splitShotPool : unit.shots) {
        if (!shot.scenes.some(scene => sceneAssetKey(scene) === key)) continue
        shot.scenes = shot.scenes.filter(keep)
        if (!shot.scenes.length) shot.scenes.push(createSceneConfig())
      }
    }
  }
}
function deleteCharacter(asset: CharacterAsset) {
  const editedEpisodeIds = new Set(batch.value.episodes.filter(episode => episode.action !== 'skip').map(episode => episode.episodeId))
  const hasRetainedUsage = props.state.episodes.some(episode => !editedEpisodeIds.has(episode.id) && (
    episode.units.some(unit => unit.characters.some(usage => usage.characterId === asset.id)) ||
    episode.shots.some(shot => shot.characters.some(character => character.characterId === asset.id))
  ))
  for (const { unit } of allUnits.value) {
    unit.characters = unit.characters.filter(usage => usage.characterId !== asset.id)
    for (const shot of unit === current.value?.unit ? splitShotPool : unit.shots) {
      shot.characters = shot.characters.filter(character => character.characterId !== asset.id)
    }
  }
  if (hasRetainedUsage) {
    mapCharacterUnitReferences(asset, units => units.filter(unit => !editedEpisodeIds.has(unit.episodeId)))
  } else {
    batch.value.characters = batch.value.characters.filter(character => character.id !== asset.id)
  }
  batch.value.aliases = batch.value.aliases.filter(alias => alias.name !== asset.name && alias.targetId !== asset.id)
  if (batch.value.selectedCharacterId === asset.id) batch.value.selectedCharacterId = null
}
function removeUnitCharacter(characterId: string) {
  const unit = current.value!.unit
  unit.characters = unit.characters.filter(usage => usage.characterId !== characterId)
  for (const shot of splitShotPool) {
    shot.characters = shot.characters.filter(character => character.characterId !== characterId)
  }
}
function deleteUnit() {
  const { episode, unit } = unitToDelete.value!
  unitToDelete.value = null
  const selectedIndex = current.value?.unit.id === unit.id ? allUnits.value.findIndex(item => item.unit.id === unit.id) : -1
  episode.units = episode.units.filter(item => item.id !== unit.id)
  for (const scene of episode.scenes ?? []) if (scene.availableUnits) scene.availableUnits = scene.availableUnits.filter(number => number !== unit.unitNumber)
  if (episode.existing) episode.action = 'update'
  for (const asset of batch.value.characters) mapCharacterUnitReferences(asset, units => units.filter(reference =>
    reference.episodeId !== episode.episodeId || reference.unitNumber !== unit.unitNumber,
  ))
  if (selectedIndex >= 0) batch.value.selectedUnitId = allUnits.value[Math.min(selectedIndex, allUnits.value.length - 1)]?.unit.id ?? null
}

function clearPreparation() {
  batch.value = {
    sourceText: '',
    episodes: [],
    characters: JSON.parse(JSON.stringify(props.appliedCharacters)),
    aliases: [],
    materialView: 'character',
    selectedUnitId: null,
    selectedCharacterId: null,
  }
  notify.success('已清空剧本及角色草稿')
}

function importMainCharacters() {
  const names = newCharacterNames.value
  batch.value.characters.push(...names.map(name => ({ ...createCharacterAsset(name, '', '', false), isMain: true, note: DEFAULT_OUTFIT_NAME })))
  characterImportVisible.value = false
  notify.success(`已添加 ${names.length} 个主角`)
}
function analyze() {
  if (!batch.value.sourceText.trim()) {
    notify.warning('请先粘贴剧本')
    return
  }
  const next = analyzeScript(batch.value.sourceText, props.state, props.groupId, batch.value.characters, current.value?.episode.number ?? 1)
  for (const ep of next.episodes) {
    const previousEpisode = batch.value.episodes.find(item => item.number === ep.number)
    if (previousEpisode?.scenes && ep.action !== 'skip') ep.scenes = previousEpisode.scenes
    for (let index = 0; index < ep.units.length; index++) {
      const previous = previousEpisode?.units[index]
      if (previous?.scriptText === ep.units[index].scriptText) ep.units[index] = JSON.parse(JSON.stringify(previous))
      else if (previous?.dialogueLinks) ep.units[index].dialogueLinks = previous.dialogueLinks
      if (organizeOnImport.value) {
        const unit = ep.units[index]
        const text = unit.shots.length > 1 ? normalizeSplitScriptText(undefined, unit.shots) ?? unit.scriptText : unit.scriptText
        setPreparedUnitScript(unit, organizeScriptText(text))
      }
    }
  }
  next.selectedUnitId = next.episodes[0]?.units[0]?.id ?? null
  batch.value = next
  importVisible.value = false
  notify.success(`已识别 ${next.episodes.length} 集，共 ${next.episodes.reduce((n, ep) => n + ep.units.length, 0)} 个单元`)
}
async function showPending() {
  batch.value.selectedCharacterId = pending.value[0].asset.id
  await setMaterialStep('character')
  characterPane.value?.scrollTo({ top: 0 })
}
async function showUnsplitShot() {
  const { unit, shot } = unsplitShots.value[0]
  selectUnit(unit.id)
  await nextTick()
  selectedShotId.value = shot.id
  await nextTick()
  const card = shotPane.value?.querySelector<HTMLButtonElement>('.preparation-shot-preview-card.selected .preparation-shot-preview-number')
  card?.focus()
}
function assignOutfit(ids: string[]) {
  for (const item of characterUnits.value) if (ids.includes(item.unit.id)) item.usage.outfitId = activeOutfitId.value
}

function addOutfit(name: string) {
  const asset = selectedCharacter.value!
  const appearanceDescription = asset.isEnsemble ? activeEnsembleAppearanceTemplate(props.state.globalConfig).content.trim() || DEFAULT_ENSEMBLE_APPEARANCE_TEMPLATE : ''
  if (asset.outfits.length < 2) {
    const units = props.appliedEpisode ? formalCharacterUnits(props.state, props.appliedEpisode, asset) : []
    const updatedEpisodes = new Set(batch.value.episodes.filter(episode => episode.action !== 'skip').map(episode => episode.episodeId))
    const original = {
      ...outfitOptions(asset)[0],
      id: createId('outfit'),
      appearanceDescription: asset.isEnsemble ? asset.appearanceDescription.trim() || appearanceDescription : asset.appearanceDescription,
      appearanceDescriptionEnabled: asset.isEnsemble || asset.appearanceDescriptionEnabled,
      units: units.filter(unit => !updatedEpisodes.has(unit.episodeId))
        .map(({ episodeId, unitNumber }) => ({ episodeId, unitNumber })),
    }
    for (const { unit, usage } of characterUnits.value) {
      if (usage.outfitId === 'original' || (asset.isEnsemble && !usage.outfitId)) usage.outfitId = original.id
      for (const shot of unit.shots) for (const character of shot.characters) {
        if (character.characterId === asset.id && character.outfitId === 'original') character.outfitId = original.id
      }
    }
    asset.outfits = [original]
  }
  const id = createId('outfit')
  asset.outfits.push({ id, note: name, appearanceDescription, appearanceDescriptionEnabled: asset.isEnsemble, units: [] })
  activeOutfitId.value = id
}


function mergeAlias(alias: ScriptPreparation['aliases'][number]) {
  const source = batch.value.characters.find((asset) => asset.name === alias.name),
    target = assetFor(alias.targetId ?? '')
  if (!source || !target) return
  for (const { unit } of allUnits.value) {
    const from = unit.characters.find((c) => c.characterId === source.id),
      to = unit.characters.find((c) => c.characterId === target.id)
    if (from && to) {
      to.voiceOnly = to.voiceOnly && from.voiceOnly
      to.sourceNames = [...new Set([...to.sourceNames, ...from.sourceNames])]
      unit.characters = unit.characters.filter((c) => c !== from)
    } else if (from) from.characterId = target.id
    for (const shot of unit.shots)
      for (const c of shot.characters)
        if (c.characterId === source.id) {
          c.characterId = target.id
          c.name = target.name
        }
  }
  batch.value.characters = batch.value.characters.filter((c) => c.id !== source.id)
  batch.value.aliases = batch.value.aliases.filter((item) => item !== alias)
}
function syncUnitNumbers() {
  for (const ep of batch.value.episodes) {
    ep.units.sort((a, b) => a.unitNumber - b.unitNumber)
    ep.units.forEach(unit => {
      unit.shots.forEach((shot) => {
        shot.unitNumber = unit.unitNumber
        shot.unitId = unit.id
      })
    })
  }
}
function preparedEpisodeForNumber(number: number): PreparedEpisode {
  const target = batch.value.episodes.find(ep => ep.number === number)
  if (target) return target
  const formal = props.state.episodes.find(ep => ep.groupId === props.groupId && Number(ep.title.match(/\d+/)?.[0]) === number)
  return {
    id: createId('prepared-episode'), episodeId: formal?.id ?? createId('episode'), number,
    scriptText: formal?.scriptText ?? '', existing: Boolean(formal), action: formal ? 'update' : 'new', issues: [],
    scenes: JSON.parse(JSON.stringify(formal?.scenes ?? [])),
    units: formal ? (formal.units.length ? formal.units : legacyEpisodeUnits(formal, batch.value.characters)).map(item => ({
      ...JSON.parse(JSON.stringify(item)), shots: JSON.parse(JSON.stringify(formal.shots.filter(shot => shot.unitNumber === item.unitNumber))), issues: [],
    })) : [],
  }
}
function prepareNewUnit() {
  const episode = current.value?.episode ?? batch.value.episodes[0]
  newUnitNumber.value = `${episode?.number ?? 1}-${Math.max(0, ...(episode?.units.map(unit => unit.unitNumber) ?? [])) + 1}`
}
function createUnit() {
  const match = newUnitNumber.value.trim().match(/^(\d+)\s*[-－‐‑‒–—−]\s*(\d+)$/)
  const number = Number(match?.[1]), unitNumber = Number(match?.[2])
  if (!Number.isSafeInteger(number) || number < 1 || !Number.isSafeInteger(unitNumber) || unitNumber < 1) {
    notify.warning('单元编号应为「集号-单元号」，两项均为正整数，如 24-1')
    return
  }
  const target = preparedEpisodeForNumber(number)
  if (target.units.some(unit => unit.unitNumber === unitNumber)) { notify.warning(`单元编号 ${number}-${unitNumber} 已存在`); return }
  const id = createId('unit')
  target.units.push({
    id, unitNumber, initialNumber: `${number}-${unitNumber}`, sourceHeading: '', scriptText: '',
    scenes: [], defaultSceneKey: null, initialDefaultScene: null, characters: [], shots: [createShot(unitNumber)], issues: [],
  })
  if (!batch.value.episodes.includes(target)) batch.value.episodes.push(target)
  if (target.existing) target.action = 'update'
  batch.value.episodes.sort((a, b) => a.number - b.number)
  syncUnitNumbers()
  batch.value.selectedUnitId = id
  createUnitVisible.value = false
}
function updateUnitNumber(value: string) {
  if (!current.value) return
  const { episode, unit } = current.value
  const previous = `${episode.number}-${unit.unitNumber}`
  const match = value.trim().match(/^(\d+)\s*[-－‐‑‒–—−]\s*(\d+)$/)
  const number = Number(match?.[1]), unitNumber = Number(match?.[2])
  if (!Number.isSafeInteger(number) || number < 1 || !Number.isSafeInteger(unitNumber) || unitNumber < 1) {
    notify.warning('单元编号应为「集号-单元号」，两项均为正整数，如 24-1')
    unitNumberDraft.value = previous
    return
  }
  if (`${number}-${unitNumber}` === previous) { unitNumberDraft.value = previous; return }
  const target = preparedEpisodeForNumber(number)
  if (target.units.some(item => item.id !== unit.id && item.unitNumber === unitNumber)) {
    notify.warning(`单元编号 ${number}-${unitNumber} 已存在`)
    unitNumberDraft.value = previous
    return
  }
  const oldNumber = unit.unitNumber
  if (target !== episode) {
    episode.units = episode.units.filter(item => item.id !== unit.id)
    target.units.push(unit)
    if (!batch.value.episodes.includes(target)) batch.value.episodes.push(target)
    if (!episode.existing && episode.action === 'new' && !episode.scriptText.trim() && !episode.units.length)
      batch.value.episodes = batch.value.episodes.filter(item => item.id !== episode.id)
  }
  unit.unitNumber = unitNumber
  for (const scene of episode.scenes ?? []) {
    if (!scene.availableUnits?.includes(oldNumber)) continue
    if (target === episode) {
      scene.availableUnits = scene.availableUnits.map(number => number === oldNumber ? unitNumber : number)
    } else {
      scene.availableUnits = scene.availableUnits.filter(number => number !== oldNumber)
      const scenes = target.scenes ??= []
      const existing = scenes.find(item => sceneAssetKey(item) === sceneAssetKey(scene))
      if (!existing) scenes.push({ ...scene, availableUnits: [unitNumber] })
      else if (existing.availableUnits && !existing.availableUnits.includes(unitNumber)) existing.availableUnits.push(unitNumber)
    }
  }
  for (const asset of batch.value.characters) mapCharacterUnitReferences(asset, units => units.map(item =>
    item.episodeId === episode.episodeId && item.unitNumber === oldNumber ? { episodeId: target!.episodeId, unitNumber } : item,
  ))
  if (episode.existing) episode.action = 'update'
  if (target.existing) target.action = 'update'
  batch.value.episodes.sort((a, b) => a.number - b.number)
  syncUnitNumbers()
  unitNumberDraft.value = `${number}-${unitNumber}`
}
function updateSplitShots(text: string) {
  const unit = current.value!.unit
  setPreparedUnitScript(unit, text, splitShotPool)
  if (!unit.shots.some(shot => shot.id === selectedShotId.value)) selectedShotId.value = unit.shots[0]?.id ?? null
}
const undoSplit = useDraftUndo()
function resetSplitDraft() {
  const unit = current.value!.unit
  const { scriptText, shots } = unit
  const selected = selectedShotId.value
  const pool = splitShotPool
  splitShotPool = JSON.parse(JSON.stringify(pool))
  unit.scriptText = unit.scriptText.replace(/---(?:[ \t]*#[^#\r\n]*#)?/g, '').trim()
  updateSplitShots(unit.scriptText)
  undoSplit('已重置分镜', () => {
    unit.scriptText = scriptText
    unit.shots = shots
    if (current.value?.unit === unit) {
      splitShotPool = pool
      selectedShotId.value = selected
    }
  })
}
function followUnit() {
  const shot = selectedShot.value!
  shot.scenes = [createSceneConfig()]
  shot.characters.forEach(character => { character.outfitId = null })
}
function setShotScene(key?: string) {
  if (!selectedShot.value || !current.value) return
  const scene = key && key !== current.value.unit.defaultSceneKey && shotSceneOptions.value.get(key)
  selectedShot.value.scenes = [scene ? createSceneConfig(scene.name, scene.time, scene.space) : createSceneConfig()]
}
function setShotOutfit(characterId: string, outfitId: string) {
  const shot = selectedShot.value
  if (!shot) return
  let character = shot.characters.find((c) => c.characterId === characterId)
  if (!character) {
    character = { ...createCharacterConfig(assetFor(characterId)!.name), characterId }
    shot.characters.push(character)
  }
  character.outfitId = outfitId || null
}
</script>

<style scoped>
.preparation-workspace {
  --preparation-sidebar-width: var(--workspace-sidebar-width);
  --preparation-layout-gutter: 24px;
  grid-column: 1;
  grid-row: 1 / -1;
  display: flex;
  flex: 1;
  min-height: 0;
  min-width: 0;
  flex-direction: column;
  background: var(--el-bg-color);
  color: var(--el-text-color-primary);
}
.preparation-projectbar {
  display: grid;
  grid-template-columns: var(--preparation-sidebar-width) minmax(0, 1fr);
  column-gap: calc(2 * var(--preparation-layout-gutter));
  padding-inline-end: var(--preparation-layout-gutter);
  align-items: center;
  height: 68px;
  background: var(--el-bg-color);
  flex-shrink: 0;
}
.preparation-header-main {
  display: grid;
  grid-template-columns: minmax(0, 1fr) auto minmax(0, 1fr);
  align-items: center;
}
.preparation-header-main .stage-page-title { margin-left: 0; }
.preparation-projectbar > :slotted(.sidebar-brand) {
  width: 100%;
  height: 100%;
  padding: 0 16px;
}
.stage-page-title > .preparation-project-title {
  flex-shrink: 1;
  padding-inline: 4px;
}
.preparation-exit-button { justify-self: end; }
.secondary {
  color: var(--el-text-color-secondary);
  font-size: var(--el-font-size-small);
}
.preparation-character-import-preview { display: flex; flex-direction: column; gap: 12px; margin-top: 16px; }
.preparation-character-import-preview > div { display: flex; max-height: 120px; flex-wrap: wrap; gap: 8px; overflow-y: auto; }
.preparation-layout {
  display: grid;
  grid-template-columns: var(--preparation-sidebar-width) minmax(0, 1fr);
  grid-template-rows: minmax(0, 1fr);
  grid-template-areas: 'aside main';
  min-height: 0;
  flex: 1;
  padding: 16px var(--preparation-layout-gutter);
  gap: var(--preparation-layout-gutter);
}
.preparation-tree {
  min-width: 0;
  padding: 0;
  background: transparent;
}
.preparation-tree .material-library-panel,
.preparation-main {
  margin: 0;
  border: 1px solid var(--el-border-color-lighter);
  border-radius: var(--el-border-radius-round);
}
.preparation-tree .material-library-panel {
  padding: 0;
  gap: 0;
  overflow: hidden;
}
.preparation-tree-content {
  display: flex;
  flex: 1;
  min-height: 0;
  flex-direction: column;
  gap: 16px;
  padding: 16px;
}
.preparation-tree-heading { justify-content: space-between; gap: 8px; }
.preparation-tree-heading .material-sidebar-title { flex-shrink: 0; }
.preparation-tree-actions {
  display: flex;
  align-items: center;
  gap: 4px;
}
.preparation-delete-anchor { display: inline-flex; }
.preparation-tree-actions .el-button.is-text {
  --el-button-hover-text-color: var(--el-text-color-regular);
  --el-button-hover-bg-color: var(--el-fill-color-dark);
  --el-button-hover-border-color: transparent;
  --el-button-active-text-color: var(--el-text-color-regular);
  width: 24px;
  padding: 5px;
  border: 0;
  color: var(--el-button-text-color);
}
.preparation-create-unit-form .el-form-item {
  margin-bottom: 0;
}
.preparation-unit-row {
  height: 44px;
  font-size: var(--el-font-size-base);
}
.preparation-unit-row.skipped {
  opacity: 0.6;
}
.preparation-unit-row.active {
  background: var(--el-color-primary-light-9);
}
.preparation-unit-link {
  border: 0;
  background: none;
  color: inherit;
  display: flex;
  gap: 8px;
  align-items: center;
  font: inherit;
  min-width: 0;
  text-align: left;
  flex: 1;
  cursor: pointer;
  padding: 0;
  height: 100%;
}
.preparation-unit-link:disabled {
  color: var(--el-text-color-disabled);
  cursor: not-allowed;
}
.unit-number {
  flex: 0 0 5ch;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  font-variant-numeric: tabular-nums;
}
.preparation-unit-row.active .preparation-unit-link {
  color: var(--el-color-primary);
}
.unit-place {
  color: var(--el-text-color-secondary);
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  flex: 1;
}
.preparation-dot {
  width: 5px;
  height: 5px;
  background: var(--el-color-warning);
  border-radius: 50%;
  flex-shrink: 0;
}
.preparation-main {
  grid-area: main;
  min-width: 0;
  min-height: 0;
  overflow: auto;
  background: var(--el-fill-color);
}
.preparation-main.is-material-review {
  display: flex;
  flex-direction: column;
  overflow: hidden;
}
.is-material-review > .preparation-aliases {
  flex-shrink: 0;
}
.preparation-columns {
  display: grid;
  grid-template-columns: minmax(0, 7fr) minmax(0, 13fr);
  gap: 24px;
  align-items: start;
}
.preparation-review-columns {
  grid-template-rows: minmax(0, 1fr);
  align-items: stretch;
  flex: 1;
  min-height: 0;
  padding: 16px;
}
.preparation-review-columns.is-character {
  grid-template-columns: minmax(300px, 3fr) minmax(0, 7fr);
}
.preparation-review-columns > .preparation-script {
  display: flex;
  min-height: 0;
  flex-direction: column;
  margin-bottom: 0;
  overflow: hidden;
}
.preparation-script > :not(.preparation-unit-text) {
  flex-shrink: 0;
}
.preparation-unit-controls {
  width: min(100%, 158px);
  margin-bottom: 18px;
}
.preparation-unit-controls :deep(.el-input__inner) { text-align: center; }
.preparation-unit-controls :deep(.el-input__wrapper) { padding-inline: 4px; }
.preparation-unit-controls .el-button {
  pointer-events: auto;
  font-size: var(--el-font-size-base);
}
.preparation-dot.untranslated { background: var(--el-color-danger); }
.preparation-unit-text {
  flex: 1;
  min-height: 0;
}
.preparation-unit-text :deep(.el-textarea__inner) {
  height: 100%;
  min-height: 0 !important;
  font-size: var(--el-font-size-base);
  line-height: 1.5;
}
.preparation-review-columns > .preparation-material-content {
  display: flex;
  flex-direction: column;
  min-width: 0;
  min-height: 0;
  margin-bottom: 0;
}
.preparation-steps {
  flex-shrink: 0;
  padding-inline: 20%;
  border-radius: 0;
  font-size: var(--el-font-size-medium);
  background: var(--el-fill-color-light);
}
.preparation-steps :deep(.el-step.is-simple .el-step__head),
.preparation-steps :deep(.el-step.is-simple .el-step__icon) {
  font-size: inherit;
}
.preparation-steps :deep(.el-step.is-simple .el-step__icon) {
  width: auto;
  color: var(--el-text-color-secondary);
}
.preparation-steps :deep(.el-step.is-simple .el-step__icon-inner.el-icon) {
  font-size: 1.1em;
}
.preparation-steps :deep(.el-step.is-simple .el-step__title) {
  max-width: none;
  color: var(--el-text-color-regular);
  font-size: inherit;
  font-weight: normal;
  letter-spacing: 0.04em;
  white-space: nowrap;
}
.preparation-steps :deep(.el-step.is-simple[aria-current='step'] .el-step__icon),
.preparation-steps :deep(.el-step.is-simple[aria-current='step'] .el-step__title) {
  color: var(--el-text-color-primary);
}
.preparation-steps :deep(.el-step.is-simple[aria-current='step'] .el-step__title) {
  font-weight: 600;
}
.preparation-steps :deep(.el-step.is-simple .el-step__head.is-success .el-step__icon),
.preparation-steps :deep(.el-step.is-simple .el-step__title.is-success) {
  color: var(--el-color-success-dark-2);
}
.preparation-step-footer {
  flex-shrink: 0;
  padding: 0 16px 16px;
}
.preparation-step-actions {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: flex-end;
  gap: 8px 12px;
}
.preparation-step-actions > .el-button { margin: 0; }
.preparation-step-footer .preparation-clear { justify-self: start; }
.preparation-empty { flex: 1; }
.preparation-role-list {
  display: flex;
  flex-direction: column;
  gap: 10px;
  min-height: 0;
  overflow-y: auto;
}
.preparation-person-pane {
  container-type: inline-size;
  flex: 1;
  min-height: 0;
  overflow-y: auto;
}
.preparation-columns > div {
  min-width: 0;
}
.preparation-surface {
  background: transparent;
  border-radius: 0;
  padding: 0;
  margin-bottom: 18px;
  min-width: 0;
}
.preparation-surface h2 {
  font-size: 16px;
  margin: 0 0 16px;
}
.preparation-section-heading {
  display: flex;
  justify-content: space-between;
  align-items: center;
  gap: 12px;
  margin-bottom: 16px;
}
.preparation-section-heading h2 {
  margin: 0;
}
.organize-script { min-width: 3em; justify-content: flex-start; }
.preparation-heading-actions { justify-content: flex-start; gap: 12px; }
.preparation-scene-label { display: inline-flex; align-items: center; gap: 6px; }
.preparation-scene-warning { color: var(--el-color-warning); cursor: help; }
.preparation-role-row {
  display: flex;
  align-items: center;
  justify-content: flex-start;
  gap: 18px;
  padding: 12px;
  border: 0;
  flex-shrink: 0;
}
.preparation-person-card {
  display: flex;
  flex-direction: column;
  align-items: stretch;
  gap: 16px;
  padding: 16px;
}
.preparation-person-card:hover {
  background: var(--el-fill-color-extra-light);
}
.preparation-person-fields {
  --character-assignment-unit-bg: var(--el-fill-color-light);
  min-width: 0;
}
.preparation-scene-tabs,
.preparation-character-tabs {
  display: grid;
  grid-template-columns: repeat(6, minmax(0, 1fr));
  gap: 8px;
  margin-bottom: 22px;
}
.preparation-scene-tabs {
  grid-template-columns: repeat(4, minmax(0, 1fr));
}
.preparation-scene-meta {
  flex: none;
  margin-left: 4px;
  font-size: var(--el-font-size-small);
  color: var(--el-text-color-secondary);
}
@container (width < 790px) {
  .preparation-scene-tabs {
    grid-template-columns: repeat(auto-fill, minmax(min(190px, 100%), 1fr));
  }
  .preparation-character-tabs {
    grid-template-columns: repeat(auto-fill, minmax(min(140px, 100%), 1fr));
  }
}
.preparation-material-tab {
  position: relative;
}
.preparation-material-select {
  margin: 0;
  width: 100%;
  justify-content: flex-start;
  padding-inline: 10px;
  transition-property: color, background-color, border-color;
}
.preparation-material-add {
  --el-button-bg-color: transparent;
  --el-button-text-color: var(--el-text-color-regular);
  --el-button-border-color: var(--el-border-color-darker);
  border-style: dashed;
}
.preparation-material-select[aria-pressed="true"] {
  --el-button-hover-bg-color: var(--el-button-bg-color);
  --el-button-hover-border-color: var(--el-button-border-color);
  --el-button-hover-text-color: var(--el-button-text-color);
}
.preparation-material-tab:is(:hover, :has(:focus-visible)) .preparation-material-select {
  padding-inline-end: var(--material-actions-width, 54px);
}
.preparation-character-tabs {
  --material-actions-width: 78px;
}
.preparation-material-select > :deep(span) {
  min-width: 0;
  gap: 4px;
}
.preparation-material-actions {
  visibility: hidden;
  position: absolute;
  inset: 0 6px 0 auto;
  display: flex;
  align-items: center;
}
.preparation-material-tab:is(:hover, :has(:focus-visible)) .preparation-material-actions {
  visibility: visible;
}
.preparation-material-actions .el-button {
  margin: 0;
  color: var(--el-text-color-secondary);
}
.preparation-material-actions .el-button:hover {
  color: var(--el-color-primary);
}
.preparation-material-actions .el-button:last-of-type:hover {
  color: var(--el-color-danger);
}
.preparation-tab-icon {
  display: inline-grid;
  place-items: center;
  flex: 0 0 1.5em;
}
.preparation-tab-name {
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.preparation-shot-pane {
  display: grid;
  grid-template-columns: minmax(0, 1fr) minmax(0, 1fr);
  grid-template-rows: minmax(0, 1fr);
  gap: 18px;
  flex: 1;
  min-height: 0;
}
.preparation-shot-preview,
.preparation-shot-config {
  display: flex;
  flex-direction: column;
  min-width: 0;
  min-height: 0;
}
.preparation-shot-preview > .preparation-section-heading,
.preparation-shot-config > .preparation-section-heading { flex-shrink: 0; }
.preparation-shot-config .preparation-role-row { display: grid; grid-template-columns: minmax(0, 1fr) minmax(0, 1.25fr); gap: 12px; }
.preparation-shot-remove { margin-left: auto; }
.preparation-shot-config .el-select { width: 100%; min-width: 0; }
.preparation-shot-outfit :deep(.el-select__wrapper) { padding-inline: 8px; }
.preparation-shot-outfit.el-input-group--append :deep(.el-select__wrapper) {
  border-top-right-radius: 0;
  border-bottom-right-radius: 0;
}
.preparation-shot-outfit > .el-input-group__append {
  flex-shrink: 0;
  padding: 0;
}
.preparation-shot-outfit > .el-input-group__append.is-voice-only {
  background: var(--el-color-primary-light-9);
  color: var(--el-color-primary);
}
.preparation-shot-outfit .preparation-shot-voice-toggle.el-button {
  margin: 0;
  padding-inline: 10px;
  font-size: var(--el-font-size-small);
}
.preparation-shot-scene-name { white-space: nowrap; }
.preparation-shot-preview-list { display: flex; flex-direction: column; gap: 10px; min-height: 0; overflow-y: auto; }
.preparation-shot-preview-card {
  flex-shrink: 0;
  min-width: 0;
  flex-direction: column;
  align-items: stretch;
  gap: 8px;
  height: calc(6em + 56px);
  color: var(--el-text-color-regular);
  font: inherit;
  font-size: var(--el-font-size-base);
  text-align: left;
  cursor: pointer;
}
.preparation-shot-preview-card:hover { background: var(--el-fill-color); }
.preparation-shot-preview-card.selected { background: var(--el-color-primary-light-9); }
.preparation-shot-preview-head { display: flex; height: 24px; flex-shrink: 0; align-items: center; gap: 8px; white-space: nowrap; }
.preparation-shot-preview-number { padding: 0; border: 0; background: none; color: var(--el-color-primary); font: inherit; font-family: var(--font-mono); font-weight: 600; cursor: pointer; }
.preparation-shot-preview-number::after { content: ''; position: absolute; inset: 0; }
.preparation-shot-preview-head .el-dropdown { position: relative; }
.preparation-shot-preview-meta { display: flex; min-width: 0; margin-inline-start: auto; align-items: center; gap: 6px; }
.preparation-shot-preview-stat { overflow: hidden; color: var(--el-text-color-primary); font-weight: 600; text-overflow: ellipsis; }
.preparation-shot-duration-warning { color: var(--el-color-warning); }
.preparation-shot-preview-content { display: -webkit-box; height: 6em; flex-shrink: 0; overflow: hidden; -webkit-box-orient: vertical; -webkit-line-clamp: 4; line-height: 1.5; white-space: pre-wrap; overflow-wrap: anywhere; }
.preparation-shot-preview-remark { display: block; }
.preparation-shot-preview-card .secondary { font-size: inherit; }
.preparation-aliases {
  border-radius: 12px;
  background: var(--el-color-warning-light-9);
  padding: 16px;
  margin: 16px 16px 4px;
}
.preparation-aliases > div {
  display: flex;
  gap: 12px;
  align-items: center;
  margin-top: 10px;
}
.preparation-aliases .el-select {
  width: 200px;
}
.preparation-outfit-editor {
  padding: 18px;
  border-radius: 16px;
  background: var(--el-fill-color-light);
  margin-bottom: 14px;
}
@media (max-width: 1100px) {
  .preparation-columns {
    grid-template-columns: minmax(0, 1fr) 250px;
  }
  .preparation-role-row {
    flex-wrap: wrap;
  }
}
@media (max-width: 800px) {
  .preparation-workspace { --preparation-sidebar-width: 150px; }
  .preparation-header-menu { gap: 8px; }
  .preparation-header-menu .el-button { padding-inline: 4px; }
  .preparation-steps { font-size: var(--el-font-size-base); }
  .preparation-shot-pane { grid-template-columns: minmax(0, 1fr); grid-template-rows: none; overflow-y: auto; }
  .preparation-shot-preview,
  .preparation-shot-config { min-height: 260px; }
  .preparation-main.is-material-review {
    overflow: auto;
  }
  .preparation-review-columns {
    display: flex;
    flex: none;
    flex-direction: column;
  }
  .preparation-script,
  .preparation-material-content {
    height: 560px;
    flex-shrink: 0;
  }
  .preparation-step-footer { display: flex; flex-wrap: wrap; }
  .preparation-step-actions { flex: 1; }
  .preparation-columns {
    grid-template-columns: 1fr;
  }
  .preparation-aliases > div {
    flex-wrap: wrap;
  }
}
@media (max-width: 680px) {
  .preparation-projectbar {
    height: auto;
    min-height: 68px;
    padding-block: 6px;
  }
  .preparation-header-main { grid-template-columns: minmax(0, 1fr) auto; }
  .preparation-header-menu {
    grid-column: 1 / -1;
    grid-row: 2;
    flex-wrap: wrap;
    justify-content: center;
  }
  .preparation-exit-button { grid-column: 2; grid-row: 1; }
}
@media (max-width: 520px) {
  .preparation-steps { padding-inline: 12px; }
}
</style>
