<template>
  <el-config-provider>
    <div class="app-shell" :inert="isReplacing" :style="shotAppearanceVariables">
      <svg class="header-icon-definitions" width="0" height="0" focusable="false" aria-hidden="true">
        <defs>
          <linearGradient id="workbench-header-gradient" gradientUnits="userSpaceOnUse" x1="0" y1="0" x2="48" y2="0">
            <stop offset="0%" stop-color="var(--header-icon-gradient-start)" />
            <stop offset="55.29%" stop-color="var(--header-icon-gradient-middle)" />
            <stop offset="100%" stop-color="var(--header-icon-gradient-end)" />
          </linearGradient>
        </defs>
      </svg>
      <el-alert v-if="saveError" class="storage-save-error" type="error" :closable="false" show-icon title="更改尚未保存">
        <div>{{ saveError }}</div>
        <el-button size="small" @click="saveNow">重试保存</el-button>
        <el-button size="small" @click="exportAllEpisodes">导出备份</el-button>
      </el-alert>
      <input ref="fileInputRef" class="file-input" type="file" accept="application/json,.json" @change="importBackup" />

      <div class="workspace">
        <header v-if="workspaceView !== 'preparation'" class="workspace-header" :class="{ 'is-library': workspaceView === 'library' }">
          <div class="workspace-header-left">
            <WorkspaceBrand :pending-results="pendingResults" />
            <nav v-if="workspaceView === 'editor' && activeEpisode" class="stage-page-title" aria-label="剧集导航">
              <el-button class="workspace-back-button" :icon="HomeBackIcon" aria-label="返回主页" title="返回主页" @click="returnToLibrary" />
              <el-dropdown class="stage-group-switch" trigger="click" popper-class="stage-title-switch-dropdown" @command="switchActiveEpisodeGroup">
                <button class="stage-title-switch-trigger" type="button" title="切换剧本" aria-label="切换剧本">
                  <span>{{ getEpisodeGroupTitle(activeEpisode.groupId) }}</span>
                </button>
                <template #dropdown>
                  <el-dropdown-menu>
                    <el-dropdown-item
                      v-for="group in sortedEpisodeGroups"
                      :key="group.id"
                      :command="group.id"
                      :disabled="group.id === activeEpisode.groupId || !hasEpisodesInGroup(group.id)"
                    >
                      <span class="stage-title-switch-option">{{ group.title }}<small v-if="!hasEpisodesInGroup(group.id)">无单集</small></span>
                      <el-icon v-if="group.id === activeEpisode.groupId" class="stage-title-switch-check"><Check /></el-icon>
                    </el-dropdown-item>
                  </el-dropdown-menu>
                </template>
              </el-dropdown>
              <button class="stage-title-switch-trigger stage-episode-nav" type="button" title="上一集" aria-label="上一集" :disabled="!relativeEpisodes.previous" @click="switchRelativeEpisode(-1)"><el-icon><GoStart /></el-icon></button>
              <el-badge class="episode-unfinished-badge completion-indicator" type="danger" :value="currentEpisodeUnfinishedCount"
                :hidden="!currentEpisodeUnfinishedCount" :show-zero="false"
                badge-class="episode-badge-action">
                <el-dropdown ref="episodeSwitchDropdownRef" trigger="click" :hide-on-click="false" popper-class="episode-switch-dropdown" @command="switchActiveEpisode" @visible-change="handleEpisodeSwitchVisibleChange">
                  <button class="stage-title-switch-trigger" type="button" title="切换集数" aria-label="切换集数"
                    :aria-description="currentEpisodeUnfinishedCount ? `${currentEpisodeUnfinishedCount} 条分镜未完成` : undefined">
                    <span>{{ activeEpisode.title }}{{ fullyLinkedEpisodes.has(activeEpisode.id) ? ' · 衔接中' : '' }}</span>
                  </button>
                  <template #dropdown>
                    <div class="episode-switch-panel">
                      <div class="episode-manager-list">
                        <el-dropdown-menu>
                          <el-dropdown-item v-for="episode in activeGroupEpisodes" :key="episode.id" :command="episode.id" class="episode-manager-row" :class="{ active: episode.id === activeEpisode.id }">
                            <div v-if="editingEpisodeId === episode.id" class="rename-inline" data-rename-kind="episode" :data-rename-id="episode.id" @click.stop @keydown.stop>
                              <el-input v-model="editingEpisodeNumber" inputmode="numeric" aria-label="集号" :formatter="filterEpisodeNumberInput" :parser="filterEpisodeNumberInput" @keyup.enter="finishEpisodeRename(episode)" />
                              <el-button :icon="Check" type="success" aria-label="确认命名" @click="finishEpisodeRename(episode)" />
                              <el-button :icon="Close" type="danger" aria-label="取消命名" @click="cancelEpisodeRename(episode)" />
                            </div>
                            <template v-else>
                              <span class="stage-title-switch-option">
                                <span>{{ episode.title }} <UiEmoji v-if="isEpisodeAutoStarred(episode)" emoji="⭐️" label="星标" />{{ fullyLinkedEpisodes.has(episode.id) ? ' · 衔接中' : '' }}</span>
                              </span>
                              <el-icon v-if="episode.id === activeEpisode.id" class="stage-title-switch-check"><Check /></el-icon>
                              <el-badge v-if="episodeShotCounts.has(episode.id)" class="episode-unfinished-badge"
                                :value="episodeShotCounts.get(episode.id)?.unfinished || episodeShotCounts.get(episode.id)?.shots.length"
                                :type="episodeShotCounts.get(episode.id)?.unfinished ? 'danger' : 'success'"
                                badge-class="episode-badge-action"
                                :title="episodeShotCounts.get(episode.id)?.unfinished ? '标记全部分镜为已完成' : '标记全部分镜为未完成'"
                                @click="setEpisodeBadgeCompletion($event, episode.id, episodeShotCounts.get(episode.id)?.unfinished ? 'complete' : 'incomplete')">
                                <template #content="{ value }">
                                  <button type="button" :aria-label="`标记${episode.title}全部分镜为${episodeShotCounts.get(episode.id)?.unfinished ? '已完成' : '未完成'}`"
                                    @keydown.enter.stop @keydown.space.stop>{{ value }}</button>
                                </template>
                              </el-badge>
                              <el-dropdown trigger="click" popper-class="episode-switch-actions" @command="handleEpisodeCommand($event, episode)" @click.stop>
                                <el-button class="sidebar-row-action-button" :icon="MoreFilled" text aria-label="更多单集操作" @click.stop />
                                <template #dropdown><el-dropdown-menu>
                                  <el-dropdown-item command="summary" :icon="DataAnalysis">数据</el-dropdown-item>
                                  <el-dropdown-item command="edit" :icon="WriteIcon">命名</el-dropdown-item>
                                  <el-dropdown-item command="delete" :icon="Delete">删除</el-dropdown-item>
                                </el-dropdown-menu></template>
                              </el-dropdown>
                            </template>
                          </el-dropdown-item>
                        </el-dropdown-menu>
                      </div>
                    </div>
                  </template>
                </el-dropdown>
                <template #content="{ value }">
                  <button type="button" title="标记本集全部分镜为已完成" aria-label="标记本集全部分镜为已完成"
                    @click="setEpisodeBadgeCompletion($event, activeEpisode.id, 'complete')">{{ value }}</button>
                </template>
              </el-badge>
              <button class="stage-title-switch-trigger stage-episode-nav" type="button" title="下一集" aria-label="下一集" :disabled="!relativeEpisodes.next" @click="switchRelativeEpisode(1)"><el-icon><GoEnd /></el-icon></button>
            </nav>
          </div>
          <nav v-if="workspaceView === 'library'" class="project-section-menu workbench-menu workbench-switch-menu" aria-label="项目分类">
            <el-button v-for="section in projectSections" :key="section.id" size="large" text :icon="projectSection === section.id ? section.filledIcon : section.icon" :aria-pressed="projectSection === section.id" @click="selectProjectSection(section.id)">{{ section.title }}</el-button>
          </nav>
          <nav v-else-if="workspaceView === 'editor' && activeEpisode" class="stage-header workbench-menu" aria-label="工作区菜单">
            <el-button :icon="Notebook" size="large" text @click="openGroupSummary(activeEpisode.groupId)">数据</el-button>
            <el-button :icon="ScriptAnalysisIcon" size="large" text @click="openPreparation">剧本</el-button>
            <el-dropdown class="dialogue-episode-dropdown" trigger="hover" @command="openDialogueDialog">
              <el-button :icon="DialogueTabIcon" size="large" text @click="openDialogueDialog(activeEpisode)">台词</el-button>
              <template #dropdown>
                <el-dropdown-menu>
                  <el-dropdown-item v-for="episode in activeGroupEpisodes" :key="episode.id" :command="episode">{{ episode.title }}</el-dropdown-item>
                </el-dropdown-menu>
              </template>
            </el-dropdown>
          </nav>
          <div class="brand-tools" role="group" aria-label="积分与设置">
            <el-tooltip :content="String(remainingPoints)" placement="bottom">
              <el-button class="header-points-button" :icon="PointBalanceIcon" text aria-label="积分记录" @click="openPointLedger">{{ remainingPointsLabel }}</el-button>
            </el-tooltip>
            <el-divider direction="vertical" />
            <el-button class="theme-switch" :icon="isDarkMode ? Moon : Sunny" text circle :title="isDarkMode ? '切换浅色模式' : '切换深色模式'" :aria-label="isDarkMode ? '切换浅色模式' : '切换深色模式'" @click="setDarkMode(!isDarkMode)" />
            <el-button
              class="global-config-icon"
              :icon="Setting"
              circle
              title="全局配置"
              aria-label="全局配置"
              @click="openGlobalDialog"
            />
          </div>
        </header>

        <main v-if="workspaceView === 'library'" ref="projectLibraryRef" class="project-library" aria-label="剧本管理" @scroll="rememberProjectScroll">
          <div class="project-library-content">
            <div class="project-library-toolbar">
              <h2>{{ projectSearchKeyword ? '搜索结果' : projectSections.find(section => section.id === projectSection)?.title }}</h2>
              <div class="project-library-tools">
                <el-tooltip content="从云端下载" placement="bottom"><el-button :icon="Download" text circle aria-label="从云端下载" :loading="webDavAction === 'download'" :disabled="Boolean(webDavAction)" @click="requestWebDavTransfer('download')" /></el-tooltip>
                <el-tooltip content="上传到云端" placement="bottom"><el-button :icon="Upload" text circle aria-label="上传到云端" :loading="webDavAction === 'upload'" :disabled="Boolean(webDavAction)" @click="requestWebDavTransfer('upload')" /></el-tooltip>
                <el-input v-model="projectSearch" class="project-search-input" :prefix-icon="Search" clearable placeholder="搜索项目" aria-label="搜索项目" />
              </div>
            </div>
            <div class="project-grid">
              <template v-if="projectSection === 'projects' && !projectSearchKeyword">
                <form v-if="namingEpisodeGroup" v-click-outside="() => cancelEpisodeGroupName()" class="project-card project-create-card project-create-form"
                  @submit.prevent="addEpisodeGroup" @keydown.esc.stop.prevent="cancelEpisodeGroupName(true)">
                  <el-input ref="episodeGroupNameInput" v-model="episodeGroupNameDraft" placeholder="输入剧名简称" aria-label="剧名简称">
                    <template #append>
                      <el-button :icon="Check" native-type="submit" :disabled="!episodeGroupNameDraft.trim()" aria-label="确认新建剧集" title="确认新建剧集" />
                    </template>
                  </el-input>
                </form>
                <button v-else ref="createEpisodeGroupButton" class="project-card project-create-card" type="button" @click="startEpisodeGroupName">
                  <el-icon><AddIcon /></el-icon><span>新建剧集</span>
                </button>
              </template>
              <template v-for="(card, index) in projectCards" :key="card.id">
                <h2 v-if="projectSection === 'projects' && card.group.archived && !projectCards[index - 1]?.group.archived" class="project-grid-section-title">归档</h2>
              <article class="project-card" :data-project-id="card.id" role="button" tabindex="0" :aria-label="`进入${card.title}`" @click="openProjectCard(card, $event)" @keydown.enter.self="openProjectCard(card, $event)" @keydown.space.self.prevent="openProjectCard(card, $event)">
                <span v-if="card.group.results.playCount >= 2000" class="project-card-medal" :class="{ 'is-warning': card.group.results.playCount < 20000 }">
                  <GroupPlayMedal class="episode-star" :play-count="card.group.results.playCount" />
                </span>
                <header class="project-card-header">
                  <div class="project-card-date">{{ card.dateRange }}</div>
                  <div class="project-card-title" :class="{ 'has-full-name': card.fullName }" :title="[card.title, card.fullName].filter(Boolean).join(' · ')">
                    <h3>{{ card.title }}</h3>
                    <template v-if="card.fullName">
                      <el-button class="project-full-name-copy" :icon="CopyDocument" text size="small" title="复制全称" aria-label="复制全称" @click.stop="copyProjectFullName(card.fullName)" />
                      <div class="project-card-full-name">{{ card.fullName }}</div>
                    </template>
                  </div>
                </header>
                <div class="project-card-body">
                  <p class="project-original-summary"><el-tooltip :disabled="!card.contacts.length" placement="left">
                    <template #content><div v-for="contact in card.contacts" :key="contact">{{ contact }}</div></template>
                    <span class="project-summary-label">{{ card.episodes.length ? `原始 ${card.episodes.length}集：` : '原始：' }}</span>
                  </el-tooltip>{{ card.originalNumbers || '无' }}</p>
                  <p class="project-split-summary"><span class="project-summary-label">{{ card.splitCount ? `拆分 ${card.splitCount}集：` : '拆分：' }}</span>{{ card.splitNumbers || '无' }}</p>
                </div>
                <footer class="project-card-footer" @click.stop>
                  <div><span>整剧成本</span><strong>{{ card.totalCost }}</strong></div>
                  <div><span>平均单集</span><strong>{{ card.averageEpisodeCost }}</strong></div>
                  <div class="project-card-actions">
                    <el-button class="sidebar-row-action-button" :icon="DataLine" text title="数据" aria-label="数据"
                      @click.stop="openGroupSummary(card.group.id)" />
                    <el-dropdown trigger="click" popper-class="project-card-dropdown" @command="handleGroupCommand($event, card.group)">
                      <el-button class="sidebar-row-action-button" :icon="MoreOneIcon" text aria-label="更多操作" @click.stop />
                      <template #dropdown>
                        <el-dropdown-menu>
                          <el-dropdown-item command="archive" :icon="ArchiveFolder">{{ card.group.archived ? '取消归档' : '归档' }}</el-dropdown-item>
                          <el-dropdown-item command="delete" :icon="Delete">删除</el-dropdown-item>
                        </el-dropdown-menu>
                      </template>
                    </el-dropdown>
                  </div>
                </footer>
              </article>
              </template>
            </div>
            <el-empty v-if="!projectCards.length && (projectSearchKeyword || projectSection !== 'projects')" :description="projectSearchKeyword ? '未找到匹配的剧集' : '暂无历史项目'" />
          </div>
        </main>

        <ScriptPreparationWorkspace v-else-if="workspaceView === 'preparation' && preparationGroup?.preparation"
          v-model="preparationBatch" :state="state" :group-id="preparationGroup.id" :group-title="preparationGroup.title"
          :applied-episode="preparationEpisode" :applied-characters="preparationGroup.characters ?? preparationEpisode?.characters ?? []" :saving="preparationSaving"
          @close="leavePreparation" @apply="applyPreparation" @add-material="openPreparationMaterialAdd" @edit-character="openPreparationCharacterEdit" @edit-scene="openPreparationSceneEdit">
          <template #brand><WorkspaceBrand :pending-results="pendingResults" /></template>
        </ScriptPreparationWorkspace>
        <div v-else class="workspace-body">
        <aside class="sidebar">
          <el-tabs v-model="workspaceSidebarTab" class="panel episode-panel material-library-panel workspace-sidebar-tabs" aria-label="工作区侧栏">
            <el-tab-pane label="素材库" name="materials">
              <div class="material-library-search-row">
                <el-input v-model="materialLibrarySearch" :prefix-icon="Search" clearable placeholder="搜索素材" aria-label="搜索素材库" />
                <span>
                  <el-dropdown trigger="click" @command="openMaterialAddDialog($event, materialLibraryEpisode ?? activeEpisode)">
                    <el-button :icon="AddIcon" text aria-label="新增素材" />
                    <template #dropdown><el-dropdown-menu @click.stop>
                      <el-dropdown-item command="scenes">添加场景</el-dropdown-item>
                      <el-dropdown-item command="characters">添加角色</el-dropdown-item>
                    </el-dropdown-menu></template>
                  </el-dropdown>
                </span>
              </div>
              <div class="material-library-filters" role="group" aria-label="素材筛选">
                <el-dropdown trigger="click" placement="bottom-start" :max-height="320" @command="materialLibraryEpisodeId = $event">
                  <el-button text size="small" class="material-library-filter material-episode-filter" :aria-label="`筛选分集：${materialLibraryEpisode?.title ?? '全集'}`">
                    <span class="material-episode-filter-label">{{ materialLibraryEpisode?.title ?? '全集' }}</span><el-icon><ArrowDown /></el-icon>
                  </el-button>
                  <template #dropdown>
                    <el-dropdown-menu>
                      <el-dropdown-item class="single-choice-option" command="" :disabled="!materialLibraryEpisode">全集</el-dropdown-item>
                      <el-dropdown-item v-for="episode in activeGroupEpisodes" :key="episode.id" class="single-choice-option"
                        :command="episode.id" :disabled="materialLibraryEpisode?.id === episode.id">{{ episode.title }}</el-dropdown-item>
                    </el-dropdown-menu>
                  </template>
                </el-dropdown>
                <el-dropdown trigger="click" placement="bottom-start" @command="materialLibraryType = $event">
                  <el-button text size="small" class="material-library-filter" :aria-label="`筛选素材类型：${materialLibraryTypeLabel}`">
                    {{ materialLibraryTypeLabel }}<el-icon><ArrowDown /></el-icon>
                  </el-button>
                  <template #dropdown>
                    <el-dropdown-menu>
                      <el-dropdown-item class="single-choice-option" command="all" :disabled="materialLibraryType === 'all'">全部</el-dropdown-item>
                      <el-dropdown-item v-for="type in materialLibraryTypes" :key="type.id" class="single-choice-option"
                        :command="type.id" :disabled="materialLibraryType === type.id">{{ type.title }}</el-dropdown-item>
                    </el-dropdown-menu>
                  </template>
                </el-dropdown>
              </div>
              <el-scrollbar :key="`${materialLibraryEpisode?.id ?? activeEpisode?.groupId}:${materialLibraryType}`" class="material-management-scrollbar">
                <section v-for="section in materialLibrarySections" :key="section.id" class="material-library-section" :aria-label="section.title">
                  <h3 v-if="materialLibrarySections.length > 1" class="material-library-section-title"><UiEmoji :emoji="section.emoji" />{{ section.title }}</h3>
                  <div class="material-library-cards">
                    <template v-if="section.id === 'scenes'">
                      <MaterialCard v-for="item in materialLibraryCards.scenes" :key="sceneAssetKey(item)" class="material-scene-card"
                        :name="item.name" :label="`${sceneAssetLabel(item)}场景素材`"
                        :description="[item.time, item.space === '无' ? '' : item.space].filter(Boolean).join('·')"
                        :shot-numbers="[...item.shots.values()]">
                        <template #actions>
                          <el-button class="sidebar-row-action-button" :icon="WriteIcon" text size="small" aria-label="修改场景素材" :title="!materialLibraryEpisode ? `修改${item.episode.title}的场景素材` : undefined" @click="openMaterialEditDialog('scenes', sceneAssetKey(item), item.episode)" />
                          <el-popconfirm :title="!materialLibraryEpisode ? `确认删除${item.episode.title}的这条场景素材？` : '确认删除这条场景素材？'" confirm-button-text="删除" cancel-button-text="取消" @confirm="removeMaterial('scenes', sceneAssetKey(item), item.episode)">
                            <template #reference><el-button class="sidebar-row-action-button" :icon="Delete" text size="small" aria-label="删除场景素材" /></template>
                          </el-popconfirm>
                        </template>
                      </MaterialCard>
                    </template>
                    <template v-else-if="section.id === 'characters'">
                      <MaterialCard v-for="item in materialLibraryCards.characters" :key="item.id" class="material-character-card"
                        :name="item.name" :label="`${item.name}角色素材`"
                        :shot-numbers="[...item.shots.values()]" :outfit-names="item.outfitNames"
                        :references="item.referenceBlocks" @copy="copyMaterialReferenceName">
                        <template #description><CharacterTypeMenu :character="assetsFor(state, item.episode).find(asset => asset.id === item.id)!" hide-emoji /></template>
                        <template #actions>
                          <el-button class="sidebar-row-action-button" :icon="WriteIcon" text size="small" :aria-label="`修改角色${item.name}`" @click="openMaterialEditDialog('characters', item.name, item.episode)" />
                          <el-popconfirm title="确认删除此角色及本剧分镜中的角色配置？" confirm-button-text="删除" cancel-button-text="取消" @confirm="removeMaterial('characters', item.name, item.episode)">
                            <template #reference><el-button class="sidebar-row-action-button" :icon="Delete" text size="small" :aria-label="`删除角色${item.name}`" /></template>
                          </el-popconfirm>
                        </template>
                      </MaterialCard>
                    </template>
                    <template v-else>
                      <MaterialCard v-for="item in materialLibraryCards.props" :key="item.referenceBlocks[0].name" class="material-custom-card"
                        :name="item.name" :label="`${item.name}道具素材`" description="引用"
                        :shot-numbers="[...item.shots.values()]" />
                    </template>
                  </div>
                </section>
                <div v-if="!materialLibrarySections.length" class="material-management-empty">未找到素材</div>
              </el-scrollbar>
            </el-tab-pane>
            <el-tab-pane label="剧本原文" name="original-script" lazy>
              <textarea :key="activeEpisode?.id" :value="activeEpisode?.scriptText ?? ''" class="workspace-original-script"
                aria-label="剧本原文" placeholder="本集暂无剧本原文" readonly />
            </el-tab-pane>
          </el-tabs>
        </aside>

        <main v-if="activeEpisode" class="main-stage">
          <section ref="shotListRef" class="shot-list" @focusin="rememberFocusedShot">
            <article
              v-for="{ shot, episode, index, order } in displayedShotCards"
              :key="shot.id"
              :id="shotRowElementId(shot.id)"
              :data-shot-id="shot.id"
              class="shot-row"
              :class="{
                'is-complete': shot.status === 'complete',
                'is-collapsed': isShotCollapsed(shot),
                'is-viewport-placeholder': !isShotMounted(shot.id),
                'is-even-unit': normalizeShotUnitNumber(shot.unitNumber) % 2 === 0,
                'is-same-unit-as-previous':
                  index > 0 &&
                  normalizeShotUnitNumber(episode.shots[index - 1].unitNumber) ===
                    normalizeShotUnitNumber(shot.unitNumber),
              }"
              @dblclick="copyPromptFromShotBlank($event, shot)"
            >
              <div class="shot-meta">
                <div class="shot-index-area">
                  <span
                    class="shot-index"
                    @dblclick.stop.prevent="copyShotNumber(shot)"
                  >
                    <span class="shot-order">{{ order }}</span>
                    <span class="shot-number">{{ formatShotNumber(episode, index) }}{{ linkedCurrentShotIds.has(shot.id) ? '（衔接中）' : '' }}</span>
                  </span>
                </div>
                <div v-if="isShotMounted(shot.id)" class="shot-tools">
                  <el-button class="shot-completion-button" :icon="CheckCorrectIcon" type="primary" size="small" text :bg="shot.status === 'complete'"
                    :aria-pressed="shot.status === 'complete'"
                    :title="`${shot.status === 'complete' ? '标记为未完成' : '标记为完成'}；右键应用到本集及衔接分镜`"
                    :aria-label="shot.status === 'complete' ? '标记为未完成' : '标记为完成'"
                    @click="shot.status = shot.status === 'complete' ? 'incomplete' : 'complete'"
                    @contextmenu.prevent.stop="toggleDisplayedShotCompletion(shot)" />
                  <el-button
                    class="shot-review-button"
                    :icon="Star"
                    text
                    type="primary"
                    :bg="isShotReviewed(shot)"
                    size="small"
                    :title="isShotReviewed(shot) ? '编辑评分' : '填写评分'"
                    :aria-label="isShotReviewed(shot) ? '编辑评分' : '填写评分'"
                    @click="openReviewDialog(shot)"
                  />
                  <el-popconfirm title="确认删除这条分镜？" @confirm="deleteShot(shot.id)">
                    <template #actions="{ confirm }">
                      <el-button size="small" type="danger" @click="confirm($event)">删除</el-button>
                    </template>
                    <template #reference>
                      <el-button :icon="Delete" text type="primary" size="small" title="删除分镜" aria-label="删除分镜" />
                    </template>
                  </el-popconfirm>
                </div>
              </div>

              <div v-if="isShotMounted(shot.id) && !isShotCollapsed(shot)" class="shot-grid">
                <section class="shot-cell script-cell">
                  <div class="cell-title script-title">
                    <div class="script-title-main">
                      <span class="script-title-label">分镜详情</span>
                      <el-button
                        class="title-copy-button"
                        :icon="CopyDocument"
                        text
                        type="primary"
                        title="复制分镜详情"
                        aria-label="复制分镜详情"
                        @click="copyShotDetail(shot)"
                      />
                      <div class="script-title-actions">
                        <el-button class="title-copy-button" :icon="Search" text type="primary" title="识别角色" aria-label="识别角色" @click="detectShotCharacters(shot)" />
                        <el-button
                          type="primary"
                          text
                          :bg="shot.firstFrameMode"
                          :title="`${shot.firstFrameMode ? '关闭首帧' : '开启首帧'}；右键应用到本集全部分镜`"
                          :aria-label="shot.firstFrameMode ? '关闭首帧' : '开启首帧'"
                          @click="shot.firstFrameMode = !shot.firstFrameMode"
                          @contextmenu.prevent.stop="toggleEpisodeFirstFrameModeFromShot(shot)"
                        >首帧</el-button>
                      </div>
                    </div>
                    <div class="script-title-stats" role="group" aria-label="分镜时长">
                      <el-button class="shot-precision-toggle" :icon="PrecisionTimingIcon" text
                        aria-label="生成时间块" title="生成时间块；右键清空"
                        @click="requestShotTimeGeneration(shot, $event)"
                        @contextmenu.prevent.stop="clearShotTimeBlocks(shot, $event)" />
                      <el-divider direction="vertical" />
                      <el-tooltip placement="top" popper-class="timing-summary-tooltip">
                        <template #content>
                          <div class="timing-summary-lines">
                            <span v-if="shotTimingAnalysis(shot).settingSeconds !== null">输出时长/推荐时长</span>
                            <span v-if="(shotTimingAnalysis(shot).settingSeconds ?? 0) > 30">输出时长按比例压缩至 30 秒</span>
                            <span>台词发音 {{ formatTimingShare(shotTimingAnalysis(shot).dialogueArticulationSeconds, shotTimingAnalysis(shot).totalSeconds) }}</span>
                            <span>标点停顿 {{ formatTimingShare(shotTimingAnalysis(shot).punctuationSeconds, shotTimingAnalysis(shot).totalSeconds) }}</span>
                            <span>异步动作 {{ formatTimingShare(shotTimingAnalysis(shot).asyncActionSeconds, shotTimingAnalysis(shot).totalSeconds) }}</span>
                            <span>同步动作 {{ shotTimingAnalysis(shot).synchronousActionCount }} 段 · 0 秒</span>
                            <span v-if="shot.firstFrameMode">首帧 {{ formatTimingSeconds(FIRST_FRAME_SECONDS) }}</span>
                          </div>
                        </template>
                        <el-dropdown trigger="click" @command="shot.thirtySecondMode = $event === 'SD2.5'" @dblclick.stop>
                          <el-button
                            class="shot-mode-trigger"
                            :type="shotDurationState(shot).warn ? 'danger' : 'default'"
                            text
                            :aria-label="`切换分镜模式，当前 ${shot.thirtySecondMode ? 'SD2.5' : 'SD2.0'}`"
                            title="点击切换模式；右键应用到本集全部分镜"
                            @contextmenu.prevent.stop="toggleEpisodeThirtySecondModeFromShot(shot)"
                          >
                            {{ shotTimingTitleStats(shot) }}
                          </el-button>
                          <template #dropdown>
                            <el-dropdown-menu>
                              <el-dropdown-item class="single-choice-option" command="SD2.0" :disabled="!shot.thirtySecondMode">SD2.0</el-dropdown-item>
                              <el-dropdown-item class="single-choice-option" command="SD2.5" :disabled="shot.thirtySecondMode">SD2.5</el-dropdown-item>
                            </el-dropdown-menu>
                          </template>
                        </el-dropdown>
                      </el-tooltip>
                    </div>
                  </div>
                  <div class="script-editor-layout">
                    <div class="script-input-wrap">
                      <div v-if="connectedPreviousText(shot, index)" class="script-context-line is-previous" aria-readonly="true">
                        <span class="script-context-text">{{ connectedPreviousText(shot, index) }}</span>
                      </div>
                      <div class="script-textarea-stack">
                        <ShotTextEditor
                          ref="shotTextEditors"
                          :history-key="shot"
                          :model-value="shot.text"
                          :characters="shotDisplay(shot).characters.value"
                          :timing-segments="shot.timingSegments"
                          :timing-character-names="timingCharacterNames(shot)"
                          :first-frame-mode="shot.firstFrameMode"
                          :inline-blocks="shot.inlineBlocks ?? emptyShotBlocks"
                          :precision-timing="shot.precisionTiming"
                          :shot-presets="state.globalConfig.shotPresets"
                          :reference-choices="shotDisplay(shot).referenceChoices"
                          @update-content="(text, blocks, durations, timings) => updateShotContent(shot, text, blocks, durations, timings)"
                        />
                      </div>
                      <div v-if="connectedNextText(shot, index)" class="script-context-line is-next" aria-readonly="true">
                        <span class="script-context-text">{{ connectedNextText(shot, index) }}</span>
                      </div>
                    </div>
                    <el-slider
                      class="shot-connection-slider"
                      :model-value="shotConnectionValue(shot, index)"
                      :min="-12"
                      :max="12"
                      :step="1"
                      range
                      vertical
                      height="100%"
                      :show-stops="false"
                      :marks="shotConnectionMarks"
                      size="small"
                      :disabled="episode.shots.length === 1"
                      :format-tooltip="formatShotConnectionTooltip"
                      aria-label="承上启下截取标点数，上滑块承上，下滑块启下"
                      @update:model-value="updateShotConnectionValue(shot, index, $event)"
                    />
                  </div>
                </section>

                <section class="shot-cell config-cell">
                  <div class="config-group character-config-group">
                    <div class="config-heading character-heading">
                      <div class="character-heading-title">
                        <span>分镜素材</span>
                        <el-button
                          class="title-copy-button"
                          :icon="CopyDocument"
                          text
                          type="primary"
                          title="复制角色配置"
                          aria-label="复制角色配置"
                          :disabled="!composeCharacterSettings(shot, assetsFor(state, episode))"
                          @click="copyCharacterSettings(shot)"
                        />
                        <ShotOverwriteMenu scene-option :disabled="!shot.characters.length && !hasConfiguredScenes(shot) && !shot.usePositionReference" :options="expanded => materialOverwriteTargets(shot, expanded).map(item => ({ value: item.shot.id, label: `${formatShotNumber(item.episode, item.index)} · ${item.shot.characters.length} 人${item.adjacentLabel ? ` · ${item.adjacentLabel}` : ''}`, disabled: item.shot.id === shot.id, divided: item.divided }))" @confirm="(ids, includeScenes) => overwriteShotMaterials(shot, ids, includeScenes)">
                          <el-button class="title-copy-button" :icon="OverwriteIcon" text type="primary" :disabled="!shot.characters.length && !hasConfiguredScenes(shot) && !shot.usePositionReference" title="覆盖素材配置" aria-label="覆盖素材配置" />
                        </ShotOverwriteMenu>
                      </div>
                      <div class="character-heading-actions">
                        <CharacterAddMenu :assets="availableCharacterAssets(shot)" :unit="{ episodeId: episode.id, unitNumber: shot.unitNumber }"
                          :boundary-units="neighboringBoundaryUnits(state, episode, shot.unitNumber).map(({ episode, unitNumber }) => ({ episodeId: episode.id, unitNumber }))"
                          :nearby-episode-ids="nearbyCharacterEpisodeIds(episode)" @select="addCharacterToShot(shot, $event)">
                          <el-button class="title-copy-button" :icon="User" text type="primary" title="选择角色" aria-label="选择角色" />
                        </CharacterAddMenu>
                        <el-dropdown trigger="click" @command="removeCharacterFromShot(shot, $event)">
                          <el-button class="title-copy-button" :icon="DeleteCharacterIcon" text type="primary" title="删除角色" aria-label="删除角色" :disabled="!shot.characters.length" />
                          <template #dropdown>
                            <el-dropdown-menu>
                              <el-dropdown-item v-for="character in shot.characters" :key="character.id" :command="character.id">{{ character.name }}</el-dropdown-item>
                            </el-dropdown-menu>
                          </template>
                        </el-dropdown>
                      </div>
                    </div>
                    <div v-for="scene in shot.scenes" :key="scene.id" class="config-line scene-line">
                      <div class="scene-selection-controls scene-reference-controls">
                        <span class="shot-reference-name scene-name-control" :title="scene.name || '选择场景'" @dblclick.stop.prevent="(scene.name || shot.usePositionReference) && copySceneReference(shot, scene)">
                          <span class="shot-reference-emoji"><UiEmoji emoji="🧭" /></span>
                          <span class="shot-reference-name-label">{{ scene.name || '选择场景' }}</span>
                        </span>
                        <el-select class="scene-position-reference-select" popper-class="shot-reference-dropdown"
                          :persistent="false"
                          :model-value="shot.usePositionReference ? referenceSelectionId(episode, index) : undefined"
                          :placeholder="shot.usePositionReference ? formatShotReference(episode, index, state.episodes) : [scene.time, scene.space].filter(value => value !== '无').join('·')"
                          :aria-label="`分镜${index + 1}引用序号`"
                          @visible-change="!$event && expandedReferenceShotIds.delete(shot.id)" @update:model-value="selectShotReference(shot, $event)">
                          <template #label>{{ formatShotReference(episode, index, state.episodes) }}</template>
                          <template #header>
                            <el-checkbox :model-value="expandedReferenceShotIds.has(shot.id)" @click.stop @change="$event ? expandedReferenceShotIds.add(shot.id) : expandedReferenceShotIds.delete(shot.id)">相邻集数</el-checkbox>
                          </template>
                          <el-option v-for="option in shotReferenceOptions(episode, shot)" :key="option.id" class="single-choice-option" :class="{ 'is-episode-start': option.divided }" :disabled="shot.usePositionReference && option.id === referenceSelectionId(episode, index)" :label="option.label" :value="option.id" />
                        </el-select>
                        <el-dropdown class="scene-asset-dropdown" trigger="click" @command="selectShotSceneAsset(episode, scene, $event)">
                          <el-button :icon="Switch" aria-label="选择场景" title="选择场景" />
                          <template #dropdown>
                            <el-dropdown-menu>
                              <el-dropdown-item v-for="item in shotSceneAssetOptions(episode, shot)" :key="sceneAssetKey(item)" class="single-choice-option" :command="item" :disabled="sceneAssetKey(item) === sceneAssetKey(scene)">{{ sceneAssetLabel(item) }}</el-dropdown-item>
                            </el-dropdown-menu>
                          </template>
                        </el-dropdown>
                        <el-button :icon="PositionReference" :type="shot.usePositionReference ? 'primary' : undefined" :plain="shot.usePositionReference" :aria-pressed="shot.usePositionReference" aria-label="多角色位置参考" :title="shot.usePositionReference ? '关闭多角色位置参考' : '开启多角色位置参考'" @click="shot.usePositionReference = !shot.usePositionReference" />
                      </div>
                      <el-input v-model="scene.statusText" class="scene-status-input" placeholder="输入场景状态" aria-label="场景状态">
                        <template #suffix>
                          <ShotOverwriteMenu :options="expanded => sceneStatusTargets(shot, expanded)" @confirm="overwriteSceneStatus(shot, scene, $event)">
                            <el-icon class="status-sync-suffix-icon" title="覆盖场景状态" aria-label="覆盖场景状态"><OverwriteIcon /></el-icon>
                          </ShotOverwriteMenu>
                        </template>
                      </el-input>
                      <el-button
                        class="config-edit-button"
                        :icon="WriteIcon"
                        type="primary"
                        text
                        size="small"
                        title="修改场景素材"
                        aria-label="修改场景素材"
                        :disabled="!episode.scenes.some((item) => sceneAssetKey(item) === sceneAssetKey(scene))"
                        @click="openMaterialEditDialog('scenes', sceneAssetKey(scene), episode)"
                      />
                    </div>
                    <VueDraggable
                      v-model="shot.characters"
                      class="character-config-list"
                      :animation="150"
                      :bubble-scroll="false"
                      handle=".character-drag-handle"
                      ghost-class="character-drag-ghost"
                    >
                      <div v-if="!shot.characters.length" class="empty-note">暂无角色配置</div>
                      <div v-for="character in shot.characters" :key="character.id" class="config-line character-line">
                      <el-button
                        class="character-drag-handle"
                        :icon="Sort"
                        text
                        type="primary"
                        title="拖拽排序"
                        aria-label="拖拽排序"
                      />
                      <div class="character-identity-controls">
                        <div class="character-name-input" role="group" aria-label="角色素材">
                          <span class="shot-reference-name character-name-text" :title="character.name" @dblclick.stop.prevent="copyCharacterReference(character, shot)">
                            <span class="shot-reference-emoji"><UiEmoji :emoji="characterAppearanceInfo(character, shot).emoji" /></span>
                            <span class="shot-reference-name-label">{{ character.name }}</span>
                          </span>
                          <el-dropdown v-if="characterAppearanceInfo(character, shot).outfits.length > 1 && (!character.voiceOnly || characterAppearanceInfo(character, shot).ensemble)" class="character-outfit-dropdown" trigger="click" @command="character.outfitId = $event || null">
                            <button class="character-outfit-name is-selectable" type="button" :title="characterAppearanceInfo(character, shot).outfitName" :aria-label="`${character.name}服装`">{{ characterAppearanceInfo(character, shot).outfitName || '待分配' }}</button>
                            <template #dropdown>
                              <el-dropdown-menu>
                                <el-dropdown-item v-for="outfit in shotOutfitSelection(characterAppearanceInfo(character, shot).outfits, characterAppearanceInfo(character, shot).unitOutfitId, character.outfitId).options" :key="outfit.value" class="single-choice-option" :command="outfit.value" :disabled="outfit.disabled">{{ outfit.label }}{{ outfit.value === '' ? ' · 跟随单元' : '' }}</el-dropdown-item>
                              </el-dropdown-menu>
                            </template>
                          </el-dropdown>
                          <span v-else class="character-outfit-name" :title="characterAppearanceInfo(character, shot).outfitName">{{ characterAppearanceInfo(character, shot).outfitName }}</span>
                          <el-button
                            class="character-material-toggle"
                            :disabled="characterAppearanceInfo(character, shot).ensemble || character.voiceOnly || !characterAppearanceInfo(character, shot).appearanceEnabled"
                            :type="characterAppearanceInfo(character, shot).includeAppearance ? 'primary' : undefined"
                            :plain="characterAppearanceInfo(character, shot).includeAppearance"
                            :icon="OutfitDescriptionIcon"
                            :aria-pressed="characterAppearanceInfo(character, shot).includeAppearance"
                            :title="characterAppearanceInfo(character, shot).includeAppearance ? characterAppearanceInfo(character, shot).description : '开启服装描述'"
                            :aria-label="characterAppearanceInfo(character, shot).ensemble ? '群像形象描述始终输出' : characterAppearanceInfo(character, shot).includeAppearance ? '关闭服装描述' : '开启服装描述'"
                            @click="character.includeAppearance = !characterAppearanceInfo(character, shot).includeAppearance"
                          />
                          <el-button
                            class="character-material-toggle"
                            :disabled="isEnsembleCharacter(character.name, episode)"
                            :type="isEnsembleCharacter(character.name, episode) ? undefined : !shot.thirtySecondMode && isVoiceOverflow(shot) && character.includeVoice ? 'danger' : character.includeVoice ? 'primary' : undefined"
                            :plain="character.includeVoice"
                            :icon="!isEnsembleCharacter(character.name, episode) && character.includeVoice ? Microphone : Mute"
                            :title="isEnsembleCharacter(character.name, episode) ? '角色群像不使用音色' : characterVoiceDescription(character.name, episode) || (character.includeVoice ? '关闭音色' : '开启音色')"
                            :aria-label="isEnsembleCharacter(character.name, episode) ? '角色群像不使用音色' : character.includeVoice ? '关闭音色' : '开启音色'"
                            :aria-pressed="!isEnsembleCharacter(character.name, episode) && character.includeVoice"
                            @click="character.includeVoice = !character.includeVoice"
                          />
                        </div>
                      </div>
                      <el-input
                        v-model="character.statusText"
                        class="character-status-input"
                        placeholder="输入角色状态"
                      >
                        <template #suffix>
                          <el-icon v-if="!character.name.trim()" class="status-sync-suffix-icon is-disabled" title="请先选择角色" aria-label="请先选择角色"><OverwriteIcon /></el-icon>
                          <ShotOverwriteMenu v-else :options="expanded => characterStatusSources(shot, character, expanded).map(option => ({ value: option.character.id, label: option.label, disabled: option.character.id === character.id, divided: option.divided }))" @confirm="confirmCharacterStatusOverwrite(shot, character, $event)">
                            <el-icon class="status-sync-suffix-icon" title="覆盖角色状态" aria-label="覆盖角色状态"><OverwriteIcon /></el-icon>
                          </ShotOverwriteMenu>
                        </template>
                      </el-input>
                      <el-button
                        class="config-edit-button"
                        :icon="WriteIcon"
                        type="primary"
                        text
                        size="small"
                        title="修改角色"
                        aria-label="修改角色"
                        :disabled="!assetsFor(state, episode).some((item) => item.name === character.name)"
                        @click="openMaterialEditDialog('characters', character.name, episode)"
                      />
                      </div>
                    </VueDraggable>
                  </div>
                </section>

                <section class="shot-cell preview-cell">
                  <div class="cell-title preview-title">
                    <span class="preview-title-label">
                      <el-tooltip :content="promptPreviewStatus(shot).htmlMessage" placement="top" raw-content>
                        <el-icon
                          class="prompt-preview-status"
                          :class="promptPreviewStatus(shot).type"
                          :aria-label="promptPreviewStatus(shot).message"
                        >
                          <WarningFilled v-if="promptPreviewStatus(shot).type === 'warning'" />
                          <CircleCheckFilled v-else />
                        </el-icon>
                      </el-tooltip>
                      分镜输出
                      <el-button
                        class="title-copy-button"
                        :icon="CopyDocument"
                        text
                        type="primary"
                        title="复制完整提示词"
                        aria-label="复制完整提示词"
                        @click="copyPrompt(shot)"
                      />
                    </span>
                    <el-button
                      type="primary"
                      text
                      :bg="fullPromptShotIds.has(shot.id)"
                      :aria-pressed="fullPromptShotIds.has(shot.id)"
                      :title="fullPromptShotIds.has(shot.id) ? '仅显示分镜详情' : '显示完整提示词'"
                      :aria-label="fullPromptShotIds.has(shot.id) ? '仅显示分镜详情' : '显示完整提示词'"
                      @click="fullPromptShotIds.has(shot.id) ? fullPromptShotIds.delete(shot.id) : fullPromptShotIds.add(shot.id)"
                    >完整</el-button>
                  </div>
                  <pre>{{ promptFor(shot, !fullPromptShotIds.has(shot.id)) }}</pre>
                </section>
              </div>
            </article>
            <div ref="neighborScrollSpacerRef" class="neighbor-scroll-spacer" style="flex: 0 0 0px" aria-hidden="true"></div>
          </section>
          <nav class="shot-navigation-bar" aria-label="分镜导航">
            <div class="shot-view-controls">
              <el-button text circle :icon="PreviousEpisodeUnit" :bg="activeEpisode.showPreviousEpisodeUnit" :disabled="Boolean(previousEpisodeUnit.reason)" :title="previousEpisodeUnit.reason || '衔接上集单元'" aria-label="衔接上集单元" :aria-pressed="activeEpisode.showPreviousEpisodeUnit" @click="toggleNeighborUnit(-1)" />
              <ShotViewSelector
                :state="state"
                :options="shotViewModeOptions"
                @change="handleShotViewModeChange"
                @complete="completeShotViewBadge"
              />
              <el-button text circle :icon="NextEpisodeUnit" :bg="activeEpisode.showNextEpisodeUnit" :disabled="Boolean(nextEpisodeUnit.reason)" :title="nextEpisodeUnit.reason || '衔接下集单元'" aria-label="衔接下集单元" :aria-pressed="activeEpisode.showNextEpisodeUnit" @click="toggleNeighborUnit(1)" />
            </div>
          </nav>
          <el-popconfirm v-if="shotTimeConfirmation" :visible="true" :virtual-ref="shotTimeConfirmation.anchor" virtual-triggering
            placement="bottom-end" :persistent="false"
            title="重新生成并替换现有时间块？" confirm-button-text="重新生成"
            @confirm="confirmShotTimeGeneration" @cancel="shotTimeConfirmation = null" />
        </main>
        </div>
      </div>
    </div>

      <GlobalConfigDialog
        v-model="globalDialogVisible"
        :config="state.globalConfig"
        :web-dav-settings="webDavSettings"
        :web-dav-action="webDavAction"
        @save="saveGlobalConfig"
        @webdav-save="saveWebDavConnection"
        @webdav-test="testWebDav"
        @import-backup="fileInputRef?.click()"
        @export-backup="exportAllEpisodes"
      />
      <el-dialog v-model="webDavAuthVisible" title="WebDAV 验证" width="400px" align-center class="app-modal" :before-close="closeWebDavAuth" @opened="webDavAuthPasswordRef?.focus()">
        <el-form id="webdav-auth-form" name="webdav-auth" method="post" autocomplete="on" label-position="top" :disabled="webDavAuthSubmitting" @submit.prevent="continueWebDavTransfer">
          <el-form-item label="用户名" for="webdav-auth-username">
            <el-input id="webdav-auth-username" v-model="webDavAuthUsername" name="username" autocomplete="username" />
          </el-form-item>
          <el-form-item label="密码" for="webdav-auth-password">
            <el-input id="webdav-auth-password" ref="webDavAuthPasswordRef" v-model="webDavAuthPassword" name="password" type="password" autocomplete="current-password" show-password />
          </el-form-item>
          <el-alert v-if="webDavAuthError" :title="webDavAuthError" type="error" :closable="false" show-icon />
        </el-form>
        <template #footer>
          <el-button type="primary" native-type="submit" form="webdav-auth-form" :loading="webDavAuthSubmitting">{{ pendingWebDavTransfer === 'download' ? '继续下载' : '继续上传' }}</el-button>
        </template>
      </el-dialog>
      <PointLedgerDialog v-model="pointLedgerVisible" :invoices="state.pointInvoices" :episodes="state.episodes" :episode-groups="state.episodeGroups" @save="savePointInvoices" />
      <el-drawer v-model="detectionDialogVisible" title="角色识别冲突" size="380px" direction="ltr" :modal="false" :show-close="false" modal-class="dismissible-drawer-overlay" append-to-body class="app-drawer detection-dialog" @closed="cancelActiveDetection">
        <div v-if="detectionConflict" class="detection-compare">
          <div class="detection-compare-row">
            <span>当前配置</span>
            <div>
              <el-tag v-for="name in detectionConflict.currentNames" :key="`current-${name}`" effect="plain" type="info">{{ name }}</el-tag>
              <span v-if="!detectionConflict.currentNames.length" class="empty-note">无</span>
            </div>
          </div>
          <div class="detection-compare-row">
            <span>识别结果</span>
            <div>
              <el-tag v-for="name in detectionConflict.replaceNames" :key="`replace-${name}`" :type="detectionConflict.voiceSuggestions.includes(name) ? 'warning' : 'primary'" effect="light">
                {{ name }}{{ detectionConflict.voiceSuggestions.includes(name) ? ' · 音色' : '' }}
              </el-tag>
            </div>
          </div>
          <div v-if="detectionMergeChanged()" class="detection-compare-row">
            <span>合并后</span>
            <div>
              <el-tag v-for="name in detectionConflict.mergeNames" :key="`merge-${name}`" :type="detectionConflict.voiceSuggestions.includes(name) ? 'warning' : detectionConflict.currentNames.includes(name) ? 'info' : 'success'" effect="light">
                {{ name }}{{ detectionConflict.voiceSuggestions.includes(name) ? ' · 音色' : '' }}
              </el-tag>
            </div>
          </div>
          <div v-if="detectionReplaceChanged()" class="detection-compare-row">
            <span>替换后</span>
            <div>
              <el-tag v-for="name in detectionConflict.replaceNames" :key="`final-${name}`" :type="detectionConflict.voiceSuggestions.includes(name) ? 'warning' : 'primary'" effect="light">
                {{ name }}{{ detectionConflict.voiceSuggestions.includes(name) ? ' · 音色' : '' }}
              </el-tag>
            </div>
          </div>
        </div>
        <template #footer>
          <el-button :disabled="!detectionMergeChanged()" @click="mergeActiveDetection">合并角色</el-button>
          <el-button type="primary" :disabled="!detectionReplaceChanged()" @click="replaceActiveDetection">替换角色</el-button>
        </template>
      </el-drawer>
      <el-drawer v-model="reviewDialogVisible" title="分镜数据" size="380px" direction="rtl" :modal="false" :show-close="false" modal-class="dismissible-drawer-overlay" append-to-body class="data-dialog app-drawer review-dialog" @closed="clearReviewContext">
        <template #header="{ titleId, titleClass }">
          <span :id="titleId" :class="titleClass" role="heading" aria-level="2">分镜数据</span>
          <el-breadcrumb separator="/" class="data-dialog-breadcrumb">
            <el-breadcrumb-item>
              <el-button link @click="openGroupSummary(activeReviewEpisode?.groupId)">《{{ getEpisodeGroupTitle(activeReviewEpisode?.groupId) }}》</el-button>
            </el-breadcrumb-item>
            <el-breadcrumb-item v-if="activeReviewEpisode">
              <el-button link @click="openReviewSummary(activeReviewEpisode)">{{ activeReviewEpisode.title }}</el-button>
            </el-breadcrumb-item>
            <el-breadcrumb-item><span class="data-dialog-breadcrumb-current">分镜 {{ reviewShotNumber }}</span></el-breadcrumb-item>
          </el-breadcrumb>
        </template>
          <el-form class="dialog-form-width-limit review-form" label-position="top">
          <el-form-item label="自动评分">
            <el-rate
              :model-value="reviewDraft.rating"
              disabled
              show-text
              :texts="reviewRateTexts"
              :low-threshold="2"
            />
          </el-form-item>
          <el-form-item label="抽卡次数">
              <el-radio-group v-model="reviewDrawCountMode" class="review-choice-field" @change="selectReviewDrawCountMode">
                <el-radio-button v-for="count in reviewDrawCountOptions" :key="count" :value="count">{{ count }}</el-radio-button>
              <el-input-number
                v-model="reviewCustomDrawCount"
                :min="1"
                :max="8"
                :step="0.5"
                step-strictly
                :controls="false"
                placeholder="输入"
                aria-label="自定义抽卡次数"
                @focus="reviewDrawCountMode = ''"
                @input="updateReviewCustomDrawCount"
                @blur="finalizeReviewDrawCountInput"
              />
              </el-radio-group>
          </el-form-item>
          <el-form-item label="备注">
            <div class="review-note-field">
                <el-cascader
                  v-model="reviewNotePrefixPath"
                  :options="reviewNoteCascaderOptions"
                  :props="reviewNoteCascaderProps"
                  separator=" → "
                  placeholder="选择备注前缀"
                  clearable
                  @change="updateReviewNotePrefix"
                />
              <el-input v-model="reviewDraft.note" placeholder="输入评分备注" clearable />
            </div>
          </el-form-item>
          </el-form>
        <template #footer>
          <el-button @click="clearReviewDialog">清空</el-button>
          <el-button type="primary" @click="saveReviewDialog">保存</el-button>
        </template>
      </el-drawer>
      <el-dialog v-model="dataDialogVisible" title="全剧数据" width="820px" align-center class="data-dialog app-modal group-summary-dialog" @opened="restoreGroupSummaryPosition" @closed="clearDataDialogContext">
        <template #header="{ titleId, titleClass }">
          <span :id="titleId" :class="titleClass" role="heading" aria-level="2">全剧数据</span>
          <el-breadcrumb separator="/" class="data-dialog-breadcrumb">
            <el-breadcrumb-item>
              <el-button v-if="reviewSummaryEpisode" link @click="openGroupSummary(activeGroupSummaryId)">《{{ dataDialogGroupTitle }}》</el-button>
              <span v-else class="data-dialog-breadcrumb-current">《{{ dataDialogGroupTitle }}》</span>
            </el-breadcrumb-item>
            <el-breadcrumb-item v-if="reviewSummaryEpisode"><span class="data-dialog-breadcrumb-current">{{ reviewSummaryEpisode.title }}</span></el-breadcrumb-item>
          </el-breadcrumb>
        </template>
        <div class="group-summary-heading">
          <p class="group-summary-subtitle"><GroupPlayMedal :play-count="activeGroupSummary?.results.playCount" />{{ groupSummarySubtitle }}</p>
          <div class="group-summary-flags">
            <el-dropdown trigger="click" @command="groupPromptProfileId = $event">
              <el-link class="group-summary-profile" underline="never" aria-label="提示词方案">{{ promptProfileOptions.find(profile => profile.value === groupPromptProfileId)?.label }}</el-link>
              <template #dropdown><el-dropdown-menu>
                <el-dropdown-item v-for="profile in promptProfileOptions" :key="profile.value" class="single-choice-option" :command="profile.value" :disabled="profile.value === groupPromptProfileId">{{ profile.label }}</el-dropdown-item>
              </el-dropdown-menu></template>
            </el-dropdown>
            <el-segmented
              v-model="groupProductionOptions.referenceMode"
              :options="referenceModeOptions"
              class="reference-mode-segmented"
              size="small"
              aria-label="引用模式"
            />
          </div>
        </div>
        <div v-if="activeGroupSummary" class="group-summary-inputs">
          <div class="group-summary-options">
            <div v-if="activeGroupSummary" class="group-summary-reward">
              <el-select :model-value="groupResultTier?.playCount" :placeholder="groupResultPlaceholder" size="default" clearable aria-label="播放与提成档位" @change="updateGroupResultTier">
                <template #prefix><span class="group-summary-select-prefix">绩效</span></template>
                <el-option v-for="tier in groupResultTiers" :key="tier.playCount" class="single-choice-option" :disabled="tier.playCount === groupResultTier?.playCount" :label="tier.label" :value="tier.playCount" />
              </el-select>
              <el-button :type="activeGroupSummary.results.received ? 'primary' : 'default'" :plain="activeGroupSummary.results.received" :icon="Coin" aria-label="到账" :title="activeGroupSummary.results.received ? '取消到账' : '到账'" :aria-pressed="activeGroupSummary.results.received" @click="activeGroupSummary.results.received = !activeGroupSummary.results.received" />
            </div>
            <el-input v-model="activeGroupSummary.title" class="group-short-name" size="default" aria-label="简称">
              <template #prepend>简称</template>
            </el-input>
            <el-input v-if="activeGroupSummary" v-model="activeGroupSummary.fullName" class="group-full-name" size="default" aria-label="全称">
              <template #prepend>全称</template>
            </el-input>
          </div>
        </div>
        <div class="episode-summary-cards group-statistic-cards">
          <section class="episode-summary-card">
            <el-statistic :title="reviewSummaryEpisode ? '制作日期' : '制作周期'" :value="0" :formatter="formatSummaryProductionDate" />
            <div v-if="!reviewSummaryEpisode" class="episode-statistic-detail">
              <span>总制作天数 {{ groupProductionSummary.productionDays }}</span>
            </div>
          </section>
          <section class="episode-summary-card">
            <el-statistic :title="reviewSummaryEpisode ? '本集成本' : '整剧成本'" :value="Number((reviewSummaryEpisode ? episodeTotalCost : groupProductionSummary.totalCostValue).toFixed(1))" :precision="1" />
            <div class="episode-statistic-detail">
              <span v-if="reviewSummaryEpisode">平均分镜成本 {{ (reviewSummary.total ? episodeTotalCost / reviewSummary.total : 0).toFixed(1) }}</span>
              <template v-else>
                <span>平均单集 {{ groupProductionSummary.averageEpisodeCost }}</span>
                <span>总集数 {{ groupProductionSummary.episodeCount }}</span>
              </template>
            </div>
          </section>
          <section class="episode-summary-card">
            <el-statistic title="平均分" :value="displayedSummaryStats.averageValue" :precision="1" />
            <el-rate
              class="episode-average-rate"
              :class="{ muted: displayedSummaryStats.averageValue <= 2 }"
              :model-value="displayedSummaryStats.averageValue"
              size="small"
              disabled
              allow-half
              :max="5"
            />
          </section>
          <section class="episode-summary-card">
            <el-statistic title="抽卡成功率" :value="displayedSummaryStats.drawSuccessRateValue">
              <template #suffix>%</template>
            </el-statistic>
            <div class="episode-statistic-detail">
              <span>总分镜数 {{ displayedSummaryStats.total }}</span>
              <span>总抽卡数 {{ displayedSummaryStats.drawTotal }}</span>
            </div>
          </section>
        </div>
        <el-table :ref="setGroupSummaryTableRef" class="group-summary-table" :data="groupSummaryTableRows" row-key="id" :expand-row-keys="reviewSummaryEpisode ? [reviewSummaryEpisode.id] : []" max-height="430" empty-text="暂无单集" :row-class-name="groupSummaryRowClass" @expand-change="changeExpandedSummary">
          <el-table-column type="expand" width="32">
            <template #default="{ row }">
              <el-table v-if="row.episode && reviewSummaryEpisodeId === row.episode.id" class="episode-review-table" :data="reviewSummaryRows" empty-text="暂无分镜">
                <el-table-column prop="index" label="分镜编号" width="112" />
                <el-table-column prop="ratingText" label="评分" width="100" />
                <el-table-column label="抽卡次数" width="90"><template #default="{ row: shotRow }">{{ shotRow.drawCount }} 次</template></el-table-column>
                <el-table-column prop="noteText" label="备注" min-width="160" show-overflow-tooltip />
                <el-table-column label="操作" width="70" align="center" header-align="center">
                  <template #default="{ row: shotRow }"><el-link type="primary" underline="never" href="#" @click.prevent="openReviewDialog(shotRow.shot)">编辑</el-link></template>
                </el-table-column>
              </el-table>
            </template>
          </el-table-column>
          <el-table-column label="单集" :min-width="1" show-overflow-tooltip>
            <template #default="{ row }">
              <el-link v-if="row.episode" class="episode-summary-toggle" underline="never" :data-summary-episode="row.id" :aria-label="`${reviewSummaryEpisodeId === row.id ? '收起' : '展开'}${row.title}`" :aria-expanded="reviewSummaryEpisodeId === row.id" @click="reviewSummaryEpisodeId = reviewSummaryEpisodeId === row.id ? null : row.id">{{ row.title }}</el-link>
              <span v-else>{{ row.title }}</span>
            </template>
          </el-table-column>
          <el-table-column label="对接人" :min-width="1">
            <template #default="{ row }">
              <el-dropdown
                v-if="!row.isSummary && contactEditableIds.has(row.episode.id)"
                :ref="(dropdown) => setContactPersonDropdownRef(row.episode.id, dropdown)"
                class="episode-contact-dropdown"
                trigger="click"
                popper-class="contact-person-dropdown"
                @command="selectEpisodeContactPerson(row.episode, $event)"
                @visible-change="handleContactDropdownVisibleChange(row.episode.id, $event)"
              >
                <el-link class="episode-contact-link" type="primary" underline="never" :title="row.episode.contactPerson || '未选择'" :aria-label="`${row.title}对接人`">
                  <span class="point-episode-selection">{{ row.episode.contactPerson || '未选择' }}</span>
                </el-link>
                <template #dropdown>
                  <el-dropdown-menu>
                    <el-dropdown-item v-if="isHistoricalContactPerson(row.episode)" class="single-choice-option" disabled>{{ row.episode.contactPerson }}</el-dropdown-item>
                    <el-dropdown-item v-for="option in state.globalConfig.dataCollection.contactPersonOptions" :key="option.id" class="single-choice-option" :disabled="option.label === row.episode.contactPerson" :command="option.label">{{ option.label }}</el-dropdown-item>
                    <el-dropdown-item v-if="!state.globalConfig.dataCollection.contactPersonOptions.length" class="contact-person-empty" disabled>请先在全局设置中添加数据</el-dropdown-item>
                    <el-dropdown-item v-if="row.episode.contactPerson" command="" divided>清空</el-dropdown-item>
                  </el-dropdown-menu>
                </template>
              </el-dropdown>
              <span v-else>-</span>
            </template>
          </el-table-column>
          <el-table-column label="拆分集号" :min-width="1">
            <template #default="{ row }">
              <EpisodeSplitNumberCell v-if="!row.isSummary && contactEditableIds.has(row.episode.id)" v-model="row.episode.splitEpisodeNumber" :label="`${row.title}拆分集号`" />
              <span v-else>-</span>
            </template>
          </el-table-column>
          <el-table-column prop="totalCost" label="总成本" :min-width="1" />
          <el-table-column v-if="showGroupSummaryAverage" prop="averageText" label="平均分" :min-width="1" />
          <el-table-column label="分镜/抽卡" :min-width="1">
            <template #default="{ row }">{{ row.total }}/{{ row.drawTotal }}</template>
          </el-table-column>
          <el-table-column prop="averageDrawRate" label="抽卡成功率" :min-width="1" />
        </el-table>
      </el-dialog>
      <el-dialog v-model="episodeScriptDialogVisible" :title="episodeScriptActiveTab === 'materials' ? '分集素材' : '分镜拆分'" width="820px" align-center class="episode-script-dialog app-modal" :show-close="!episodeScriptSaving" :close-on-click-modal="!episodeScriptSaving" :close-on-press-escape="!episodeScriptSaving" @closed="resetEpisodeScriptDialog">
        <template #header="{ titleId, titleClass }">
          <span :id="titleId" :class="titleClass">{{ episodeScriptActiveTab === 'materials' ? '分集素材' : '分镜拆分' }}</span>
          <nav class="app-modal-sections" aria-label="分集编辑分类">
            <el-link :type="episodeScriptActiveTab === 'materials' ? 'primary' : 'default'" underline="never" href="#" :aria-current="episodeScriptActiveTab === 'materials' ? 'page' : undefined" :disabled="episodeScriptSaving" @click.prevent="episodeScriptActiveTab = 'materials'">素材</el-link>
            <el-link :type="episodeScriptActiveTab === 'shots' ? 'primary' : 'default'" underline="never" href="#" :aria-current="episodeScriptActiveTab === 'shots' ? 'page' : undefined" :disabled="episodeScriptSaving" @click.prevent="episodeScriptActiveTab = 'shots'">分镜</el-link>
          </nav>
        </template>
        <el-tabs v-model="episodeScriptActiveTab" class="episode-script-tabs" :before-leave="() => !episodeScriptSaving">
          <el-tab-pane label="素材" name="materials">
            <div class="episode-script-columns">
              <div class="episode-script-source-panel">
                <div class="episode-script-panel-title has-inline-action">
                  <span>原始剧本</span>
                  <el-link type="primary" underline="never" href="#" :disabled="episodeScriptSaving" @click.prevent="organizeEpisodeScriptDraft">整理</el-link>
                </div>
                <el-input
                  v-model="episodeScriptDraft"
                  :disabled="episodeScriptSaving"
                  class="episode-script-source-input"
                  type="textarea"
                  :rows="16"
                  resize="none"
                  placeholder="粘贴或输入本集完整剧本；使用“===”划分单元，“---”划分分镜（默认为 SD2.5）"
                  @input="syncMaterialSceneDraftCount"
                />
              </div>
              <div class="episode-script-material-panel">
                <div class="episode-script-panel-title has-inline-action">
                  <span>素材配置</span>
                  <el-dropdown trigger="click" @command="cloneEpisodeMaterials">
                    <el-link type="primary" underline="never" :disabled="episodeScriptSaving">克隆</el-link>
                    <template #dropdown>
                      <el-dropdown-menu>
                        <el-dropdown-item v-for="episode in materialCloneSourceEpisodes" :key="episode.id" :command="episode.id">
                          克隆 {{ episode.title }}
                        </el-dropdown-item>
                        <el-dropdown-item v-if="!materialCloneSourceEpisodes.length" disabled>暂无可克隆的单集</el-dropdown-item>
                      </el-dropdown-menu>
                    </template>
                  </el-dropdown>
                </div>
                <el-form class="episode-script-material-form" label-position="top" :disabled="episodeScriptSaving">
                  <el-form-item label="角色">
                    <el-input
                      v-model="materialCharacterDraft"
                      type="textarea"
                      :rows="3"
                      resize="none"
                      placeholder="输入单个或多个角色名称"
                    />
                  </el-form-item>
                  <el-form-item label="场景">
                    <div class="material-scene-list">
                      <div v-for="(scene, index) in materialSceneDrafts" :key="index" class="episode-script-material-scene-entry">
                        <div class="episode-script-material-scene-controls">
                          <el-segmented
                            v-model="scene.time"
                            :options="materialSceneTimeOptions"
                            block
                            size="small"
                            aria-label="场景时间"
                            class="material-scene-segmented"
                            :class="{ 'is-transition-ready': materialSceneTransitionsReady }"
                          >
                            <template #default="{ item }">
                              <el-icon class="material-segment-icon" :aria-label="segmentedOptionLabel(item)">
                                <component :is="segmentedOptionIcon(item)" />
                              </el-icon>
                            </template>
                          </el-segmented>
                          <el-segmented
                            v-model="scene.space"
                            :options="materialSceneSpaceOptions"
                            block
                            size="small"
                            aria-label="场景空间"
                            class="material-scene-segmented"
                            :class="{ 'is-transition-ready': materialSceneTransitionsReady }"
                          >
                            <template #default="{ item }">
                              <el-icon class="material-segment-icon" :aria-label="segmentedOptionLabel(item)">
                                <component :is="segmentedOptionIcon(item)" />
                              </el-icon>
                            </template>
                          </el-segmented>
                        </div>
                        <el-input
                          v-model="scene.name"
                          clearable
                          :placeholder="batchShotUnitCount() ? `${formatUnitLabel(index + 1)}场景` : '场景名称'"
                          @keyup.enter="continueFromEpisodeScriptMaterials"
                        />
                      </div>
                    </div>
                  </el-form-item>
                </el-form>
                <section class="episode-script-current-materials">
                  <div class="episode-script-current-materials-title">当前素材</div>
                  <div class="episode-script-current-materials-scroll">
                    <template v-if="activeEpisode">
                      <div v-if="activeCharacterAssets.length" class="episode-script-current-material-row">
                        <div class="episode-script-current-material-tags">
                          <el-tag v-for="character in activeCharacterAssets" :key="character.name" size="small" effect="plain">
                            <span class="episode-script-current-material-tag-text">{{ character.name }}</span>
                          </el-tag>
                        </div>
                      </div>
                      <div v-if="activeEpisode.scenes.length" class="episode-script-current-material-row">
                        <div class="episode-script-current-material-tags">
                          <el-tag v-for="scene in activeEpisode.scenes" :key="sceneAssetKey(scene)" size="small" type="info" effect="plain">
                            <span class="episode-script-current-material-tag-text">{{ sceneAssetLabel(scene) }}</span>
                          </el-tag>
                        </div>
                      </div>
                      <div v-if="!activeCharacterAssets.length && !activeEpisode.scenes.length" class="episode-script-current-material-empty">
                        暂无素材
                      </div>
                    </template>
                  </div>
                </section>
              </div>
            </div>
          </el-tab-pane>
          <el-tab-pane label="分镜" name="shots">
            <div class="episode-script-columns">
              <div class="episode-script-source-panel">
                <div class="episode-script-panel-title has-inline-action">
                  <span>拆分剧本</span>
                  <el-link type="primary" underline="never" href="#" :disabled="episodeScriptSaving" @click.prevent="organizeEpisodeScriptDraft">整理</el-link>
                </div>
                <el-input
                  v-model="splitScriptDraft"
                  :disabled="episodeScriptSaving"
                  class="episode-script-source-input"
                  type="textarea"
                  :rows="16"
                  resize="none"
                  placeholder="粘贴或输入本集完整剧本；使用“===”划分单元，“---”划分分镜（默认为 SD2.5）"
                  @input="syncSplitScriptDraft"
                />
              </div>
              <div class="episode-script-preview-panel">
                <div class="episode-script-panel-title has-inline-action">
                  <span>分镜列表</span>
                  <el-popconfirm title="将使用已保存的原始剧本重置拆分剧本。确认重置？" @confirm="resetSplitScript">
                    <template #reference>
                      <el-link type="primary" underline="never" :disabled="episodeScriptSaving">重置</el-link>
                    </template>
                  </el-popconfirm>
                </div>
                <div class="batch-shot-preview">
                  <div
                    v-for="(segment, index) in batchShotSegments"
                    :key="`${segment.unitNumber}-${index}-${segment.text.length}-${segment.remark}`"
                    class="batch-shot-preview-item"
                    :class="{
                      warn: batchDurationState(segment.text, true).warn,
                      'is-even-unit': normalizeShotUnitNumber(segment.unitNumber) % 2 === 0,
                    }"
                  >
                    <div class="batch-shot-preview-head">
                      <div class="batch-shot-heading">
                        <span class="batch-shot-index">{{ batchShotNumber(segment, index) }}</span>
                        <span class="batch-shot-remark">SD2.5</span>
                        <span v-if="segment.remark" class="batch-shot-remark" :title="segment.remark">{{ segment.remark }}</span>
                      </div>
                      <span class="batch-shot-stat">{{ batchShotMatchedCharacterCount(segment.text) }} 人 · {{ batchTimingAnalysis(segment.text).dialogueCharacters }} / {{ batchTimingAnalysis(segment.text).totalCharacters }} 字 · {{ formatTimingSeconds(batchTimingAnalysis(segment.text).totalSeconds) }}</span>
                    </div>
                    <p>{{ segment.text }}</p>
                  </div>
                  <div v-if="!batchShotSegments.length" class="episode-script-empty empty-note">使用“===”划分单元、“---”划分分镜（默认为 SD2.5）后，将在此显示识别结果。</div>
                </div>
              </div>
            </div>
          </el-tab-pane>
        </el-tabs>
        <template #footer>
          <template v-if="episodeScriptActiveTab === 'materials'">
            <el-button :disabled="episodeScriptSaving" @click="saveEpisodeScriptMaterials">保存</el-button>
            <el-button type="primary" :disabled="episodeScriptSaving" @click="continueFromEpisodeScriptMaterials">下一步</el-button>
          </template>
          <template v-else>
            <el-popconfirm
              v-if="isEpisodeShotUpdateMode"
              title="将按识别结果更新分镜列表，并按顺序保留对应配置。确认继续？"
              @confirm="applyEpisodeScriptShots"
            >
              <template #actions="{ confirm }">
                <el-button size="small" type="primary" @click="confirm($event)">更新</el-button>
              </template>
              <template #reference>
                <el-button type="primary" :loading="episodeScriptSaving">更新</el-button>
              </template>
            </el-popconfirm>
            <el-button v-else type="primary" :loading="episodeScriptSaving" @click="applyEpisodeScriptShots">确认添加</el-button>
          </template>
        </template>
      </el-dialog>
      <el-dialog v-model="dialogueDialogVisible" title="台词" width="820px" align-center class="episode-script-dialog dialogue-dialog app-modal" :close-on-click-modal="!dialogueSaving" :close-on-press-escape="!dialogueSaving" :show-close="!dialogueSaving" @closed="resetDialogueDialog">
        <div class="episode-script-columns">
          <div class="episode-script-source-panel">
            <div class="episode-script-panel-title">
              <span>剧本正文</span>
            </div>
            <el-input
              :model-value="dialogueSourceText"
              class="episode-script-source-input"
              type="textarea"
              :rows="16"
              resize="none"
              placeholder="粘贴或输入包含角色名称及冒号的剧本文字"
              readonly
            />
          </div>
          <div class="dialogue-result-panel">
            <div class="episode-script-panel-title has-inline-action">
              <span>提取结果</span>
              <el-link type="primary" underline="never" :disabled="dialogueSaving" @click="resetDialogueExtraction">重置</el-link>
            </div>
            <div class="dialogue-result-stack" :class="{ 'is-readonly': dialogueView === 'replaced' }">
              <div :ref="setDialogueHighlightRef" class="dialogue-line-highlight-layer" aria-hidden="true" v-html="highlightedDialogueText"></div>
              <el-input
                :ref="setDialogueInputRef"
                v-model="dialogueOutputDraft"
                :disabled="dialogueSaving"
                class="dialogue-result-input"
                type="textarea"
                :rows="16"
                resize="none"
                :readonly="dialogueView === 'replaced'"
                placeholder="暂无提取结果"
              />
            </div>
          </div>
        </div>
        <template #footer>
          <el-button
            :disabled="dialogueSaving || (dialogueView === 'original' && !state.globalConfig.dialogueExtraction.replacementRules.length)"
            @click="toggleDialogueReplacement"
          >
            {{ dialogueView === 'replaced' ? '原文' : '替换' }}
          </el-button>
          <el-button type="primary" :disabled="!dialogueOutputDraft.trim()" :loading="dialogueSaving" @click="copyExtractedDialogue">复制</el-button>
        </template>
      </el-dialog>
      <el-dialog v-model="materialDialogVisible" :width="shouldShowMaterialScenes ? '480px' : '900px'" :title="materialDialogTitle"
        align-center append-to-body :close-on-click-modal="materialDialogMode !== 'edit'" class="app-modal" :class="{ 'material-dialog': shouldShowMaterialCharacters }" @closed="handleMaterialDialogClosed">
        <el-form class="material-form" label-position="top" @submit.prevent @keydown.esc.stop="materialDialogVisible = false">
          <CharacterOutfitEditor v-if="shouldShowMaterialCharacters && materialDialogVisible" ref="materialOutfitEditorRef" v-model:outfits="materialCharacterOutfitsDraft" v-model:description="materialCharacterAppearanceDraft" v-model:note="materialCharacterNoteDraft" :units="materialCharacterUnits" :assigned-units="materialCharacterAssignedUnitsDraft" :ensemble="materialCharacterIsEnsembleDraft">
            <template #details>
          <div class="material-character-details">
            <div class="material-character-fields">
              <el-form-item label="角色">
                <div class="material-character-name-row">
                  <el-input
                    v-model="materialCharacterDraft"
                    class="material-character-input"
                    clearable
                    placeholder="请输入角色名称"
                    @input="materialDialogMode === 'add' && !materialCharacterTypeManuallySelected && (materialCharacterTypeDraft = /(?:们|群像|若干)$/.test($event.trim()) ? 'ensemble' : 'ordinary')"
                    @keyup.enter="confirmMaterialDialog"
                  />
                  <el-radio-group v-model="materialCharacterTypeDraft" class="material-character-type" aria-label="角色类型" @change="() => {
                    materialCharacterTypeManuallySelected = true
                  }">
                    <el-radio-button value="main" aria-label="主角" title="主角"><el-icon><MainCharacter /></el-icon></el-radio-button>
                    <el-radio-button value="ordinary" aria-label="配角" title="配角"><el-icon><User /></el-icon></el-radio-button>
                    <el-radio-button value="ensemble" aria-label="群像" title="群像"><el-icon><Grape /></el-icon></el-radio-button>
                  </el-radio-group>
                </div>
              </el-form-item>
              <el-form-item label="可选范围">
                <el-cascader v-model="materialCharacterScopeSelection" class="material-scope" :options="materialScopeOptions" :props="{ multiple: true, emitPath: true }" :show-all-levels="false" collapse-tags collapse-tags-tooltip clearable :disabled="materialCharacterTypeDraft === 'main'" :placeholder="materialCharacterTypeDraft === 'main' ? '全剧所有单元' : '选择单元'" aria-label="角色可选范围" />
              </el-form-item>
            </div>
            <el-form-item label="音色描述">
              <el-input
                v-model="materialCharacterVoiceDraft"
                :disabled="materialCharacterIsEnsembleDraft"
                aria-label="音色描述"
                type="textarea"
                :rows="2"
                resize="vertical"
                placeholder="输入角色的音色描述（选填）"
              />
            </el-form-item>
          </div>
            </template>
            <template #appearance-actions="{ outfit }">
              <el-dropdown v-if="materialCharacterIsEnsembleDraft" trigger="click" @command="(content) => outfit.appearanceDescription = content">
                <el-link type="primary" underline="never">模板</el-link>
                <template #dropdown>
                  <el-dropdown-menu>
                    <el-dropdown-item v-for="template in state.globalConfig.prompt.ensembleAppearanceTemplates" :key="template.id" :command="template.content">{{ template.name }}</el-dropdown-item>
                  </el-dropdown-menu>
                </template>
              </el-dropdown>
            </template>
          </CharacterOutfitEditor>
          <template v-if="shouldShowMaterialScenes">
            <el-form-item label="场景">
              <div class="material-scene-row scene-dialog-row">
                <el-segmented
                  v-model="materialSceneDrafts[0].time"
                  :options="materialSceneTimeOptions"
                  block
                  size="small"
                  aria-label="场景时间"
                  class="material-scene-segmented"
                  :class="{ 'is-transition-ready': materialSceneTransitionsReady }"
                >
                  <template #default="{ item }">
                    <el-icon class="material-segment-icon" :aria-label="segmentedOptionLabel(item)">
                      <component :is="segmentedOptionIcon(item)" />
                    </el-icon>
                  </template>
                </el-segmented>
                <el-segmented
                  v-model="materialSceneDrafts[0].space"
                  :options="materialSceneSpaceOptions"
                  block
                  size="small"
                  aria-label="场景空间"
                  class="material-scene-segmented"
                  :class="{ 'is-transition-ready': materialSceneTransitionsReady }"
                >
                  <template #default="{ item }">
                    <el-icon class="material-segment-icon" :aria-label="segmentedOptionLabel(item)">
                      <component :is="segmentedOptionIcon(item)" />
                    </el-icon>
                  </template>
                </el-segmented>
                <el-input
                  v-model="materialSceneDrafts[0].name"
                  clearable
                  placeholder="请输入场景名称"
                  @keyup.enter="confirmMaterialDialog"
                />
              </div>
            </el-form-item>
            <el-form-item label="可选范围">
              <el-cascader v-model="materialSceneScopeSelection" class="material-scope" :options="materialScopeOptions" :props="{ multiple: true, emitPath: true }"
                :show-all-levels="false" collapse-tags collapse-tags-tooltip clearable placeholder="选择单元" aria-label="场景可选范围" />
            </el-form-item>
          </template>
        </el-form>
        <template #footer>
          <el-button type="primary" @click="confirmMaterialDialog">{{ materialDialogConfirmText }}</el-button>
        </template>
      </el-dialog>
      <el-drawer v-model="outfitAssignmentVisible" title="分配角色服装" direction="ltr" size="380px" :modal="false" :show-close="false" modal-class="dismissible-drawer-overlay" append-to-body class="app-drawer outfit-assignment-drawer" @closed="cancelOutfitAssignment">
        <p class="empty-note">新增使用单元需要分配服装，保存后应用本次操作。</p>
        <el-form label-position="top">
          <section v-for="item in outfitAssignmentDrafts" :key="item.asset.id">
            <h4>{{ item.asset.name }}</h4>
            <CharacterOutfitEditor ref="assignmentOutfitEditorRefs" v-model:outfits="item.asset.outfits" v-model:description="item.asset.appearanceDescription" v-model:note="item.asset.note" :units="item.units" :ensemble="item.asset.isEnsemble" show-add-in-options />
          </section>
        </el-form>
        <template #footer><el-button type="primary" @click="saveOutfitAssignment">保存</el-button></template>
      </el-drawer>
  </el-config-provider>
</template>

<script setup lang="ts">
import { computed, nextTick, onMounted, onUnmounted, ref, shallowRef, useTemplateRef, watch, type Component, type ComputedRef } from 'vue'
import { VueDraggable } from 'vue-draggable-plus'
import { ClickOutside as vClickOutside, type InputInstance } from 'element-plus'
import WorkspaceBrand from './components/WorkspaceBrand.vue'
import GlobalConfigDialog from './components/GlobalConfigDialog.vue'
import PointLedgerDialog from './components/PointLedgerDialog.vue'
import ShotViewSelector from './components/ShotViewSelector.vue'
import GroupPlayMedal from './components/GroupPlayMedal.vue'
import { isEpisodeFullyLinked, neighboringBoundaryUnits, neighboringEpisode, visibleShotCards } from './neighborUnits'
import EpisodeSplitNumberCell from './components/EpisodeSplitNumberCell.vue'
import { activePromptProfile, cloneGlobalConfig, mergeGlobalConfigs, normalizeGlobalConfigSnapshot, normalizeReferenceMode } from './config'
import { resolveShotColors } from './shotAppearance'
import { ElMessageBox, type CascaderValue, type DropdownInstance } from 'element-plus'
import { AddIcon, ArrowDown, Check, CheckCorrectIcon, CircleCheckFilled, Close, CloseBold, Coin, CopyDocument, DataAnalysis, DataLine, Delete, DialogueTabIcon, Download, Grape, Location, MainCharacter, ScriptAnalysisIcon, Microphone, Moon, MoreFilled, Mute, Notebook, NextEpisodeUnit, OverwriteIcon, Position, PositionReference, PrecisionTimingIcon, PreviousEpisodeUnit, Search, Setting, Sort, Star, Sunny, Switch, Upload, User, WarningFilled, WriteIcon } from './icons'
import { extractDialogueText, replaceDialogueText } from './dialogue'
import { normalizeSplitScriptText, organizeScriptText, splitBatchShotText, type BatchShotSegment } from './episodeScript'
import { clearInteriorEpisodeContacts, contactEditableEpisodeIds, renameEpisodeContacts } from './episodeContacts'
import { clearInteriorSplitEpisodeNumbers, episodePreviewRanges, normalizeSplitEpisodeNumber } from './episodeSplits'
import { effectiveProductionData, invoiceUsedPoints, mergePointInvoices, normalizePointInvoices, remapPointInvoices } from './pointLedger'
import { normalizeGroupResults, pendingGroupResults } from './groupResults'
import { isHistoricalEpisodeGroup, latestGroupProductionDate as groupProductionDate } from './groupHistory'
import type { PointInvoice } from './types'
import {
  createCharacterConfig,
  createCharacterAsset,
  createEpisodeGroup,
  createEpisodeProductionData,
  formatEpisodeTitle,
  createId,
  createPromptReview,
  createSceneAsset,
  createSceneConfig,
  createShot,
  DEFAULT_OUTFIT_NAME,
  LEGACY_EPISODE_PROJECT_PREFIX,
  normalizeCharacterAssets,
  normalizeShotSceneSelection,
  promoteEpisodeToProject,
  sceneAssetKey,
} from './defaults'
import {
  buildDetectedCharacters,
  composeCharacterSettings,
  composePrompt,
  composeShotDetail,
  countNonPunctuationCharacters,
  detectCharacters,
  formatPromptReferenceName,
  mergeDetectedCharacters,
  prepareManualReferenceName,
  sceneReferenceName,
  shotDetailSource,
} from './prompt'
import { normalizeConnectionPunctuationCount, normalizeStoredShotConnection, takeLeadingPunctuationSegments, takeTrailingPunctuationSegments } from './shotContext'
import { compactShotUnitNumbers, continuousEpisodes, formatShotNumber, formatShotReference, reconcileShotReferences, normalizeShotUnitNumber } from './shotNumber'
import {
  analyzeTimingRange,
  identifyLegacyShotBlocks,
  identifyShotDialogueBlocks,
  reconcileTimingSegments,
  sumTimingAnalyses,
  type TimingAnalysis,
} from './timing'
import type { AppState, CharacterConfig, CharacterUnit, Episode, EpisodeGroup, EpisodeProductionData, ExportPayload, GlobalConfig, PendingDetection, PromptReview, SceneAsset, SceneConfig, SceneSpace, SceneTime, Shot, ShotInlineBlock, ShotTimeBlock, ShotTimingSegment } from './types'
import { normalizeShotInlineBlocks, protectLiteralShotReferences, shotReferenceRanges } from './shotBlocks'
import { generateShotTimeBlocks, normalizePrecisionTiming, precisionTimingRows } from './precisionTiming'
import { normalizeSceneAssets, preparedSceneAssets, remapSceneUnitNumbers, renameSceneSelection, saveSceneAsset } from './sceneAssets'
import { characterAssetsFor as assetsFor, initializeSharedCharacters, characterAppearance, characterTypeEmoji, characterUnits, missingEnsembleAppearance, shotOutfitSelection, validateCharacterOutfits } from './sharedCharacters'
import { compareCharacterAssets, episodeCharacterUnits, extendCharacterScopes, initializeCharacterScopes, mapCharacterUnitReferences, pruneCharacterScopes, referencedCharacterNames } from './characterScopes'
import { formatPromptReferences } from './prompt'
import { FIRST_FRAME_SECONDS, parseFirstFrameText } from './firstFrame'
import { DeleteCharacterIcon, HomeBackIcon, GoStart, GoEnd, OutfitDescriptionIcon, PointBalanceIcon } from './icons'
import { ProjectFolder, ProjectFolderFilled, ArchiveFolder, HistoryFolder, HistoryFolderFilled, MoreOneIcon } from './icons'
import MaterialCard from './components/MaterialCard.vue'
import ShotOverwriteMenu from './components/ShotOverwriteMenu.vue'
import ShotTextEditor from './components/ShotTextEditor.vue'
import UiEmoji from './components/UiEmoji.vue'
import CharacterAddMenu from './components/CharacterAddMenu.vue'
import { normalizeMaterialConfirmations } from './defaults'
import CharacterOutfitEditor from './components/CharacterOutfitEditor.vue'
import CharacterTypeMenu from './components/CharacterTypeMenu.vue'
import ScriptPreparationWorkspace from './components/ScriptPreparationWorkspace.vue'
import { createPreparation, preparationState, normalizeEpisodeUnits, normalizePreparation, legacyEpisodeUnits, outfitOptions, parseCharacterNames, remapPreparation, rebindUnitCharacters, stripScriptMetadata } from './scriptPreparation'
import type { ScriptPreparation } from './types'
import type { CharacterOutfit, CharacterAsset } from './types'
import { useAppState } from './useAppState'
import { LocalRepository, readSyncTarget } from './storage'
import { buildDataFiles, canonicalJson, groupFilePath, mergeDownloadedFiles } from './dataFiles'
import { acceptDownloadedFiles, downloadDataFiles, uploadDataFiles, type TransferItem, type TransferResult } from './webdavSync'
import { notify } from './notification'
import { copyText } from './clipboard'
import {
  loadWebDavSettings,
  saveWebDavSettings,
  normalizeWebDavSettings,
  WebDavClient,
  webDavTargetIdentity,
  type WebDavAction,
  type WebDavSettings,
} from './webdav'

type MaterialKind = 'characters' | 'scenes'
type MaterialSceneDraft = {
  name: string
  time: SceneTime
  space: SceneSpace
}
type SaveFilePickerWritable = {
  write: (data: Blob) => Promise<void>
  close: () => Promise<void>
}
type SaveFilePickerHandle = {
  createWritable: () => Promise<SaveFilePickerWritable>
}
type SaveFilePickerWindow = Window & {
  showSaveFilePicker?: (options: {
    suggestedName?: string
    types?: Array<{
      description: string
      accept: Record<string, string[]>
    }>
  }) => Promise<SaveFilePickerHandle>
}
type MaterialSegmentedOption<T extends string> = {
  label: string
  value: T
  icon: Component
}
type MaterialDialogMode = 'add' | 'edit'
type ProjectSection = 'projects' | 'history'
type DialogueView = 'original' | 'replaced'
type EditingMaterial = {
  kind: MaterialKind
  value: string
}
type ImportMode = 'replace' | 'merge'
type ImportBatch = {
  groups: unknown
  episodes: Episode[]
  globalConfig: GlobalConfig | null
  pointInvoices: PointInvoice[]
}
const reviewDrawCountOptions = [1, 1.5, 2, 2.5, 3, 3.5, 4] as const
type ReviewDrawCountMode = '' | typeof reviewDrawCountOptions[number]

const props = defineProps<{
  initialGlobalConfig: GlobalConfig
  initialState: AppState
  repository: LocalRepository
}>()

const { state, activeEpisode, saveError, saveNow, deferShotSave, replaceState, isReplacing } = useAppState(props.initialState, props.repository)
const activeCharacterAssets = computed(() => activeEpisode.value ? assetsFor(state, activeEpisode.value) : [])
const workspaceSidebarTab = ref<'materials' | 'original-script'>('materials')
const materialLibraryTypes = [
  { id: 'scenes', title: '场景', emoji: '🧭' },
  { id: 'characters', title: '角色', emoji: '👥' },
  { id: 'props', title: '道具', emoji: '📌' },
] as const
const materialLibraryEpisodeId = ref('')
const materialLibraryType = ref<'all' | typeof materialLibraryTypes[number]['id']>('all')
const materialLibraryTypeLabel = computed(() => materialLibraryTypes.find(type => type.id === materialLibraryType.value)?.title ?? '全部')
const materialLibrarySearch = ref('')
const fullPromptShotIds = ref(new Set<string>())
const expandedReferenceShotIds = ref(new Set<string>())
const shotReferenceUseCounts = computed(() => {
  const counts = new Map<string, number>()
  state.episodes.forEach(episode => episode.shots.forEach((shot, index) => {
    if (!shot.usePositionReference) return
    const key = `${shot.referenceEpisodeId ?? episode.id}:${shot.referenceShotNumber ?? index + 1}`
    counts.set(key, (counts.get(key) ?? 0) + 1)
  }))
  return counts
})
const shotOwners = computed(() => new Map(state.episodes.flatMap(episode => episode.shots.map(shot => [shot.id, episode] as const))))
function episodeForShot(shot: Shot) { return shotOwners.value.get(shot.id)! }
const displayedShotCards = computed(() => activeEpisode.value ? visibleShotCards(state, activeEpisode.value) : [])
const referencedCharactersByEpisode = computed(() => new Map([...new Set(displayedShotCards.value.map(card => card.episode))]
  .map(episode => [episode.id, referencedCharacterNames(episode)])))
const linkedCurrentShotIds = computed(() => new Set(displayedShotCards.value
  .filter(card => card.region === 'current' && linkedShotIds.value.has(card.shot.id)).map(card => card.shot.id)))
const selectableShotCards = computed(() => displayedShotCards.value.filter(card => !linkedCurrentShotIds.value.has(card.shot.id)))
const neighborScrollSpacerRef = ref<HTMLElement | null>(null)
let neighborScrollPadding = 0
let shotScrollAnimation = 0
const previousEpisodeUnit = computed(() => activeEpisode.value ? neighboringEpisode(state, activeEpisode.value, -1) : { episode: null, reason: '' })
const nextEpisodeUnit = computed(() => activeEpisode.value ? neighboringEpisode(state, activeEpisode.value, 1) : { episode: null, reason: '' })
const materialDialogVisible = ref(false)
const outfitAssignmentVisible = ref(false)
const assignmentOutfitEditorRefs = ref<InstanceType<typeof CharacterOutfitEditor>[]>([])
const outfitAssignmentDrafts = ref<{ asset: CharacterAsset; units: ReturnType<typeof characterUnits> }[]>([])
let finishOutfitAssignment: ((accepted: boolean) => void) | null = null

async function approveEpisodeCharacters(candidate: Episode, candidateAssets?: CharacterAsset[]): Promise<boolean> {
  const assets = candidateAssets ?? assetsFor(state, candidate)
  candidate.shots.forEach(shot => shot.characters.forEach(character => {
    character.characterId = assets.find(asset => asset.name === character.name)?.id ?? null
  }))
  const proposed = { ...state, episodeGroups: state.episodeGroups.map(group => group.id === candidate.groupId ? { ...group, characters: assets } : group), episodes: state.episodes.map(episode => episode.id === candidate.id ? candidate : episode) }
  if (!await approveCharacterOutfits(proposed, candidate, assets)) return false
  extendCharacterScopes(assets, candidate, state.episodes.find(episode => episode.id === candidate.id))
  return true
}

async function approveCharacterOutfits(proposed: AppState, candidate: Episode, assets: CharacterAsset[]) {
  const missing = assets.filter(asset => validateCharacterOutfits(proposed, candidate, asset))
  if (!missing.length) return true
  outfitAssignmentDrafts.value = missing.map(asset => ({ asset: JSON.parse(JSON.stringify(asset)), units: characterUnits(proposed, candidate, asset) }))
  outfitAssignmentVisible.value = true
  const accepted = await new Promise<boolean>(resolve => { finishOutfitAssignment = resolve })
  if (accepted) outfitAssignmentDrafts.value.forEach(item => {
    const asset = assets.find(asset => asset.id === item.asset.id)!
    Object.assign(asset, item.asset)
  })
  return accepted
}

function cancelOutfitAssignment() {
  finishOutfitAssignment?.(false)
  finishOutfitAssignment = null
}

function saveOutfitAssignment() {
  if (assignmentOutfitEditorRefs.value.some(editor => editor.hasIncompleteSingle)) {
    outfitAssignmentVisible.value = false
    return
  }
  for (const { asset, units } of outfitAssignmentDrafts.value) {
    if (asset.isEnsemble && missingEnsembleAppearance(asset.appearanceDescription, asset.outfits)) {
      notify.warning(`请填写「${asset.name}」每套服装的形象描述`); return
    }
    if (asset.outfits.length < 2) continue
    const notes = asset.outfits.map(outfit => outfit.note.trim())
    if (notes.some(note => !note) || new Set(notes).size !== notes.length) { notify.warning('请填写不重复的服装备注'); return }
    if (units.some(unit => asset.outfits.filter(outfit => outfit.units.some(item => item.episodeId === unit.episodeId && item.unitNumber === unit.unitNumber)).length !== 1)) {
      notify.warning('请为每个单元分配服装'); return
    }
    asset.outfits.forEach(outfit => { outfit.note = outfit.note.trim() })
  }
  for (const { asset } of outfitAssignmentDrafts.value) {
    asset.appearanceDescriptionEnabled = true
    asset.outfits.forEach(outfit => { outfit.appearanceDescriptionEnabled = true })
  }
  finishOutfitAssignment?.(true)
  finishOutfitAssignment = null
  outfitAssignmentVisible.value = false
}

async function applyShotCharacters(shot: Shot, characters: CharacterConfig[]) {
  const episode = episodeForShot(shot)
  const candidate = { ...episode, shots: episode.shots.map(item => item.id === shot.id ? { ...item, characters } : item) }
  if (!await approveEpisodeCharacters(candidate)) return false
  shot.characters = characters
  return true
}
const globalDialogVisible = ref(false)
const pointLedgerVisible = ref(false)
const webDavSettings = ref<WebDavSettings>(loadWebDavSettings())
const webDavAction = ref<WebDavAction | null>(null)
const webDavAuthVisible = ref(false)
const pendingWebDavTransfer = ref<'upload' | 'download' | null>(null)
const webDavAuthUsername = ref('')
const webDavAuthPassword = ref('')
const webDavAuthPasswordRef = ref<{ focus: () => void } | null>(null)
const webDavAuthSubmitting = ref(false)
const webDavAuthError = ref('')
const detectionDialogVisible = ref(false)
const detectionConflictShotId = ref<string | null>(null)
const workspaceView = ref<'library' | 'editor' | 'preparation'>('library')
const preparationTarget = ref<{ groupId: string; episodeId?: string } | null>(null)
const preparationSaving = ref(false)
const preparationEpisode = computed(() => state.episodes.find(episode => episode.id === preparationTarget.value?.episodeId))
const preparationGroup = computed(() => state.episodeGroups.find(group => group.id === preparationTarget.value?.groupId))
const preparationBatch = computed<ScriptPreparation>({ get: () => preparationGroup.value!.preparation!, set: value => { preparationGroup.value!.preparation = value } })
const projectSections: { id: ProjectSection; title: string; icon: Component; filledIcon: Component }[] = [
  { id: 'projects', title: '项目', icon: ProjectFolder, filledIcon: ProjectFolderFilled },
  { id: 'history', title: '历史', icon: HistoryFolder, filledIcon: HistoryFolderFilled },
]
const projectSection = ref<ProjectSection>('projects')
const projectSearch = ref('')
const projectSearchKeyword = computed(() => projectSearch.value.trim().toLocaleLowerCase())
const projectLibraryRef = ref<HTMLElement | null>(null)
const namingEpisodeGroup = ref(false)
const episodeGroupNameDraft = ref('')
const episodeGroupNameInput = useTemplateRef<InputInstance>('episodeGroupNameInput')
const createEpisodeGroupButton = useTemplateRef<HTMLButtonElement>('createEpisodeGroupButton')
const projectScrollPositions: Record<ProjectSection, number> = { projects: 0, history: 0 }
const lastGroupEpisodes = new Map<string, string>()
const episodeSwitchDropdownRef = ref<DropdownInstance | null>(null)
const episodeSwitchVisible = ref(false)
const isDarkMode = ref(document.documentElement.classList.contains('dark'))
const shotAppearance = computed(() => resolveShotColors(state.globalConfig.appearance.shotColors))
const shotAppearanceVariables = computed(() => Object.fromEntries(
  Object.entries(shotAppearance.value[isDarkMode.value ? 'dark' : 'light']).map(([key, color]) => [`--shot-color-${key}`, color]),
))
const materialDialogMode = ref<MaterialDialogMode>('add')
const preparationMaterialTargetIds = ref<string[] | null>(null)
const materialDialogKind = ref<MaterialKind>('characters')
const editingMaterial = ref<EditingMaterial | null>(null)
const materialCharacterDraft = ref('')
const materialCharacterNoteDraft = ref('')
const materialCharacterAppearanceDraft = ref('')
const materialCharacterVoiceDraft = ref('')
const materialCharacterAssignedUnitsDraft = ref<CharacterUnit[] | undefined>()
const materialCharacterTypeDraft = ref<'ordinary' | 'main' | 'ensemble'>('ordinary')
const materialCharacterTypeManuallySelected = ref(false)
const materialCharacterIsEnsembleDraft = computed(() => materialCharacterTypeDraft.value === 'ensemble')
const materialCharacterAvailableUnitsDraft = ref<NonNullable<CharacterAsset['availableUnits']>>([])
const materialCharacterOutfitsDraft = ref<CharacterOutfit[]>([])
watch([materialCharacterTypeDraft, () => materialCharacterOutfitsDraft.value.length], ([type, count]) => {
  if (type === 'main' && count < 2 && !materialCharacterNoteDraft.value.trim()) materialCharacterNoteDraft.value = DEFAULT_OUTFIT_NAME
})
const materialEditingEpisodeId = ref<string | null>(null)
const materialEditingEpisode = computed(() => state.episodes.find(episode => episode.id === materialEditingEpisodeId.value) ?? activeEpisode.value)
const materialCharacterScopeSelection = computed({
  get: () => materialCharacterTypeDraft.value === 'main' ? [] : materialCharacterAvailableUnitsDraft.value.map(unit => [unit.episodeId, unit.unitNumber]),
  set: (value: CascaderValue | null | undefined) => { materialCharacterAvailableUnitsDraft.value = ((value ?? []) as [string, number][]).map(([episodeId, unitNumber]) => ({ episodeId, unitNumber })) },
})
const materialSceneScopeSelection = ref<[string, number][]>([])
const materialScopeEpisodes = computed(() => {
  const owner = materialEditingEpisode.value
  return owner ? state.episodes.filter(episode => owner.groupId ? episode.groupId === owner.groupId : episode.id === owner.id) : []
})
const materialScopeOptions = computed(() => {
  if (preparationMaterialTargetIds.value) return preparationBatch.value.episodes.filter(episode => materialDialogKind.value === 'characters' || (episode.action !== 'skip' && episode.units.length > 0)).map(episode => ({
    value: episode.episodeId, label: `第 ${String(episode.number).padStart(2, '0')} 集`,
    children: episode.units.map(unit => ({ value: unit.unitNumber, label: `${episode.number}-${unit.unitNumber}` })),
  }))
  return [...materialScopeEpisodes.value]
    .sort((a, b) => parseEpisodeNumber(a.title) - parseEpisodeNumber(b.title))
    .map(episode => ({ value: episode.id, label: episode.title, children: episodeCharacterUnits(episode).map(unit => ({ value: unit.unitNumber, label: `${parseEpisodeNumber(episode.title)}-${unit.unitNumber}` })) }))
})
const materialOutfitEditorRef = ref<InstanceType<typeof CharacterOutfitEditor> | null>(null)
const materialCharacterUnits = computed(() => {
  if (preparationMaterialTargetIds.value) return preparationBatch.value.episodes.flatMap(episode => episode.units
    .filter(unit => preparationMaterialTargetIds.value!.includes(unit.id))
    .map(unit => ({ episodeId: episode.episodeId, unitNumber: unit.unitNumber, label: `${episode.number}-${unit.unitNumber}`,
      voiceOnly: !materialCharacterIsEnsembleDraft.value && materialDialogMode.value === 'edit' && unit.characters.find(usage => usage.characterId === preparationBatch.value.characters.find(asset => asset.name === editingMaterial.value?.value)?.id)?.voiceOnly,
    })))
  const episode = materialEditingEpisode.value
  const asset = (episode ? assetsFor(state, episode) : []).find(item => item.name === editingMaterial.value?.value)
  return episode && asset ? characterUnits(state, episode, asset) : []
})
const materialSceneDrafts = ref<MaterialSceneDraft[]>(createMaterialSceneDrafts())
const materialSceneTransitionsReady = ref(false)
const dialogueView = ref<DialogueView>('original')
const dialogueOriginalDraft = ref('')
const dialogueReplacedDraft = ref('')
const editingEpisodeId = ref<string | null>(null)
const editingEpisodeOriginalTitle = ref('')
const editingEpisodeNumber = ref('')
const materialSceneTimeOptions: MaterialSegmentedOption<SceneTime>[] = [
  { label: '白天', value: '白天', icon: Sunny },
  { label: '深夜', value: '深夜', icon: Moon },
]
const materialSceneSpaceOptions: MaterialSegmentedOption<SceneSpace>[] = [
  { label: '室内', value: '室内', icon: Location },
  { label: '室外', value: '室外', icon: Position },
  { label: '无', value: '无', icon: CloseBold },
]
const shotViewModeOptions = computed(() => displayedShotCards.value.map(({ shot, order }) => ({
  label: `第 ${order} 条分镜${linkedCurrentShotIds.value.has(shot.id) ? '（衔接中）' : ''}`,
  value: shot.id,
  number: order,
  disabled: linkedCurrentShotIds.value.has(shot.id),
  incomplete: shot.status !== 'complete',
})))
type HighlightInputBinding = {
  textarea: HTMLTextAreaElement
  handler: () => void
  observer: ResizeObserver | null
}

const shotTimeConfirmation = shallowRef<{ shot: Shot; anchor: HTMLButtonElement } | null>(null)
let dialogueInputRef: HighlightInputBinding | null = null
let dialogueHighlightRef: HTMLElement | null = null
let materialSceneTransitionFrame: number | null = null
const fileInputRef = ref<HTMLInputElement | null>(null)
const shotListRef = ref<HTMLElement | null>(null)
const shotTextEditors = useTemplateRef<InstanceType<typeof ShotTextEditor>[]>('shotTextEditors')
const visibleShotIds = shallowRef(new Set<string>())
const focusedShotId = ref('')
const emptyShotBlocks: ShotInlineBlock[] = []
const shotDisplays = new WeakMap<Shot, ReturnType<typeof createShotDisplay>>()
const shotTimingWatchers = new Map<Shot, () => void>()
let updatingShotContent: Shot | undefined
const dataDialogVisible = ref(false)
const reviewDialogVisible = ref(false)
const dialogueDialogVisible = ref(false)
const dialogueEpisodeId = ref<string | null>(null)
const dialogueEpisode = computed(() => state.episodes.find(episode => episode.id === dialogueEpisodeId.value))
const dialogueSourceText = computed(() => stripScriptMetadata(dialogueEpisode.value?.scriptText ?? ''))
const activeReviewShot = ref<Shot | null>(null)
const activeReviewEpisodeId = ref<string | null>(null)
const reviewSummaryEpisodeId = ref<string | null>(null)
const activeGroupSummaryId = ref<string | null>(null)
const activeContactEpisodeId = ref<string | null>(null)
const contactPersonDropdowns = new Map<string, DropdownInstance>()
const showGroupSummaryAverage = ref(false)
let groupSummaryTableElement: HTMLElement | null = null
let groupSummaryTableObserver: ResizeObserver | null = null
let groupSummaryScrollEpisodeId: string | null = null
const reviewDraft = ref<PromptReview>(createPromptReview())
const reviewDrawCountMode = ref<ReviewDrawCountMode>('')
const reviewCustomDrawCount = ref<number | undefined>()
const reviewNotePrefixPath = ref<string[]>([])
const dialogueSaving = ref(false)
const remainingPoints = computed(() => state.pointInvoices
  .filter(invoice => !invoice.reimbursed)
  .reduce((total, invoice) => total + invoice.initialPoints + invoice.receivedPoints - invoiceUsedPoints(invoice), 0))
const remainingPointsLabel = computed(() => remainingPoints.value >= 1000 ? `${(remainingPoints.value / 1000).toFixed(1)}k` : String(remainingPoints.value))
const historyToday = ref(new Date())
let historyDateTimer: number | undefined
const reviewRateTexts = ['拉完了', 'NPC', '人上人', '顶级', '夯']
const reviewNoteCascaderProps = { expandTrigger: 'hover' as const }
const shotConnectionMarks = {
  [-8]: '',
  [-4]: '',
  0: '',
  4: '',
  8: '',
}

async function copyMaterialReferenceName(name: string) {
  const materialName = name.replace(/\.[a-z\d]+$/i, '').replace(/[@.]$/u, '').trim()
  if (await copyText(materialName)) notify.success('已复制素材名')
  else notify.error('复制失败')
}

const shotMaterialReferences = new WeakMap<Shot, ComputedRef<string[]>>()

function bracketMaterialReferences(text: string) {
  return Array.from(text.matchAll(/\[([^\[\]\r\n]+)\]/g), match =>
    prepareManualReferenceName(match[1].trim(), text.slice(0, match.index)))
}

function materialReferencesForShot(shot: Shot) {
  let references = shotMaterialReferences.get(shot)
  if (!references) {
    references = computed<string[]>(previous => {
      const { content, detailText } = parseFirstFrameText(protectLiteralShotReferences(shot.text, shot.inlineBlocks), shot.firstFrameMode)
      const next = [
        ...(shot.firstFrameMode ? bracketMaterialReferences(content) : []),
        ...bracketMaterialReferences(detailText),
      ]
      return previous?.length === next.length && next.every((name, index) => name === previous[index]) ? previous : next
    })
    shotMaterialReferences.set(shot, references)
  }
  return references.value
}

function collectEpisodeMaterials(episode: Episode, includeUnusedDescriptions: boolean) {
  type Occurrence = { id: string; number: string; unit: number }
  type Usage = { references: Map<number, Set<string>>; shots: Map<string, string> }
  const createUsage = (): Usage => ({ references: new Map(), shots: new Map() })
  const scenes = new Map(episode.scenes.map(asset => [sceneAssetKey(asset), createUsage()]))
  const assets = assetsFor(state, episode)
  const characters = new Map(assets.map(asset => [asset.name.trim(), createUsage()]))
  const custom = new Map<string, Usage>()
  const customReferenceShots = new Map<string, Map<string, string>>()
  const voicedCharacters = new Set<string>()
  const group = state.episodeGroups.find((group) => group.id === episode.groupId)
  const mode = group?.referenceMode ?? state.globalConfig.prompt.referenceMode
  const addReference = (usage: Usage, occurrence?: Occurrence, reference?: string) => {
    if (occurrence) usage.shots.set(occurrence.id, occurrence.number)
    if (reference === undefined) return
    const unit = occurrence?.unit ?? 0
    const names = usage.references.get(unit) ?? new Set<string>()
    names.add(reference)
    usage.references.set(unit, names)
  }
  const collectBracketReferences = (references: string[], occurrence?: Occurrence) => {
    for (const rawName of references) {
      const name = rawName.replace(/\.[a-z\d]+$/i, '').replace(/\.+$/u, '').trim()
      if (!name) continue
      const reference = formatPromptReferenceName(rawName)
      const matchedScenes = episode.scenes.filter(asset => asset.name.trim() === name || sceneReferenceName(asset) === name)
      const characterUsage = characters.get(name)
      if (occurrence) {
        for (const scene of matchedScenes) addReference(scenes.get(sceneAssetKey(scene))!, occurrence, reference)
        if (characterUsage) addReference(characterUsage, occurrence, reference)
      }
      if (!matchedScenes.length && !characterUsage) {
        const usage = custom.get(name) ?? createUsage()
        addReference(usage, occurrence, reference)
        custom.set(name, usage)
        if (occurrence) {
          const shots = customReferenceShots.get(reference) ?? new Map<string, string>()
          shots.set(occurrence.id, occurrence.number)
          customReferenceShots.set(reference, shots)
        }
      }
    }
  }
  episode.shots.forEach((shot, index) => {
    const occurrence = { id: shot.id, number: formatShotNumber(episode, index), unit: shot.unitNumber }
    shot.scenes.forEach((scene) => {
      const usage = scenes.get(sceneAssetKey(scene))
      if (!usage) return
      const reference = shot.usePositionReference
        ? mode === 'basic' ? '@' : formatPromptReferenceName(formatShotReference(episode, index, state.episodes))
        : mode === 'basic' ? `${sceneReferenceName(scene)}@` : formatPromptReferenceName(sceneReferenceName(scene))
      addReference(usage, occurrence, reference)
    })
    shot.characters.forEach((character) => {
      const name = character.name.trim()
      const usage = characters.get(name)
      if (!usage) return
      const asset = assets.find(asset => asset.name === name)
      const appearance = asset ? characterAppearance(asset, episode.id, shot, unitCharactersFor(episode, shot)) : null
      if (appearance?.description) collectBracketReferences(bracketMaterialReferences(appearance.description), occurrence)
      if (asset?.isEnsemble) {
        addReference(usage, occurrence)
        return
      }
      if (!character.voiceOnly) addReference(usage, occurrence, mode === 'basic' ? `${name}@` : formatPromptReferenceName(appearance?.referenceName ?? name))
      if (character.includeVoice) {
        voicedCharacters.add(name)
        addReference(usage, occurrence, mode === 'basic' ? `${name}@` : formatPromptReferenceName(`${name}.`))
      }
    })
    collectBracketReferences(materialReferencesForShot(shot), occurrence)
  })
  if (includeUnusedDescriptions) for (const character of assets) {
    if (character.appearanceDescriptionEnabled) collectBracketReferences(bracketMaterialReferences(character.appearanceDescription))
    character.outfits.filter(outfit => outfit.appearanceDescriptionEnabled).forEach(outfit => collectBracketReferences(bracketMaterialReferences(outfit.appearanceDescription)))
  }
  const referenceNames = (usage: Usage) => ({
    used: usage.shots.size > 0,
    shots: usage.shots,
    references: [...new Set([...usage.references].sort(([a], [b]) => a - b).flatMap(([, names]) => [...names]))]
      .sort((a, b) => Number(/\.mp3$/i.test(b)) - Number(/\.mp3$/i.test(a)))
      .map(name => ({ name })),
  })
  const referenced = referencedCharacterNames(episode)
  return {
    scenes: episode.scenes.map((asset) => ({ ...asset, ...referenceNames(scenes.get(sceneAssetKey(asset))!) })),
    characters: assets.map((asset) => {
      const usage = characters.get(asset.name.trim())!
      const item = { ...asset, ...referenceNames(usage) }
      if (!item.references.length) item.references.push({ name: asset.name })
      return { ...item, voiceReference: asset.isEnsemble ? null : item.references.find(reference => /\.mp3$/i.test(reference.name)) ?? (voicedCharacters.has(asset.name) ? { name: `${asset.name}@` } : null) }
    })
      .sort((a, b) => compareCharacterAssets(a, b, referenced)),
    custom: [...custom].map(([name, usage]) => ({ name, ...referenceNames(usage) })),
    customReferenceShots,
  }
}
const sortedEpisodeGroups = computed(() => state.episodeGroups.filter((group) => !group.archived).sort((a, b) => a.title.localeCompare(b.title, 'zh-CN', { numeric: true })))
const sortedArchivedEpisodeGroups = computed(() => state.episodeGroups
  .filter((group) => group.archived)
  .sort((a, b) => {
    const dateDiff = latestGroupProductionDate(b.id).localeCompare(latestGroupProductionDate(a.id))
    return dateDiff || state.episodeGroups.indexOf(a) - state.episodeGroups.indexOf(b)
  }))
const historicalGroupIds = computed(() => new Set(sortedArchivedEpisodeGroups.value
  .filter((group) => isHistoricalEpisodeGroup(group, latestGroupProductionDate(group.id), historyToday.value))
  .map((group) => group.id)))
const activeGroupId = computed(() => activeEpisode.value?.groupId)
const activeGroupEpisodes = computed(() => activeGroupId.value !== undefined
  ? sortEpisodesForDisplay(state.episodes.filter((episode) => episode.groupId === activeGroupId.value))
  : [])
const linkedShotsByEpisode = computed(() => new Map(activeGroupEpisodes.value
  .filter(episode => episode.showPreviousEpisodeUnit || episode.showNextEpisodeUnit)
  .map(episode => [
    episode.id,
    visibleShotCards(state, episode).filter(card => card.region !== 'current').map(card => card.shot),
  ])))
const linkedShotIds = computed(() => new Set([...linkedShotsByEpisode.value.values()].flatMap(shots => shots.map(shot => shot.id))))
const fullyLinkedEpisodes = computed(() => new Set(activeGroupEpisodes.value
  .filter(episode => isEpisodeFullyLinked(episode, linkedShotIds.value)).map(episode => episode.id)))
const episodeShotCounts = computed(() => {
  const counts = new Map<string, { shots: Shot[]; unfinished: number }>()
  const linkedIds = linkedShotIds.value
  const fullyLinked = fullyLinkedEpisodes.value
  // Give the start of a chain priority over episodes whose own shots have all been linked elsewhere.
  const episodes = [...activeGroupEpisodes.value]
    .sort((a, b) => Number(fullyLinked.has(a.id)) - Number(fullyLinked.has(b.id)))
  const countedLinkedIds = new Set<string>()
  for (const episode of episodes) {
    const shots = episode.shots.filter(shot => !linkedIds.has(shot.id))
    for (const shot of linkedShotsByEpisode.value.get(episode.id) ?? []) {
      if (countedLinkedIds.has(shot.id)) continue
      countedLinkedIds.add(shot.id)
      shots.push(shot)
    }
    if (shots.length) counts.set(episode.id, {
      shots,
      unfinished: shots.filter(shot => shot.status !== 'complete').length,
    })
  }
  return counts
})
const currentEpisodeUnfinishedCount = computed(() => episodeShotCounts.value.get(activeEpisode.value?.id ?? '')?.unfinished ?? 0)
const materialLibraryEpisode = computed(() => activeGroupEpisodes.value.find(episode => episode.id === materialLibraryEpisodeId.value))
const relativeEpisodes = computed(() => {
  const episodes = activeGroupEpisodes.value
  const index = episodes.findIndex(episode => episode.id === activeEpisode.value?.id)
  const canNavigate = (episode: Episode) => !fullyLinkedEpisodes.value.has(episode.id)
  return {
    previous: episodes.slice(0, index).reverse().find(canNavigate),
    next: episodes.slice(index + 1).find(canNavigate),
  }
})
function mergeMaterialLibraryCards<T extends {
  used: boolean
  shots: Map<string, string>
  referenceBlocks: { kind: 'audio' | 'image'; name: string }[]
}>(items: T[], getKey: (item: T) => string) {
  const cards = new Map<string, T>()
  for (const item of items) {
    const key = getKey(item)
    const existing = cards.get(key)
    if (!existing) {
      cards.set(key, item)
      continue
    }
    const references = new Map([...existing.referenceBlocks, ...item.referenceBlocks].map(reference => [`${reference.kind}:${reference.name}`, reference]))
    cards.set(key, {
      ...existing,
      used: existing.used || item.used,
      shots: new Map([...existing.shots, ...item.shots]),
      referenceBlocks: [...references.values()],
    })
  }
  return [...cards.values()].sort((a, b) => Number(b.used) - Number(a.used))
}

type EpisodeMaterials = ReturnType<typeof collectEpisodeMaterials>
const episodeMaterials = new WeakMap<Episode, { all: ComputedRef<EpisodeMaterials>; used: ComputedRef<EpisodeMaterials> }>()

const materialLibraryCardsInScope = computed(() => {
  const selectedEpisode = materialLibraryEpisode.value
  const showUnused = !selectedEpisode
  const episodes = selectedEpisode ? [selectedEpisode] : activeGroupEpisodes.value
  const episodeCards = episodes.map(episode => {
    let collection = episodeMaterials.get(episode)
    if (!collection) {
      collection = {
        all: computed(() => collectEpisodeMaterials(episode, true)),
        used: computed(() => collectEpisodeMaterials(episode, false)),
      }
      episodeMaterials.set(episode, collection)
    }
    const materials = (showUnused ? collection.all : collection.used).value
    const scenes = materials.scenes.filter(scene => showUnused || scene.used).map(scene => ({
      ...scene,
      episode,
      referenceBlocks: scene.references.map(reference => ({ ...reference, kind: /\.mp3$/i.test(reference.name) ? 'audio' as const : 'image' as const })),
    }))
    const characters = materials.characters.filter(asset => showUnused || asset.used).map(asset => ({
      ...asset,
      episode,
      outfitNames: outfitOptions(asset).map(outfit => outfit.note.trim() || '未命名服装'),
      referenceBlocks: [
        ...(asset.voiceReference ? [{ ...asset.voiceReference, kind: 'audio' as const }] : []),
        ...asset.references.filter(reference => !/\.mp3$/i.test(reference.name))
          .filter(reference => reference.name !== asset.name || asset.used && !asset.isEnsemble)
          .map(reference => {
            const name = reference.name.replace(/\.[a-z\d]+$/i, '').replace(/@$/, '')
            const label = name.startsWith(`${asset.name}（`) && name.endsWith('）') ? name.slice(asset.name.length + 1, -1)
              : name === asset.name ? asset.outfits.length > 1 ? DEFAULT_OUTFIT_NAME : asset.note.trim() || DEFAULT_OUTFIT_NAME : name
            return { ...reference, label, kind: 'image' as const }
          }),
      ],
    }))
    const props = materials.custom.flatMap(item => item.references.flatMap(reference => {
      const shots = materials.customReferenceShots.get(reference.name) ?? new Map<string, string>()
      const used = shots.size > 0
      if (!showUnused && !used) return []
      return [{
        ...item, episode, shots, used,
        referenceBlocks: [{ ...reference, kind: /\.mp3$/i.test(reference.name) ? 'audio' as const : 'image' as const }],
      }]
    }))
    return { scenes, characters, props }
  })
  return {
    scenes: mergeMaterialLibraryCards(episodeCards.flatMap(cards => cards.scenes), sceneAssetKey),
    characters: mergeMaterialLibraryCards(episodeCards.flatMap(cards => cards.characters), asset => asset.id),
    props: mergeMaterialLibraryCards(episodeCards.flatMap(cards => cards.props), item => item.referenceBlocks[0].name),
  }
})
const materialLibraryCards = computed(() => {
  const cards = materialLibraryCardsInScope.value
  const query = materialLibrarySearch.value.trim().toLocaleLowerCase()
  if (!query) return cards
  const matches = (item: { name: string; referenceBlocks: { name: string }[] }) => item.name.toLocaleLowerCase().includes(query)
    || item.referenceBlocks.some(reference => reference.name.toLocaleLowerCase().includes(query))
  return {
    scenes: cards.scenes.filter(item => matches(item) || sceneAssetLabel(item).toLocaleLowerCase().includes(query)),
    characters: cards.characters.filter(item => matches(item) || item.outfitNames.some(name => name.toLocaleLowerCase().includes(query))),
    props: cards.props.filter(matches),
  }
})
const materialLibrarySections = computed(() => materialLibraryTypes.filter(type =>
  (materialLibraryType.value === 'all' || type.id === materialLibraryType.value) && materialLibraryCards.value[type.id].length))
const projectCards = computed(() => {
  const groups = projectSection.value === 'projects'
    ? sortedEpisodeGroups.value
    : sortedArchivedEpisodeGroups.value.filter(group => historicalGroupIds.value.has(group.id))
  const archived = projectSection.value === 'projects' ? sortedArchivedEpisodeGroups.value.filter(group => !historicalGroupIds.value.has(group.id)) : []
  return [...groups, ...archived].map(group => {
    const episodes = episodesForGroup(group.id)
    const production = summarizeProductionData(episodes)
    const splits = [...new Set(episodePreviewRanges(episodes).flatMap(range => range.splitNumbers))].sort((a, b) => a - b)
    return {
      id: group.id,
      group,
      episodes,
      title: group.title,
      fullName: group.fullName.trim(),
      dateRange: production.dates.length ? `${production.dates[0].slice(2)} ~ ${production.dates[production.dates.length - 1].slice(2)}` : '未设置制作日期',
      originalNumbers: episodes.map(formatEpisodeSummaryNumber).join(', '),
      contacts: episodes.filter(episode => episode.contactPerson).map(episode => `${formatEpisodeSummaryNumber(episode)} · ${episode.contactPerson}`),
      splitNumbers: splits.map(number => String(number).padStart(2, '0')).join(', '),
      splitCount: splits.length,
      totalCost: production.totalCost,
      averageEpisodeCost: production.averageEpisodeCost,
    }
  }).filter(card => projectSearchKeyword.value === '绩效'
    ? card.group.results.playCount > 0 || card.group.results.commission > 0
    : !projectSearchKeyword.value || [card.title, card.fullName, card.originalNumbers, card.splitNumbers]
      .some(value => value.toLocaleLowerCase().includes(projectSearchKeyword.value)))
})
const detectionConflictShot = computed(() => state.episodes.flatMap(episode => episode.shots).find(shot => shot.id === detectionConflictShotId.value) ?? null)
const dialogueOutputDraft = computed({
  get: () => dialogueView.value === 'replaced' ? dialogueReplacedDraft.value : dialogueOriginalDraft.value,
  set: (value: string) => {
    if (dialogueView.value === 'original') {
      dialogueOriginalDraft.value = value
    }
  },
})
const highlightedDialogueText = computed(() => {
  const text = dialogueOutputDraft.value || ' '
  const replacementTerms = dialogueView.value === 'original'
    ? Array.from(new Set(state.globalConfig.dialogueExtraction.replacementRules
      .map((rule) => rule.forbidden)
      .map((term) => term.trim())
      .filter(Boolean)))
      .sort((a, b) => b.length - a.length)
    : []

  return text
    .split('\n')
    .map((line) => {
      const highlightedLine = highlightDialogueReplacements(line, replacementTerms)
      return countNonPunctuationCharacters(line) > 9
        ? `<mark class="dialogue-length-warning">${highlightedLine}</mark>`
        : highlightedLine
    })
    .join('\n')
})
const detectionConflict = computed(() => detectionConflictShot.value?.pendingDetection ?? null)
const reviewNoteCascaderOptions = computed(() => {
  const categories = new Map<string, Array<{ value: string; label: string }>>()

  state.globalConfig.dataCollection.reviewNotePrefixOptions.forEach((option) => {
    const children = categories.get(option.category) ?? []
    children.push({ value: option.label, label: option.label })
    categories.set(option.category, children)
  })

  return Array.from(categories, ([category, children]) => ({
    value: category,
    label: category,
    children,
  }))
})
const reviewSummaryEpisode = computed(() => groupSummaryEpisodes.value.find((episode) => episode.id === reviewSummaryEpisodeId.value) ?? null)
const activeReviewEpisode = computed(() => state.episodes.find((episode) => episode.id === activeReviewEpisodeId.value) ?? null)
const dataDialogGroupTitle = computed(() => activeGroupSummary.value?.title ?? '')
const activeGroupSummary = computed(() => state.episodeGroups.find((group) => group.id === activeGroupSummaryId.value) ?? null)
const groupProductionOptions = computed(() => activeGroupSummary.value ?? state.globalConfig.prompt)
const referenceModeOptions = [
  { label: '基础', value: 'basic' },
  { label: '详细', value: 'detailed' },
]
const groupResultTiers = [
  { playCount: 2000, commission: 500, label: '500元丨2千万' },
  { playCount: 5000, commission: 1000, label: '1000元丨5千万' },
  { playCount: 10000, commission: 2000, label: '2000元丨1亿' },
  { playCount: 20000, commission: 3000, label: '3000元丨2亿' },
  { playCount: 50000, commission: 4000, label: '4000元丨5亿' },
]
const groupResultTier = computed(() => groupResultTiers.find((tier) => tier.playCount === activeGroupSummary.value?.results.playCount && tier.commission === activeGroupSummary.value?.results.commission))
const groupResultPlaceholder = computed(() => {
  const results = activeGroupSummary.value?.results
  return results && (results.playCount || results.commission)
    ? `${results.commission}元丨${results.playCount >= 10000 ? `${results.playCount / 10000}亿` : `${results.playCount}万`}（原数据）`
    : '选择档位'
})
const pendingResults = computed(() => pendingGroupResults(state.episodeGroups))
const groupSummaryEpisodes = computed(() => activeGroupSummaryId.value ? episodesForGroup(activeGroupSummaryId.value) : [])
const contactEditableIds = computed(() => contactEditableEpisodeIds(state.episodes))
const promptProfileOptions = computed(() => state.globalConfig.prompt.profiles.map((profile) => ({
  label: profile.name,
  value: profile.id,
})))
const groupPromptProfileId = computed<string>({
  get: () => activePromptProfile(state.globalConfig, activeGroupSummary.value?.promptProfileId).id,
  set: (profileId) => {
    const normalizedProfileId = activePromptProfile(state.globalConfig, profileId).id

    if (activeGroupSummary.value) {
      activeGroupSummary.value.promptProfileId = normalizedProfileId
    }
  },
})
const reviewShotNumber = computed(() => {
  const shot = activeReviewShot.value
  const episode = activeReviewEpisode.value
  const index = shot ? episode?.shots.findIndex((item) => item.id === shot.id) ?? -1 : -1

  if (!shot || !episode || index < 0) {
    return ''
  }

  return formatShotNumber(episode, index)
})
const reviewSummaryRows = computed(() => {
  const episode = reviewSummaryEpisode.value

  return episode?.shots.map((shot, index) => ({
    shot,
    index: formatShotNumber(episode, index),
    rating: shot.review.rating,
    ratingText: shot.review.rating ? `${shot.review.rating} 星` : '未评分',
    drawCount: shot.review.drawCount,
    noteText: formatReviewNote(shot.review),
  })) ?? []
})
const reviewSummary = computed(() => summarizeShots(reviewSummaryEpisode.value?.shots ?? []))
const reviewProductionData = computed(() => reviewSummaryEpisode.value ? productionDataFor(reviewSummaryEpisode.value) : null)
const episodeTotalCost = computed(() => reviewProductionData.value?.totalCost ?? 0)
const materialDialogTitle = computed(() => {
  const action = materialDialogMode.value === 'add' ? '添加' : '修改'
  return `${action}${materialDialogKind.value === 'characters' ? '角色' : '场景素材'}`
})
const materialDialogConfirmText = computed(() => materialDialogMode.value === 'add' ? '添加' : '保存')
const shouldShowMaterialCharacters = computed(() => materialDialogKind.value === 'characters')
const shouldShowMaterialScenes = computed(() => materialDialogKind.value === 'scenes')
const groupSummarySubtitle = computed(() => {
  const episodeNumbers = groupSummaryEpisodes.value.map(formatEpisodeSummaryNumber).join('/')
  return `${episodeNumbers || '无'}，共${groupSummaryEpisodes.value.length}集`
})
const groupSummaryStats = computed(() => summarizeEpisodeGroup(groupSummaryEpisodes.value))
const displayedSummaryStats = computed(() => reviewSummaryEpisode.value ? reviewSummary.value : groupSummaryStats.value)
const groupProductionSummary = computed(() => summarizeProductionData(groupSummaryEpisodes.value))
const groupSummaryRows = computed(() => groupSummaryEpisodes.value.map((episode) => {
  const summary = summarizeShots(episode.shots)
  const data = productionDataFor(episode)

  return {
    id: episode.id,
    isSummary: false,
    episode,
    episodeNumber: formatEpisodeSummaryNumber(episode),
    title: episode.title,
    total: summary.total,
    drawTotal: summary.drawTotal,
    averageText: summary.averageValue ? `${summary.averageValue} 星` : '未评分',
    averageDrawRate: summary.averageDrawRate,
    totalCost: formatPointCost(data.totalCost),
  }
}))
const groupSummaryTableRows = computed(() => [
  ...groupSummaryRows.value,
  {
    id: 'summary',
    isSummary: true,
    episode: null,
    episodeNumber: '汇总',
    title: `共 ${groupSummaryEpisodes.value.length} 集`,
    total: groupSummaryStats.value.total,
    drawTotal: groupSummaryStats.value.drawTotal,
    averageText: groupSummaryStats.value.averageValue ? `${groupSummaryStats.value.averageValue} 星` : '未评分',
    averageDrawRate: groupSummaryStats.value.averageDrawRate,
    totalCost: groupProductionSummary.value.totalCost,
  },
])

function groupSummaryRowClass({ row }: { row: { isSummary?: boolean } }) {
  return row.isSummary ? 'group-summary-total-row' : ''
}

function changeExpandedSummary(row: { id: string; isSummary: boolean }) {
  if (!row.isSummary) reviewSummaryEpisodeId.value = reviewSummaryEpisodeId.value === row.id ? null : row.id
}

function restoreGroupSummaryPosition() {
  if (!dataDialogVisible.value) return
  const wrapper = groupSummaryTableElement?.querySelector<HTMLElement>('.el-scrollbar__wrap')
  if (!wrapper) return
  const row = groupSummaryScrollEpisodeId
    ? groupSummaryTableElement!.querySelector(`[data-summary-episode="${groupSummaryScrollEpisodeId}"]`)?.closest('tr')
    : null
  if (row) wrapper.scrollTop += row.getBoundingClientRect().top - wrapper.getBoundingClientRect().top
  else wrapper.scrollTop = 0
  groupSummaryScrollEpisodeId = null
}

function setGroupSummaryTableRef(table: unknown) {
  const element = (table as { $el?: HTMLElement } | null)?.$el ?? null
  if (element === groupSummaryTableElement) return
  groupSummaryTableObserver?.disconnect()
  groupSummaryTableElement = element
  if (!element) return
  const update = () => { showGroupSummaryAverage.value = element.clientWidth >= 800 }
  update()
  groupSummaryTableObserver = new ResizeObserver(update)
  groupSummaryTableObserver.observe(element)
}

function summarizeShots(shots: Shot[]) {
  const ratedShots = shots.filter((shot) => shot.review.rating > 0)
  const ratingTotal = ratedShots.reduce((total, shot) => total + shot.review.rating, 0)
  const drawTotal = shots.reduce((total, shot) => total + shot.review.drawCount, 0)
  const drawSuccessRateValue = drawTotal ? Math.round((shots.length / drawTotal) * 100) : 0

  return {
    total: shots.length,
    averageValue: ratedShots.length ? Number((ratingTotal / ratedShots.length).toFixed(1)) : 0,
    drawTotal,
    drawSuccessRateValue,
    averageDrawRate: `${drawSuccessRateValue}%`,
  }
}

function summarizeEpisodeGroup(episodes: Episode[]) {
  const summary = summarizeShots(episodes.flatMap((episode) => episode.shots))
  const episodeAverages = episodes
    .map((episode) => summarizeShots(episode.shots).averageValue)
    .filter((average) => average > 0)

  return {
    ...summary,
    averageValue: episodeAverages.length
      ? Number((episodeAverages.reduce((total, average) => total + average, 0) / episodeAverages.length).toFixed(1))
      : 0,
  }
}

function summarizeProductionData(episodes: Episode[]) {
  const totalCost = episodes.reduce((total, episode) => total + productionDataFor(episode).totalCost, 0)
  const dates = Array.from(new Set(episodes
    .map((episode) => normalizeDateString(productionDataFor(episode).productionDate))
    .filter((date): date is string => Boolean(date))))
    .sort()

  return {
    dates,
    episodeCount: episodes.length,
    averageEpisodeCost: formatPointCost(episodes.length ? totalCost / episodes.length : 0),
    totalCostValue: totalCost,
    totalCost: formatPointCost(totalCost),
    dateRange: dates.length ? `${formatMonthDayWithSeparator(dates[0])} 至 ${formatMonthDayWithSeparator(dates[dates.length - 1])}` : '未设置',
    productionDays: `${dates.length} 天`,
  }
}

function formatPointCost(value: number) {
  return Math.max(0, value).toFixed(1)
}

function productionDataFor(episode: Episode) {
  return effectiveProductionData(episode, state.pointInvoices)
}

function formatSummaryProductionDate() {
  if (!reviewSummaryEpisode.value) return groupProductionSummary.value.dateRange
  const date = normalizeDateString(reviewProductionData.value?.productionDate ?? '')
  return date ? `${date.slice(5, 7)}月${date.slice(8, 10)}日` : '未设置'
}

function formatMonthDayWithSeparator(value: string) {
  const [, month, day] = value.split('-')
  return `${month}-${day}`
}

function formatEpisodeSummaryNumber(episode: Episode) {
  const number = parseEpisodeNumber(episode.title)
  return number ? pad2(number) : episode.title
}

function openGlobalDialog() {
  globalDialogVisible.value = true
}

function mapPromptProfileId(
  profileId: unknown,
  sourceConfig: GlobalConfig,
  targetConfig: GlobalConfig,
) {
  const sourceProfile = activePromptProfile(sourceConfig, typeof profileId === 'string' ? profileId : undefined)
  const sourceIndex = sourceConfig.prompt.profiles.findIndex((profile) => profile.id === sourceProfile.id)
  return targetConfig.prompt.profiles.find((profile) => profile.id === sourceProfile.id)?.id
    ?? targetConfig.prompt.profiles.find((profile) => profile.name === sourceProfile.name)?.id
    ?? targetConfig.prompt.profiles[sourceIndex]?.id
    ?? activePromptProfile(targetConfig).id
}

function saveGlobalConfig(config: GlobalConfig) {
  const previousConfig = state.globalConfig
  const nextConfig = cloneGlobalConfig(config)
  renameEpisodeContacts(state.episodes, previousConfig.dataCollection.contactPersonOptions, nextConfig.dataCollection.contactPersonOptions)
  state.episodeGroups.forEach((group) => {
    group.promptProfileId = activePromptProfile(nextConfig, group.promptProfileId).id
  })
  state.globalConfig = nextConfig
}

function setContactPersonDropdownRef(id: string, dropdown: unknown) {
  if (dropdown) contactPersonDropdowns.set(id, dropdown as DropdownInstance)
  else contactPersonDropdowns.delete(id)
}

function selectEpisodeContactPerson(episode: Episode, value: unknown) {
  if (!contactEditableIds.value.has(episode.id) || typeof value !== 'string') return
  if (value && !state.globalConfig.dataCollection.contactPersonOptions.some((option) => option.label === value)) return
  episode.contactPerson = value
  activeContactEpisodeId.value = null
}

function isHistoricalContactPerson(episode: Episode) {
  return episode.contactPerson && !state.globalConfig.dataCollection.contactPersonOptions.some((option) => option.label === episode.contactPerson)
}

function handleContactDropdownVisibleChange(id: string, visible: boolean) {
  if (visible) activeContactEpisodeId.value = id
  else if (activeContactEpisodeId.value === id) activeContactEpisodeId.value = null
}

function closeContactPersonDropdown() {
  if (activeContactEpisodeId.value) contactPersonDropdowns.get(activeContactEpisodeId.value)?.handleClose()
  activeContactEpisodeId.value = null
}

function handleContactDropdownEscape(event: KeyboardEvent) {
  if (event.key !== 'Escape' || !activeContactEpisodeId.value) return
  event.preventDefault()
  event.stopImmediatePropagation()
  closeContactPersonDropdown()
}

function openPointLedger() {
  pointLedgerVisible.value = true
}

function savePointInvoices(invoices: PointInvoice[]) {
  state.pointInvoices = invoices
}

async function persistWebDavSettings(settings: WebDavSettings) {
  const identity = webDavTargetIdentity(settings)
  const normalized = saveWebDavSettings({
    ...settings,
    lastSyncedAt: (await readSyncTarget(props.repository, identity)).lastCompleteAt,
  })
  webDavSettings.value = normalized
  return normalized
}

async function saveWebDavConnection(settings: WebDavSettings) {
  try {
    await persistWebDavSettings(settings)
    notify.success('WebDAV 连接设置已保存')
    globalDialogVisible.value = false
  } catch (error) { notifyWebDavError(error) }
}

function requestWebDavTransfer(action: 'upload' | 'download') {
  if (webDavAction.value || webDavAuthVisible.value || webDavAuthSubmitting.value) return
  const settings = webDavSettings.value
  if (!settings.baseUrl.trim() || !settings.username.trim()) {
    openGlobalDialog()
    notify.info('请先配置 WebDAV 地址和用户名')
    return
  }
  if (settings.password) {
    void (action === 'upload' ? uploadToWebDav(settings) : downloadFromWebDav(settings))
    return
  }
  webDavAuthUsername.value = settings.username
  pendingWebDavTransfer.value = action
  webDavAuthVisible.value = true
}

function closeWebDavAuth() {
  if (webDavAuthSubmitting.value) return
  webDavAuthVisible.value = false
  pendingWebDavTransfer.value = null
  webDavAuthPassword.value = ''
  webDavAuthError.value = ''
}

async function continueWebDavTransfer(event: SubmitEvent) {
  if (webDavAuthSubmitting.value || !pendingWebDavTransfer.value) return
  webDavAuthError.value = ''
  const form = new FormData(event.target as HTMLFormElement)
  webDavAuthSubmitting.value = true
  try {
    const settings = normalizeWebDavSettings({
      ...webDavSettings.value,
      username: String(form.get('username') ?? ''),
      password: String(form.get('password') ?? ''),
    })
    await new WebDavClient(settings).test()
    const action = pendingWebDavTransfer.value
    webDavAuthSubmitting.value = false
    closeWebDavAuth()
    await (action === 'upload' ? uploadToWebDav(settings) : downloadFromWebDav(settings))
  } catch (error) {
    webDavAuthError.value = error instanceof Error ? error.message : 'WebDAV 验证失败'
  } finally {
    webDavAuthSubmitting.value = false
  }
}

async function confirmWebDavItems(items: TransferItem[], deleting = false) {
  try {
    await ElMessageBox.confirm(
      items.map((item) => `${item.title}（${item.path}）：${item.reason}`).join('\n'),
      deleting ? '确认删除云端分组' : '确认覆盖云端文件',
      { type: 'warning', confirmButtonText: deleting ? '删除云端文件' : '覆盖列出的文件', cancelButtonText: '保留云端文件', customClass: 'webdav-confirm-dialog' },
    )
    return true
  } catch { return false }
}

async function testWebDav(settings: WebDavSettings) {
  if (webDavAction.value) return
  webDavAction.value = 'test'
  try {
    await new WebDavClient(await persistWebDavSettings(settings)).test()
    notify.success('WebDAV 连接成功')
  } catch (error) { notifyWebDavError(error) }
  finally { webDavAction.value = null }
}

async function uploadToWebDav(settings: WebDavSettings) {
  if (webDavAction.value) return
  webDavAction.value = 'upload'
  try {
    if (!await saveNow()) return
    const normalized = await persistWebDavSettings(settings)
    // Snapshot the whole operation, so edits during network requests are left for the next upload.
    const snapshot = JSON.parse(JSON.stringify(state)) as AppState
    const result = await uploadDataFiles(new WebDavClient(normalized), buildDataFiles(snapshot), {
      repository: props.repository,
      identity: webDavTargetIdentity(normalized),
      confirmOverwrite: (items) => confirmWebDavItems(items),
      confirmDelete: (items) => confirmWebDavItems(items, true),
      isGroupPresent: (path) => state.episodeGroups.some((group) => groupFilePath(group.id) === path),
    })
    await persistWebDavSettings(normalized)
    notifyWebDavTransferResults('WebDAV 上传', result.results, result.complete)
  } catch (error) { notifyWebDavError(error) }
  finally { webDavAction.value = null }
}

async function downloadFromWebDav(settings: WebDavSettings) {
  if (webDavAction.value) return
  webDavAction.value = 'download'
  try {
    if (!await saveNow()) return
    const normalized = await persistWebDavSettings(settings)
    const before = canonicalJson({ groups: state.episodeGroups, episodes: state.episodes, config: state.globalConfig, pointInvoices: state.pointInvoices })
    const downloaded = await downloadDataFiles(new WebDavClient(normalized))
    const next = mergeDownloadedFiles(state, downloaded.files)
    try {
      await ElMessageBox.confirm(
        '将下载云端项目，替换本地同 ID 项目、全局设置和积分记录。本地独有项目保留。是否继续？',
        '从 WebDAV 下载',
        { type: 'warning', confirmButtonText: '下载并替换', showCancelButton: false },
      )
    } catch { return }
    if (before !== canonicalJson({ groups: state.episodeGroups, episodes: state.episodes, config: state.globalConfig, pointInvoices: state.pointInvoices })) {
      throw new Error('下载期间本地数据已变化，请重新下载后确认')
    }
    await replaceState(next, {
      identity: webDavTargetIdentity(normalized),
      update: (target) => acceptDownloadedFiles(target, downloaded.files, downloaded.remote),
    })
    await persistWebDavSettings(normalized)
    notify.success('WebDAV 下载完成，已保留项目及单集 ID')
  } catch (error) { notifyWebDavError(error) }
  finally { webDavAction.value = null }
}

function notifyWebDavError(error: unknown) {
  const message = error instanceof Error ? error.message : 'WebDAV 操作失败'
  notify.error(message)
}

function notifyWebDavTransferResults(operation: string, results: TransferResult[], complete: boolean) {
  const changed = results.filter((item) => item.status === 'uploaded' || item.status === 'downloaded' || item.status === 'deleted').length
  const unchanged = results.filter((item) => item.status === 'unchanged').length
  const unfinished = results.filter((item) => item.status === 'failed' || item.status === 'skipped')
  const summary = `${operation}${complete ? '完成' : '未全部完成'}：已处理 ${changed}，未变化 ${unchanged}`
  if (complete) {
    notify.success(summary)
    return
  }
  const details = unfinished.map((item) => `${item.title}：${item.message}`).join('；')
  notify.warning(`${summary}；${details || '请重试'}`)
}

function setDarkMode(value: boolean) {
  isDarkMode.value = value
  document.documentElement.classList.toggle('dark', value)
}

function isArchivedEpisodeGroupId(id: string | null) {
  return Boolean(id && state.episodeGroups.some((group) => group.id === id && group.archived))
}

function rememberProjectScroll() {
  projectScrollPositions[projectSection.value] = projectLibraryRef.value?.scrollTop ?? 0
}

function selectProjectSection(section: ProjectSection) {
  projectSection.value = section
  void nextTick(() => { if (projectLibraryRef.value) projectLibraryRef.value.scrollTop = projectScrollPositions[section] })
}

function returnToLibrary() {
  handleEpisodeSwitchVisibleChange(false)
  cancelAnimationFrame(shotScrollAnimation)
  workspaceView.value = 'library'
  void nextTick(() => { if (projectLibraryRef.value) projectLibraryRef.value.scrollTop = projectScrollPositions[projectSection.value] })
}

function enterEpisodeWorkspace(episode: Episode) {
  selectEpisode(episode)
  workspaceView.value = 'editor'
  void nextTick(scrollToCurrentEpisodeStart)
}

function openPreparation() {
  const episode = activeEpisode.value
  const group = state.episodeGroups.find(group => group.id === episode?.groupId)
  if (group) openGroupPreparation(group, episode)
}

function openGroupPreparation(group: EpisodeGroup, episode?: Episode) {
  preparationTarget.value = { groupId: group.id, episodeId: episode?.id }
  const target = preparationGroup.value!
  if (!target.preparation) target.preparation = createPreparation(state, episode, group.id)
  preparationBatch.value.materialView = 'character'
  const prepared = preparationBatch.value.episodes.find(ep => ep.episodeId === episode?.id)
  if (prepared && !preparationBatch.value.selectedUnitId) preparationBatch.value.selectedUnitId = prepared.units[0]?.id ?? null
  workspaceView.value = 'preparation'
}

async function leavePreparation() {
  if (!await saveNow()) return
  const episode = preparationEpisode.value ?? state.episodes.find(episode => episode.groupId === preparationTarget.value?.groupId)
  if (episode) {
    selectEpisode(episode)
    workspaceView.value = 'editor'
  } else {
    returnToLibrary()
  }
}

async function applyPreparation() {
  preparationSaving.value = true
  try {
    const names = preparationBatch.value.characters.map(asset => asset.name.trim())
    if (new Set(names).size !== names.length) throw new Error('角色名称不能重复')
    for (const asset of preparationBatch.value.characters) {
      if (!asset.name.trim()) throw new Error('请填写角色名称')
      if (asset.outfits.length > 1) {
        const notes = asset.outfits.map(outfit => outfit.note.trim())
        if (notes.some(note => !note) || new Set(notes).size !== notes.length) throw new Error(`请为 ${asset.name} 填写不为空且不重复的服装备注`)
      }
    }
    const next = preparationState(state, preparationBatch.value, preparationGroup.value!.id)
    await replaceState(next)
    workspaceView.value = 'editor'
    notify.success('已应用剧本、素材与分镜')
  } catch (error) {
    notify.warning(error instanceof Error ? error.message : '应用失败，请重试')
  } finally {
    preparationSaving.value = false
  }
}

async function copyProjectFullName(name: string) {
  if (await copyText(name)) notify.success('已复制全称')
  else notify.error('复制失败')
}

function openProjectCard(card: { group: EpisodeGroup; episodes: Episode[] }, event?: Event) {
  if (event?.target instanceof Element) {
    if (event.target.closest('button, .el-dropdown, .rename-inline')) return
  }
  if (!card.episodes.length) {
    openGroupPreparation(card.group)
    return
  }
  const episode = card.episodes.find(episode => episode.id === lastGroupEpisodes.get(card.group.id)) ?? card.episodes[0]
  enterEpisodeWorkspace(episode)
}

function selectEpisode(episode: Episode) {
  state.activeEpisodeId = episode.id
}

function switchActiveEpisode(episodeId: string) {
  const episode = activeGroupEpisodes.value.find((item) => item.id === episodeId)
  if (episode) selectEpisode(episode)
  episodeSwitchDropdownRef.value?.handleClose()
}

function setEpisodeBadgeCompletion(event: Event, episodeId: string, status: Shot['status']) {
  event.stopPropagation()
  for (const shot of episodeShotCounts.value.get(episodeId)?.shots ?? []) shot.status = status
}

function switchRelativeEpisode(offset: -1 | 1) {
  const episode = offset < 0 ? relativeEpisodes.value.previous : relativeEpisodes.value.next
  if (episode) selectEpisode(episode)
}

function hasEpisodesInGroup(groupId: string) {
  return state.episodes.some((episode) => episode.groupId === groupId)
}

function switchActiveEpisodeGroup(groupId: string) {
  const episode = episodesForGroup(groupId)[0]
  if (episode) selectEpisode(episode)
}

function latestGroupProductionDate(groupId: string) {
  return groupProductionDate(groupId, state.episodes, state.pointInvoices)
}

function refreshHistoryDate() {
  const now = new Date()
  historyToday.value = now
  window.clearTimeout(historyDateTimer)
  const midnight = new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1)
  historyDateTimer = window.setTimeout(refreshHistoryDate, midnight.getTime() - now.getTime())
}

function handleHistoryVisibilityChange() {
  if (document.visibilityState === 'visible') refreshHistoryDate()
}

function episodeSortTitle(episode: Episode) {
  return editingEpisodeId.value === episode.id ? editingEpisodeOriginalTitle.value : episode.title
}

function sortEpisodesForDisplay(episodes: Episode[]) {
  return episodes.slice().sort((a, b) => episodeSortTitle(a).localeCompare(episodeSortTitle(b), 'zh-CN', { numeric: true }))
}

function episodesForGroup(groupId: string) {
  return sortEpisodesForDisplay(state.episodes.filter((episode) => episode.groupId === groupId))
}

function normalizeDateString(value: string) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) {
    return null
  }

  const date = parseDateString(value)
  return date && formatDateString(date) === value ? value : null
}

function parseDateString(value: string) {
  const [year, month, day] = value.split('-').map(Number)
  const date = new Date(year, month - 1, day)

  return Number.isFinite(date.getTime()) ? date : null
}

function formatDateString(date: Date) {
  return `${date.getFullYear()}-${pad2(date.getMonth() + 1)}-${pad2(date.getDate())}`
}

function pad2(value: number) {
  return String(value).padStart(2, '0')
}

function parseEpisodeNumber(title: string) {
  const match = title.match(/\d+/)
  const value = match ? Number(match[0]) : 0
  return Number.isFinite(value) && value > 0 ? value : 0
}

function getEpisodeGroupTitle(groupId: string | null | undefined) {
  return state.episodeGroups.find((group) => group.id === groupId)?.title ?? ''
}

function sceneAssetLabel(scene: SceneAsset) {
  return [scene.time, scene.space === '无' ? '' : scene.space, scene.name].filter(Boolean).join(' · ')
}

function filterEpisodeNumberInput(value: string) {
  return value.replace(/\D/g, '')
}

function getEpisodeNumberDraft(title: string) {
  return title.match(/\d+/)?.[0] ?? ''
}

function isEpisodeNumberUsed(groupId: string | null, episodeNumber: number, excludedEpisodeId?: string) {
  return state.episodes.some((item) => (
    item.id !== excludedEpisodeId
    && item.groupId === groupId
    && parseEpisodeNumber(item.title) === episodeNumber
  ))
}

function finishEpisodeRename(episode: Episode) {
  const episodeNumber = Number(editingEpisodeNumber.value)

  if (!editingEpisodeNumber.value || !Number.isSafeInteger(episodeNumber) || episodeNumber <= 0) {
    notify.warning('请输入正整数集号')
    return
  }

  if (isEpisodeNumberUsed(episode.groupId, episodeNumber, episode.id)) {
    notify.warning(`当前项目已存在${formatEpisodeTitle(episodeNumber)}`)
    return
  }

  episode.title = formatEpisodeTitle(episodeNumber)

  editingEpisodeId.value = null
  editingEpisodeOriginalTitle.value = ''
  editingEpisodeNumber.value = ''
}

function cancelEpisodeRename(episode: Episode) {
  episode.title = editingEpisodeOriginalTitle.value || episode.title

  editingEpisodeId.value = null
  editingEpisodeOriginalTitle.value = ''
  editingEpisodeNumber.value = ''
}

function startEpisodeGroupName() {
  namingEpisodeGroup.value = true
  void nextTick(() => episodeGroupNameInput.value?.focus())
}

function cancelEpisodeGroupName(restoreFocus = false) {
  namingEpisodeGroup.value = false
  episodeGroupNameDraft.value = ''
  if (restoreFocus) void nextTick(() => createEpisodeGroupButton.value?.focus())
}

function addEpisodeGroup() {
  const title = episodeGroupNameDraft.value.trim()
  if (!title) return
  const group = createEpisodeGroup(state.globalConfig.prompt.activeProfileId)
  group.title = title
  state.episodeGroups.push(group)
  cancelEpisodeGroupName()
  openGroupPreparation(group)
}

function handleEpisodeSwitchVisibleChange(visible: boolean) {
  episodeSwitchVisible.value = visible
  if (visible) return
  const editing = activeGroupEpisodes.value.find(episode => episode.id === editingEpisodeId.value)
  if (editing) cancelEpisodeRename(editing)
}

function handleShotTimeConfirmationPointerDown(event: PointerEvent) {
  const target = event.target
  const confirmation = shotTimeConfirmation.value
  if (confirmation && target instanceof Element && !confirmation.anchor.contains(target) && !target.closest('.el-popconfirm')) {
    shotTimeConfirmation.value = null
  }
}

function handleShotTimeConfirmationKeydown(event: KeyboardEvent) {
  if (event.key === 'Escape') shotTimeConfirmation.value = null
}

function setDialogueHighlightRef(element: unknown) {
  dialogueHighlightRef = element instanceof HTMLElement ? element : null
  syncDialogueHighlightScroll()
}

function setDialogueInputRef(input: unknown) {
  const current = dialogueInputRef

  if (!input || typeof input !== 'object') {
    current?.textarea.removeEventListener('scroll', current.handler)
    current?.observer?.disconnect()
    dialogueInputRef = null
    return
  }

  const candidate = input as { textarea?: HTMLTextAreaElement; $el?: HTMLElement }
  const textarea = candidate.textarea ?? candidate.$el?.querySelector('textarea') ?? null

  if (!textarea || current?.textarea === textarea) {
    syncDialogueHighlightScroll()
    return
  }

  current?.textarea.removeEventListener('scroll', current.handler)
  current?.observer?.disconnect()
  const handler = () => syncDialogueHighlightScroll()
  const observer = typeof ResizeObserver === 'undefined'
    ? null
    : new ResizeObserver(syncDialogueHighlightScroll)
  textarea.addEventListener('scroll', handler, { passive: true })
  observer?.observe(textarea)
  dialogueInputRef = { textarea, handler, observer }
  syncDialogueHighlightScroll()
}

function syncDialogueHighlightScroll() {
  if (!dialogueInputRef || !dialogueHighlightRef) {
    return
  }

  dialogueHighlightRef.scrollTop = dialogueInputRef.textarea.scrollTop
  dialogueHighlightRef.scrollLeft = dialogueInputRef.textarea.scrollLeft
}

watch(displayedShotCards, cards => {
  const shots = new Set(cards.map(card => card.shot))
  for (const [shot, stop] of shotTimingWatchers) {
    if (shots.has(shot)) continue
    stop()
    shotTimingWatchers.delete(shot)
  }
  for (const shot of shots) {
    if (shotTimingWatchers.has(shot)) continue
    shotTimingWatchers.set(shot, watch(
      [() => shot.text, () => shot.inlineBlocks, () => shot.firstFrameMode, shotDisplay(shot).timingNames],
      () => { if (updatingShotContent !== shot) syncShotTimingSegments(shot) },
      { flush: 'sync' },
    ))
  }
}, { immediate: true })

watch([shotListRef, () => displayedShotCards.value.map(card => card.shot.id).join('\u0000')], ([list], _, onCleanup) => {
  if (!list) {
    visibleShotIds.value = new Set()
    focusedShotId.value = ''
    return
  }
  const rows = [...list.querySelectorAll<HTMLElement>('.shot-row')]
  const narrow = window.matchMedia('(max-width: 760px)')
  let observer: IntersectionObserver
  function observe() {
    observer?.disconnect()
    observer = new IntersectionObserver(entries => {
      const visible = new Set(visibleShotIds.value)
      for (const entry of entries) {
        const row = entry.target as HTMLElement
        const id = row.dataset.shotId!
        if (entry.isIntersecting) visible.add(id)
        else {
          if (narrow.matches && !row.classList.contains('is-viewport-placeholder')) {
            row.style.setProperty('--shot-placeholder-height', `${entry.boundingClientRect.height}px`)
          }
          visible.delete(id)
        }
      }
      visibleShotIds.value = visible
    }, { root: narrow.matches ? null : list, rootMargin: '140px 0px' })
    rows.forEach(row => observer.observe(row))
  }
  const ids = new Set(rows.map(row => row.dataset.shotId!))
  visibleShotIds.value = new Set([...visibleShotIds.value].filter(id => ids.has(id)))
  if (!ids.has(focusedShotId.value)) focusedShotId.value = ''
  observe()
  narrow.addEventListener('change', observe)
  onCleanup(() => {
    observer.disconnect()
    narrow.removeEventListener('change', observe)
  })
}, { flush: 'post' })

watch(
  () => activeEpisode.value,
  (episode, previousEpisode) => {
    if (!episode) return
    if (episode.groupId !== previousEpisode?.groupId) {
      materialLibraryType.value = 'all'
      materialLibrarySearch.value = ''
    }
    if (previousEpisode && episode.id !== previousEpisode.id) materialLibraryEpisodeId.value = episode.id
    initializeSharedCharacters(state, episode)
    if (episode.groupId) lastGroupEpisodes.set(episode.groupId, episode.id)
  },
  { immediate: true },
)

watch(
  () => state.activeEpisodeId,
  (episodeId, previousEpisodeId) => {
    if (episodeId !== previousEpisodeId) {
      cancelAnimationFrame(shotScrollAnimation)
      setNeighborScrollPadding(0)
      resetSingleExpandedView()
      void nextTick(() => {
        if (shotListRef.value) {
          scrollToCurrentEpisodeStart()
        }
      })
    }
  },
)

watch(
  () => JSON.stringify(state.episodes.map(({ id, groupId, title }) => ({ id, groupId, title }))),
  () => {
    clearInteriorEpisodeContacts(state.episodes)
    clearInteriorSplitEpisodeNumbers(state.episodes)
    pruneCharacterScopes(state)
  },
)

watch(
  () => JSON.stringify(state.episodes.map(({ id, groupId, title, shots }) => [id, groupId, title, shots.length])),
  () => reconcileShotReferences(state.episodes),
)

watch([dataDialogVisible, activeGroupSummaryId, contactEditableIds], ([visible, groupId], [, previousGroupId]) => {
  if (!visible || groupId !== previousGroupId || (activeContactEpisodeId.value && !contactEditableIds.value.has(activeContactEpisodeId.value))) {
    closeContactPersonDropdown()
  }
})

watch(
  () => selectableShotCards.value.map(({ shot }) => shot.id).join('\u0000'),
  () => {
    if (!isSelectableShot(state.singleExpandedShotId)) {
      state.singleExpandedShotId = selectableShotCards.value.find(card => card.region === 'current')?.shot.id ?? null
    }
  },
  { immediate: true },
)

type MaterialAddResult = {
  added: number
  skipped: number
}

type EpisodeScriptTab = 'materials' | 'shots'


const batchShotSegments = ref<BatchShotSegment[]>([])

const episodeScriptActiveTab = ref<EpisodeScriptTab>('shots')

const episodeScriptDialogVisible = ref(false)

const episodeScriptDraft = ref('')

const splitScriptDraft = ref('')

const episodeScriptSaving = ref(false)

const isEpisodeShotUpdateMode = computed(() => Boolean(activeEpisode.value && hasExistingShotConfiguration(activeEpisode.value)))

const materialCloneSourceEpisodes = computed(() => {
  const targetEpisode = activeEpisode.value

  if (!targetEpisode) {
    return []
  }

  return sortEpisodesForDisplay(state.episodes.filter((episode) => (
    episode.id !== targetEpisode.id
    && (episode.groupId ?? null) === (targetEpisode.groupId ?? null)
  )))
})

function formatUnitLabel(unitNumber: number) {
  return `单元${unitNumber}`
}

function cloneEpisodeMaterials(sourceEpisodeId: string) {
  const targetEpisode = activeEpisode.value
  const sourceEpisode = state.episodes.find((episode) => episode.id === sourceEpisodeId)

  if (
    !targetEpisode
    || !sourceEpisode
    || sourceEpisode.id === targetEpisode.id
    || (sourceEpisode.groupId ?? null) !== (targetEpisode.groupId ?? null)
  ) {
    return
  }

  const existingCharacterNames = new Set(assetsFor(state, targetEpisode).map((character) => character.name))
  const characters = assetsFor(state, sourceEpisode)
    .filter((character) => !existingCharacterNames.has(character.name))
    .map((character) => ({ ...JSON.parse(JSON.stringify(character)), id: createId('asset'), availableUnits: episodeCharacterUnits(targetEpisode) } as CharacterAsset))
  const existingSceneNames = new Set(targetEpisode.scenes.map(sceneAssetKey))
  const scenes = sourceEpisode.scenes
    .filter((scene) => !existingSceneNames.has(sceneAssetKey(scene)))
    .map((scene) => createSceneAsset(scene.name, scene.time, scene.space))
  const added = characters.length + scenes.length
  const skipped = assetsFor(state, sourceEpisode).length + sourceEpisode.scenes.length - added

  assetsFor(state, targetEpisode).push(...characters)
  targetEpisode.scenes.push(...scenes)

  if (added && skipped) {
    notify.success(`已克隆 ${added} 项素材，跳过 ${skipped} 个重复项`)
  } else if (added) {
    notify.success(`已克隆 ${added} 项素材`)
  } else {
    notify.info('本集素材均已存在')
  }
}

async function commitEpisodeScriptMaterials() {
  const episode = activeEpisode.value
  if (!episode || episodeScriptSaving.value) return false
  episodeScriptSaving.value = true
  try {
    episode.scriptText = episodeScriptDraft.value
    addMaterialDrafts(false)
    if (!await saveNow()) return false
    refreshEpisodeScriptDerivedDrafts()
    notify.success('已保存原始剧本和素材')
    return true
  } finally {
    episodeScriptSaving.value = false
  }
}

async function continueFromEpisodeScriptMaterials() {
  if (await commitEpisodeScriptMaterials()) episodeScriptActiveTab.value = 'shots'
}

async function saveEpisodeScriptMaterials() {
  if (await commitEpisodeScriptMaterials()) episodeScriptDialogVisible.value = false
}

function batchShotUnitCount() {
  return splitBatchShotText(episodeScriptDraft.value).reduce((maximum, segment) => Math.max(maximum, segment.unitNumber), 0)
}

function requiredMaterialSceneDraftCount() {
  return Math.max(1, batchShotUnitCount())
}

function syncMaterialSceneDraftCount() {
  const requiredUnitCount = requiredMaterialSceneDraftCount()
  const currentUnitCount = materialSceneDrafts.value.length

  if (currentUnitCount < requiredUnitCount) {
    materialSceneDrafts.value.push(...createMaterialSceneDrafts(requiredUnitCount - currentUnitCount))
    return
  }

  if (currentUnitCount > requiredUnitCount) {
    materialSceneDrafts.value.splice(requiredUnitCount, currentUnitCount - requiredUnitCount)
  }
}

function batchShotNumber(segment: BatchShotSegment, index: number) {
  const episode = activeEpisode.value

  if (!episode) {
    return ''
  }

  const shotNumber = batchShotSegments.value
    .slice(0, index + 1)
    .filter((item) => item.unitNumber === segment.unitNumber)
    .length

  return `${parseEpisodeNumber(episode.title)}-${segment.unitNumber}-${shotNumber}`
}

function batchShotMatchedCharacterCount(text: string) {
  return detectCharacters(text, activeCharacterAssets.value.map((character) => character.name) ?? []).length
}

function applyUnitSceneToEmptyShot(episode: Episode, shot: Shot, unitNumber: number, sceneDrafts: MaterialSceneDraft[]) {
  if (hasConfiguredScenes(shot)) {
    return
  }

  const draft = sceneDrafts[unitNumber - 1]
  const sceneAsset = draft?.name.trim() ? episode.scenes.find((scene) => sceneAssetKey(scene) === sceneAssetKey(draft)) : null

  if (!sceneAsset) {
    return
  }

  const preservedStatus = shot.scenes.find((scene) => scene.statusText?.trim())?.statusText ?? shot.scenes[0]?.statusText ?? ''
  shot.scenes = [createSceneConfig(sceneAsset.name, sceneAsset.time, sceneAsset.space, preservedStatus)]
}

async function syncEpisodeShots(episode: Episode, segments: BatchShotSegment[], sceneDrafts: MaterialSceneDraft[], assets: CharacterAsset[]) {
  if (!segments.length) {
    return 0
  }

  const nextShots = segments.map((segment, index) => {
    const previous = episode.shots[index]
    const shot = previous ? JSON.parse(JSON.stringify(previous)) as Shot : createShot(segment.unitNumber)
    shot.text = segment.text
    if (previous?.text !== shot.text) shot.precisionTiming = undefined
    if (previous?.text !== shot.text || shot.inlineBlocks === undefined) {
      shot.inlineBlocks = identifyShotDialogueBlocks(shot.text, assets.map(asset => asset.name), shot.timingSegments, shot.firstFrameMode)
    }
    shot.remark = segment.remark
    shot.thirtySecondMode = true
    shot.unitNumber = segment.unitNumber
    applyUnitSceneToEmptyShot(episode, shot, segment.unitNumber, sceneDrafts)
    return shot
  })
  nextShots.forEach((shot, index) => {
    const contextText = [takeTrailingPunctuationSegments(nextShots[index - 1]?.text ?? '', shot.connectPreviousCount), shot.text, takeLeadingPunctuationSegments(nextShots[index + 1]?.text ?? '', shot.connectNextCount)].filter(Boolean).join('\n')
    const detected = detectCharacters(contextText, assets.map(asset => asset.name)).map(character => ({ ...character, includeVoice: character.includeVoice && !assets.find(asset => asset.name === character.name)?.isEnsemble }))
    shot.characters = mergeDetectedCharacters(shot.characters, detected, true)
  })
  const unitMap = compactShotUnitNumbers(nextShots)
  for (const asset of assets) mapCharacterUnitReferences(asset, units => units.filter(unit => unit.episodeId !== episode.id || unitMap.has(unit.unitNumber))
    .map(unit => unit.episodeId === episode.id ? { ...unit, unitNumber: unitMap.get(unit.unitNumber)! } : unit))
  const unitIds = new Map([...new Set(nextShots.map(shot => shot.unitNumber))].map(number => [number, episode.units.find(unit => unit.unitNumber === number)?.id ?? createId('unit')]))
  nextShots.forEach(shot => { shot.unitId = unitIds.get(shot.unitNumber)! })
  const candidate = { ...episode, shots: nextShots }
  candidate.units = legacyEpisodeUnits(candidate, assets)
  if (!await approveEpisodeCharacters(candidate, assets)) return 0
  remapSceneUnitNumbers(episode.scenes, unitMap)
  episode.units = candidate.units
  episode.shots = nextShots
  episode.shots.forEach(syncShotTimingSegments)
  normalizeEpisodeShotConnections(episode)
  return segments.length
}

function addMaterialDrafts(showNotification = true): MaterialAddResult {
  const episode = activeEpisode.value

  if (!episode) {
    return { added: 0, skipped: 0 }
  }

  const characterResult = addCharacterMaterials(episode, materialCharacterDraft.value)
  const sceneResult = addSceneMaterials(episode, materialSceneDrafts.value)
  const added = characterResult.added + sceneResult.added
  const skipped = characterResult.skipped + sceneResult.skipped

  if (showNotification) {
    if (added && skipped) {
      notify.success(`已添加 ${added} 项素材，跳过 ${skipped} 个重复项`)
    } else if (added) {
      notify.success(`已添加 ${added} 项素材`)
    } else if (skipped) {
      notify.info('输入的素材均已存在')
    }
  }

  return { added, skipped }
}

function addCharacterMaterials(episode: Episode, value: string): MaterialAddResult {
  const items = parseCharacterNames(value)

  if (!items.length) {
    return { added: 0, skipped: 0 }
  }

  const existingNames = new Set(assetsFor(state, episode).map((character) => character.name))
  const added = items.filter((item) => !existingNames.has(item))

  assetsFor(state, episode).push(...added.map((name) => ({ ...createCharacterAsset(name), availableUnits: episodeCharacterUnits(episode) })))

  return {
    added: added.length,
    skipped: items.length - added.length,
  }
}

function addSceneMaterials(episode: Episode, drafts: MaterialSceneDraft[]): MaterialAddResult {
  const existingNames = new Set(episode.scenes.map(sceneAssetKey))
  const draftNames = new Set<string>()
  let skipped = 0

  const added = drafts
    .map((draft) => ({ ...draft, name: draft.name.trim() }))
    .filter((draft) => {
      if (!draft.name) {
        return false
      }

      const key = sceneAssetKey(draft)
      if (existingNames.has(key) || draftNames.has(key)) {
        skipped += 1
        return false
      }

      draftNames.add(key)
      return true
    })

  episode.scenes.push(...added.map((scene) => createSceneAsset(scene.name, scene.time, scene.space)))

  return {
    added: added.length,
    skipped,
  }
}

function batchTimingAnalysis(text: string) {
  return analyzeTimingRange(text, activeCharacterAssets.value.map((character) => character.name) ?? [], [])
}

function batchDurationState(text: string, thirtySecondMode = false) {
  return isDurationOutsideRange(batchTimingAnalysis(text).totalSeconds, Boolean(text.trim()), thirtySecondMode)
}

function openEpisodeScriptDialog(tab: EpisodeScriptTab) {
  episodeScriptActiveTab.value = tab
  episodeScriptDraft.value = activeEpisode.value?.scriptText ?? ''
  splitScriptDraft.value = activeEpisode.value?.splitScriptText ?? ''
  refreshEpisodeScriptDerivedDrafts()
  resetMaterialDrafts(requiredMaterialSceneDraftCount())
  episodeScriptDialogVisible.value = true
}

function organizeEpisodeScriptDraft() {
  const isSplitScript = episodeScriptActiveTab.value === 'shots'
  const draft = isSplitScript ? splitScriptDraft.value : episodeScriptDraft.value
  const organizedDraft = organizeScriptText(draft)
  if (isSplitScript) {
    splitScriptDraft.value = organizedDraft
    syncSplitScriptDraft()
  } else {
    episodeScriptDraft.value = organizedDraft
    syncMaterialSceneDraftCount()
  }
  notify.success('已整理剧本文字')
}

function refreshEpisodeScriptDerivedDrafts() {
  batchShotSegments.value = splitBatchShotText(splitScriptDraft.value)
  syncMaterialSceneDraftCount()
}

function syncSplitScriptDraft() {
  const episode = activeEpisode.value

  if (episode) {
    episode.splitScriptText = splitScriptDraft.value
  }

  batchShotSegments.value = splitBatchShotText(splitScriptDraft.value)
}

function resetSplitScript() {
  splitScriptDraft.value = normalizeSplitScriptText(activeEpisode.value?.scriptText ?? '', []) ?? ''
  syncSplitScriptDraft()
}

function refreshBatchShotSegments() {
  batchShotSegments.value = splitBatchShotText(splitScriptDraft.value)

  if (!batchShotSegments.value.length) {
    notify.warning('未识别到可用分镜')
    return false
  }

  return true
}

function resetEpisodeScriptDialog() {
  episodeScriptDraft.value = ''
  splitScriptDraft.value = ''
  batchShotSegments.value = []
  resetMaterialDrafts()
  episodeScriptActiveTab.value = 'materials'
}

async function applyEpisodeScriptShots() {
  const episode = activeEpisode.value

  if (!episode || episodeScriptSaving.value || !refreshBatchShotSegments()) {
    return
  }

  episodeScriptSaving.value = true
  try {
    const isUpdate = hasExistingShotConfiguration(episode)
    const sceneDrafts = materialSceneDrafts.value.map((scene) => ({ ...scene }))
    const candidate: Episode = JSON.parse(JSON.stringify(episode))
    const assets: CharacterAsset[] = JSON.parse(JSON.stringify(assetsFor(state, episode)))
    candidate.splitScriptText = splitScriptDraft.value
    for (const name of parseCharacterNames(materialCharacterDraft.value)) {
      if (!assets.some(asset => asset.name === name)) assets.push({ ...createCharacterAsset(name), availableUnits: episodeCharacterUnits(episode) })
    }
    addSceneMaterials(candidate, sceneDrafts)
    if (!candidate.groupId) candidate.characters = assets
    const syncedCount = await syncEpisodeShots(candidate, batchShotSegments.value, sceneDrafts, assets)
    if (!syncedCount) return
    const group = state.episodeGroups.find(group => group.id === episode.groupId)
    if (group) group.characters = assets
    Object.assign(episode, candidate)
    if (!await saveNow()) return
    episodeScriptDialogVisible.value = false
    batchShotSegments.value = []
    notify.success(isUpdate ? `已更新为 ${syncedCount} 条分镜` : `已添加 ${syncedCount} 条分镜`)
  } finally {
    episodeScriptSaving.value = false
  }
}

watch([episodeScriptDialogVisible, episodeScriptActiveTab], ([visible, tab]) => {
  const episode = activeEpisode.value
  if (!visible || tab !== 'shots' || !episode) return
  if (episode.splitScriptText === null) {
    episode.splitScriptText = normalizeSplitScriptText(null, episode.shots) ?? normalizeSplitScriptText(episode.scriptText, []) ?? ''
  }
  splitScriptDraft.value = episode.splitScriptText
  batchShotSegments.value = splitBatchShotText(splitScriptDraft.value)
})

watch(
  [dialogueOutputDraft, dialogueView],
  () => void nextTick(syncDialogueHighlightScroll),
  { flush: 'post' },
)


watch(
  [episodeScriptDialogVisible, materialDialogVisible, episodeScriptActiveTab, () => materialSceneDrafts.value.length],
  resetMaterialSceneTransition,
  { flush: 'sync' },
)

function resetMaterialSceneTransition() {
  materialSceneTransitionsReady.value = false

  if (materialSceneTransitionFrame !== null) {
    cancelAnimationFrame(materialSceneTransitionFrame)
  }

  void nextTick(() => {
    materialSceneTransitionFrame = requestAnimationFrame(() => {
      materialSceneTransitionFrame = requestAnimationFrame(() => {
        materialSceneTransitionFrame = null
        materialSceneTransitionsReady.value = true
      })
    })
  })
}

function handleEpisodeCommand(command: string, episode: Episode) {
  if (workspaceView.value === 'editor' && command !== 'edit') episodeSwitchDropdownRef.value?.handleClose()

  if (command === 'edit') {
    editingEpisodeOriginalTitle.value = episode.title
    editingEpisodeNumber.value = getEpisodeNumberDraft(episode.title)
    editingEpisodeId.value = episode.id
    if (workspaceView.value === 'editor') episodeSwitchDropdownRef.value?.handleOpen()
    void nextTick(() => {
      requestAnimationFrame(() => {
        const container = Array.from(document.querySelectorAll<HTMLElement>('.rename-inline')).find(element => element.dataset.renameId === episode.id)
        const input = container?.querySelector<HTMLInputElement>('.el-input__inner')
        input?.focus()
        input?.select()
      })
    })
    return
  }

  if (command === 'summary') {
    selectEpisode(episode)
    openReviewSummary(episode)
    return
  }

  if (command === 'delete') {
    void deleteEpisodeById(episode.id)
  }
}

async function handleGroupCommand(command: string, group: EpisodeGroup) {
  if (command === 'archive') {
    group.archived = !group.archived
    return
  }
  if (command !== 'delete') return
  const episodes = episodesForGroup(group.id)
  const detail = episodes.length ? `及其所属的 ${episodes.length} 集` : ''
  try {
    await ElMessageBox.confirm(`确认删除项目“${group.title}”${detail}？`, '删除项目', {
      type: 'warning',
      confirmButtonText: '删除',
      showCancelButton: false,
    })
  } catch {
    return
  }

  removeEpisodes(episodes)
  state.episodeGroups = state.episodeGroups.filter((item) => item.id !== group.id)
}

function confirmMaterialDialog() {
  if (materialDialogKind.value === 'characters') {
    if (materialCharacterIsEnsembleDraft.value && missingEnsembleAppearance(materialCharacterAppearanceDraft.value, materialCharacterOutfitsDraft.value)) {
      notify.warning('请填写群像的形象描述，每套服装都需填写')
      return
    }
    materialCharacterOutfitsDraft.value.forEach(outfit => { outfit.appearanceDescriptionEnabled = true })
  }
  if (!preparationMaterialTargetIds.value && materialDialogKind.value === 'characters' && materialOutfitEditorRef.value?.hasIncompleteSingle) {
    materialDialogVisible.value = false
    return
  }
  if (commitMaterialDialog()) {
    materialDialogVisible.value = false
  }
}

function handleMaterialDialogClosed() {
  if (materialDialogVisible.value) return
  preparationMaterialTargetIds.value = null
  materialEditingEpisodeId.value = null
  materialDialogMode.value = 'add'
  editingMaterial.value = null
  resetMaterialDrafts()
}

function createMaterialSceneDraft(): MaterialSceneDraft {
  return {
    name: '',
    time: '白天',
    space: '室内',
  }
}

function createMaterialSceneDrafts(count = 1) {
  return Array.from({ length: Math.max(1, count) }, () => createMaterialSceneDraft())
}

function resetMaterialDrafts(sceneCount = 1) {
  materialCharacterDraft.value = ''
  materialCharacterNoteDraft.value = ''
  materialCharacterAppearanceDraft.value = ''
  materialCharacterVoiceDraft.value = ''
  materialCharacterAssignedUnitsDraft.value = undefined
  materialCharacterTypeDraft.value = 'ordinary'
  materialCharacterTypeManuallySelected.value = false
  materialCharacterAvailableUnitsDraft.value = materialEditingEpisode.value ? episodeCharacterUnits(materialEditingEpisode.value) : []
  materialCharacterOutfitsDraft.value = []
  materialSceneDrafts.value = createMaterialSceneDrafts(sceneCount)
  materialSceneScopeSelection.value = []
}

function segmentedOptionLabel(item: unknown) {
  if (item && typeof item === 'object' && 'label' in item) {
    return String((item as { label?: unknown }).label ?? '')
  }

  return ''
}

function segmentedOptionIcon(item: unknown) {
  if (item && typeof item === 'object' && 'icon' in item) {
    return (item as { icon: Component }).icon
  }

  return Sunny
}

function loadCharacterDraft(character: CharacterAsset) {
  materialCharacterDraft.value = character.name
  materialCharacterNoteDraft.value = character.note
  materialCharacterAppearanceDraft.value = character.appearanceDescription
  materialCharacterVoiceDraft.value = character.voiceDescription
  materialCharacterTypeDraft.value = character.isMain ? 'main' : character.isEnsemble ? 'ensemble' : 'ordinary'
  materialCharacterAvailableUnitsDraft.value = JSON.parse(JSON.stringify(character.availableUnits ?? []))
  materialCharacterOutfitsDraft.value = JSON.parse(JSON.stringify(character.outfits))
}

function openPreparationCharacterEdit(characterId: string) {
  const batch = preparationBatch.value
  const character = batch.characters.find(asset => asset.id === characterId)!
  preparationMaterialTargetIds.value = batch.episodes.flatMap(episode => episode.units.filter(unit => unit.characters.some(usage => usage.characterId === characterId)).map(unit => unit.id))
  materialDialogMode.value = 'edit'
  materialDialogKind.value = 'characters'
  editingMaterial.value = { kind: 'characters', value: character.name }
  resetMaterialDrafts()
  loadCharacterDraft(character)
  const episodeIds = new Set(batch.episodes.map(episode => episode.episodeId))
  const used = batch.episodes.flatMap(episode => episode.units.flatMap(unit => {
    const usage = unit.characters.find(item => item.characterId === characterId)
    return usage && !usage.voiceOnly ? [{ episodeId: episode.episodeId, unitNumber: unit.unitNumber, outfitId: usage.outfitId }] : []
  }))
  for (const [index, outfit] of materialCharacterOutfitsDraft.value.entries()) outfit.units = [
    ...outfit.units.filter(unit => !episodeIds.has(unit.episodeId)),
    ...used.filter(unit => unit.outfitId === outfit.id || unit.outfitId === 'original' && index === 0).map(({ episodeId, unitNumber }) => ({ episodeId, unitNumber })),
  ]
  const formalUnits = preparationEpisode.value ? characterUnits(state, preparationEpisode.value, character) : []
  materialCharacterAssignedUnitsDraft.value = [
    ...formalUnits.filter(unit => !episodeIds.has(unit.episodeId)).map(({ episodeId, unitNumber }) => ({ episodeId, unitNumber })),
    ...used.filter(unit => unit.outfitId).map(({ episodeId, unitNumber }) => ({ episodeId, unitNumber })),
  ]
  materialDialogVisible.value = true
}

function openPreparationMaterialAdd(kind: MaterialKind, unitIds: string[]) {
  preparationMaterialTargetIds.value = unitIds
  materialDialogMode.value = 'add'
  materialDialogKind.value = kind
  editingMaterial.value = null
  resetMaterialDrafts()
  if (kind === 'scenes') {
    materialSceneScopeSelection.value = preparationBatch.value.episodes.flatMap(episode => episode.units
      .filter(unit => unitIds.includes(unit.id)).map<[string, number]>(unit => [episode.episodeId, unit.unitNumber]))
  } else {
    materialCharacterAvailableUnitsDraft.value = materialCharacterUnits.value.map(({ episodeId, unitNumber }) => ({ episodeId, unitNumber }))
  }
  materialDialogVisible.value = true
}

function openPreparationSceneEdit(scene: SceneAsset, unitId: string) {
  const key = sceneAssetKey(scene)
  preparationMaterialTargetIds.value = [unitId]
  materialDialogMode.value = 'edit'
  materialDialogKind.value = 'scenes'
  editingMaterial.value = { kind: 'scenes', value: key }
  resetMaterialDrafts()
  materialSceneDrafts.value = [{ name: scene.name, time: scene.time, space: scene.space }]
  materialSceneScopeSelection.value = preparationBatch.value.episodes.filter(episode => episode.action !== 'skip').flatMap(episode => {
    const asset = preparedSceneAssets(episode).find(item => sceneAssetKey(item) === key)
    return (asset?.availableUnits ?? (asset ? episode.units.map(unit => unit.unitNumber) : [])).map<[string, number]>(unitNumber => [episode.episodeId, unitNumber])
  })
  materialDialogVisible.value = true
}

function commitPreparationMaterial() {
  const batch = preparationBatch.value
  const targets = batch.episodes.flatMap(episode => episode.units.filter(unit => preparationMaterialTargetIds.value!.includes(unit.id))
    .map(unit => ({ episode, unit })))
  const name = materialCharacterDraft.value.trim()
  const adding = materialDialogMode.value === 'add'
  const existing = adding ? undefined : batch.characters.find(asset => asset.name === editingMaterial.value!.value)!
  if (!name) { notify.warning('请输入角色名称'); return false }
  if (batch.characters.some(asset => asset.id !== existing?.id && asset.name === name)) { notify.warning('本剧已存在同名角色'); return false }
  const asset: CharacterAsset = {
    ...(existing ?? createCharacterAsset(name)), name,
    appearanceDescription: materialCharacterAppearanceDraft.value.trim(),
    voiceDescription: materialCharacterVoiceDraft.value.trim(),
    isEnsemble: materialCharacterIsEnsembleDraft.value,
    isMain: materialCharacterTypeDraft.value === 'main',
    note: materialCharacterNoteDraft.value.trim() || (materialCharacterTypeDraft.value === 'main' && materialCharacterOutfitsDraft.value.length < 2 ? DEFAULT_OUTFIT_NAME : ''),
    appearanceDescriptionEnabled: true,
    voiceDescriptionEnabled: !materialCharacterIsEnsembleDraft.value,
    availableUnits: materialCharacterAvailableUnitsDraft.value.map(unit => ({ ...unit })),
    outfits: JSON.parse(JSON.stringify(materialCharacterOutfitsDraft.value)),
  }
  asset.outfits.forEach(outfit => { outfit.note = outfit.note.trim() })
  if (asset.outfits.length > 1) {
    const notes = asset.outfits.map(outfit => outfit.note)
    if (notes.some(note => !note) || new Set(notes).size !== notes.length) { notify.warning('请填写不为空且不重复的服装备注'); return false }
  }
  if (adding) {
    batch.characters.push(asset)
    batch.selectedCharacterId = asset.id
  } else Object.assign(existing!, asset)
  for (const { episode, unit } of targets) {
    let usage = unit.characters.find(item => item.characterId === asset.id)
    if (!usage) { usage = { characterId: asset.id, voiceOnly: false, sourceNames: [], outfitId: null }; unit.characters.push(usage) }
    if (asset.isEnsemble) usage.voiceOnly = false
    usage.outfitId = usage.voiceOnly ? null : asset.outfits.length > 1
      ? asset.outfits.find(outfit => outfit.units.some(item => item.episodeId === episode.episodeId && item.unitNumber === unit.unitNumber))?.id ?? null
      : materialOutfitEditorRef.value!.assignedUnits.some(item => item.episodeId === episode.episodeId && item.unitNumber === unit.unitNumber) ? 'original' : null
  }
  for (const episode of batch.episodes) for (const unit of episode.units) for (const shot of unit.shots) for (const character of shot.characters) if (character.characterId === asset.id) {
    character.name = name
    if (asset.isEnsemble) character.includeVoice = false
    if (character.outfitId && character.outfitId !== 'original' && !asset.outfits.some(outfit => outfit.id === character.outfitId))
      character.outfitId = !asset.outfits.length && character.outfitId === materialOutfitEditorRef.value!.singleOutfitId ? 'original' : null
  }
  notify.success(adding ? '已添加角色' : '已保存角色资料')
  return true
}

function openMaterialAddDialog(kind: MaterialKind, episode = activeEpisode.value) {
  if (!episode) return
  preparationMaterialTargetIds.value = null
  materialEditingEpisodeId.value = episode.id
  materialDialogMode.value = 'add'
  materialDialogKind.value = kind
  editingMaterial.value = null
  resetMaterialDrafts()
  if (kind === 'scenes') materialSceneScopeSelection.value = episodeCharacterUnits(episode).map(unit => [unit.episodeId, unit.unitNumber])
  materialDialogVisible.value = true
}

function openMaterialEditDialog(kind: MaterialKind, value: string, owner = activeEpisode.value) {
  preparationMaterialTargetIds.value = null
  const episode = owner

  if (!episode) {
    return
  }

  materialEditingEpisodeId.value = episode.id
  if (kind === 'characters') {
    const character = assetsFor(state, episode).find((item) => item.name === value)

    if (!character) {
      return
    }

    materialDialogMode.value = 'edit'
    editingMaterial.value = { kind, value }
    resetMaterialDrafts()
    loadCharacterDraft(character)
  } else {
    const scene = episode.scenes.find((item) => sceneAssetKey(item) === value)

    if (!scene) {
      return
    }

    materialDialogMode.value = 'edit'
    editingMaterial.value = { kind, value }
    resetMaterialDrafts()
    materialSceneDrafts.value = [{ name: scene.name, time: scene.time, space: scene.space }]
    materialSceneScopeSelection.value = materialScopeEpisodes.value.flatMap(item => {
      const asset = item.scenes.find(scene => sceneAssetKey(scene) === value)
      return (asset?.availableUnits ?? (asset ? episodeCharacterUnits(item).map(unit => unit.unitNumber) : [])).map<[string, number]>(unitNumber => [item.id, unitNumber])
    })
  }

  materialDialogKind.value = kind
  materialDialogVisible.value = true
}

function commitMaterialDialog() {
  if (materialDialogKind.value === 'scenes') return commitSceneMaterial()
  if (preparationMaterialTargetIds.value) return commitPreparationMaterial()
  const editing = editingMaterial.value
  const episode = materialEditingEpisode.value
  const adding = materialDialogMode.value === 'add'

  if (!episode || (!adding && !editing)) {
    return false
  }

  const nextName = materialCharacterDraft.value.trim()

  if (!nextName) {
    notify.warning('请输入角色名称')
    return false
  }

  if ((adding || nextName !== editing?.value) && assetsFor(state, episode).some((character) => character.name === nextName)) {
    notify.warning('本集已存在同名角色')
    return false
  }

  materialCharacterNoteDraft.value = materialCharacterNoteDraft.value.trim() || (materialCharacterTypeDraft.value === 'main' && materialCharacterOutfitsDraft.value.length < 2 ? DEFAULT_OUTFIT_NAME : '')
  const draftAsset = { ...(assetsFor(state, episode).find(item => item.name === editing?.value) ?? createCharacterAsset(nextName)), outfits: materialCharacterOutfitsDraft.value }
  const outfitError = validateCharacterOutfits(state, episode, draftAsset)
  if (outfitError) { notify.warning(outfitError); return false }
  if (adding) {
    assetsFor(state, episode).push({ ...createCharacterAsset(nextName, materialCharacterAppearanceDraft.value.trim(), materialCharacterVoiceDraft.value.trim(), materialCharacterIsEnsembleDraft.value), isMain: materialCharacterTypeDraft.value === 'main', availableUnits: materialCharacterAvailableUnitsDraft.value.map(unit => ({ ...unit })), note: materialCharacterNoteDraft.value.trim(), appearanceDescriptionEnabled: true, voiceDescriptionEnabled: !materialCharacterIsEnsembleDraft.value, outfits: JSON.parse(JSON.stringify(materialCharacterOutfitsDraft.value)) })
    notify.success('已添加角色')
  } else {
    updateCharacterMaterial(editing!.value, nextName, materialCharacterAppearanceDraft.value, materialCharacterVoiceDraft.value, materialCharacterIsEnsembleDraft.value)
  }
  return true
}

function commitSceneMaterial() {
  const draft = materialSceneDrafts.value[0]
  const name = draft.name.trim()
  if (!name) { notify.warning('请输入场景名称'); return false }
  const scene = createSceneAsset(name, draft.time, draft.space)
  const key = sceneAssetKey(scene)
  const previousKey = editingMaterial.value?.value
  const unitIds = preparationMaterialTargetIds.value
  const prepared = unitIds ? preparationBatch.value.episodes.filter(episode => episode.action !== 'skip') : null
  const catalog = prepared ? prepared.flatMap(preparedSceneAssets) : materialScopeEpisodes.value.flatMap(episode => episode.scenes)
  if (previousKey !== key && catalog.some(item => sceneAssetKey(item) === key)) {
    notify.warning('本剧已存在同名、同时段的场景素材')
    return false
  }
  const scope = new Map<string, number[]>()
  for (const [episodeId, unitNumber] of materialSceneScopeSelection.value ?? []) {
    const units = scope.get(episodeId) ?? []
    units.push(unitNumber)
    scope.set(episodeId, units)
  }
  if (prepared) {
    const owner = prepared.find(episode => episode.units.some(unit => unitIds!.includes(unit.id)))
    if (!owner) { notify.warning('请在可应用的单元内编辑场景'); return false }
    for (const episode of prepared) {
      const availableUnits = scope.get(episode.episodeId) ?? []
      const hadScene = previousKey !== undefined && preparedSceneAssets(episode).some(item => sceneAssetKey(item) === previousKey)
      if (episode === owner || hadScene || availableUnits.length) {
        saveSceneAsset(episode.scenes ??= [], scene, previousKey, availableUnits, episode === owner || hadScene)
      }
      if (previousKey && hadScene) renameSceneSelection(episode.units, episode.units.flatMap(unit => unit.shots), previousKey, scene)
    }
    if (!previousKey) {
      for (const unit of owner.units) {
        if (!unitIds!.includes(unit.id) || !scope.get(owner.episodeId)?.includes(unit.unitNumber)) continue
        unit.scenes.push(scene)
        unit.defaultSceneKey = key
      }
    }
  } else {
    for (const episode of materialScopeEpisodes.value) {
      saveSceneAsset(episode.scenes, scene, previousKey, scope.get(episode.id) ?? [], episode === materialEditingEpisode.value)
      if (previousKey) renameSceneSelection(episode.units, episode.shots, previousKey, scene)
    }
  }
  notify.success(previousKey ? '已修改场景素材' : '已添加场景素材')
  return true
}

function updateCharacterMaterial(oldName: string, nextName: string, appearanceDescription: string, voiceDescription: string, isEnsemble: boolean) {
  const episode = materialEditingEpisode.value

  if (!episode) {
    return
  }

  const characterAsset = assetsFor(state, episode).find((character) => character.name === oldName)

  if (!characterAsset) {
    return
  }

  characterAsset.name = nextName
  characterAsset.note = materialCharacterNoteDraft.value.trim()
  characterAsset.appearanceDescription = appearanceDescription.trim()
  characterAsset.appearanceDescriptionEnabled = true
  characterAsset.voiceDescription = voiceDescription.trim()
  characterAsset.voiceDescriptionEnabled = !isEnsemble
  characterAsset.isEnsemble = isEnsemble
  characterAsset.isMain = materialCharacterTypeDraft.value === 'main'
  characterAsset.availableUnits = materialCharacterAvailableUnitsDraft.value.map(unit => ({ ...unit }))
  characterAsset.outfits = JSON.parse(JSON.stringify(materialCharacterOutfitsDraft.value))
  characterAsset.outfits.forEach(outfit => { outfit.note = outfit.note.trim() })
  const scope = state.episodes.filter(item => episode.groupId ? item.groupId === episode.groupId : item.id === episode.id)
  for (const ep of scope) for (const unit of ep.units) {
    const usage = unit.characters.find(c => c.characterId === characterAsset.id)
    if (usage) usage.outfitId = characterAsset.outfits.length > 1 ? characterAsset.outfits.find(outfit => outfit.units.some(item => item.episodeId === ep.id && item.unitNumber === unit.unitNumber))?.id ?? null : 'original'
  }
  scope.flatMap(item => item.shots).forEach((shot) => {
    shot.characters.forEach((character) => {
      if (character.characterId === characterAsset.id || character.name === oldName) {
        character.characterId = characterAsset.id
        character.name = nextName
        if (character.outfitId && character.outfitId !== 'original' && !characterAsset.outfits.some(outfit => outfit.id === character.outfitId)) {
          character.outfitId = !characterAsset.outfits.length && character.outfitId === materialOutfitEditorRef.value!.singleOutfitId ? 'original' : null
        }
      }
    })
  })
}

function characterStatusSources(shot: Shot, character: CharacterConfig, expanded: boolean) {
  const sources = materialMenuShots(shot, expanded)
    .flatMap(({ episode, shot: target, index }) => target.characters
      .filter(candidate => candidate.name === character.name)
      .map(candidate => {
        const preview = Array.from((candidate.statusText ?? '').trim()).slice(0, 10).join('').replace(/\s+/g, ' ')
        return { character: candidate, episodeId: episode.id, label: `${formatShotNumber(episode, index)}${preview ? ` · ${preview}` : ''}` }
      }))
  return sources.map((item, index) => ({ ...item, divided: index > 0 && item.episodeId !== sources[index - 1].episodeId }))
}

function confirmCharacterStatusOverwrite(shot: Shot, character: CharacterConfig, selectedIds: string[]) {
  const targets = characterStatusSources(shot, character, true).filter(option => selectedIds.includes(option.character.id))
  targets.forEach(option => { option.character.statusText = character.statusText ?? '' })
  notify.success(`已覆盖 ${targets.length} 条角色状态`)
}

function sceneStatusTargets(shot: Shot, expanded: boolean) {
  const targets = materialMenuShots(shot, expanded).map(({ episode, shot: target, index }) => {
    const preview = Array.from((target.scenes[0]?.statusText ?? '').trim()).slice(0, 10).join('').replace(/\s+/g, ' ')
    return { value: target.id, shot: target, label: `${formatShotNumber(episode, index)}${preview ? ` · ${preview}` : ''}`, disabled: target.id === shot.id, episodeId: episode.id }
  })
  return targets.map((target, index) => ({ ...target, divided: index > 0 && target.episodeId !== targets[index - 1].episodeId }))
}

function overwriteSceneStatus(shot: Shot, scene: SceneConfig, selectedIds: string[]) {
  const targets = sceneStatusTargets(shot, true).filter(option => selectedIds.includes(option.value))
  targets.forEach(option => option.shot.scenes.forEach(item => { item.statusText = scene.statusText ?? '' }))
  notify.success(`已覆盖 ${targets.length} 条场景状态`)
}

async function deleteEpisodeById(id: string) {
  const episode = state.episodes.find((item) => item.id === id)

  if (!episode) {
    return
  }

  try {
    await ElMessageBox.confirm(`确认删除“${episode.title}”？`, '删除单集', {
      type: 'warning',
      confirmButtonText: '删除',
      showCancelButton: false,
    })
  } catch {
    return
  }

  const siblings = episode.groupId ? episodesForGroup(episode.groupId) : []
  const index = siblings.indexOf(episode)
  removeEpisodes([episode], siblings[index - 1] ?? siblings[index + 1])
}

function removeEpisodes(episodes: Episode[], nextEpisode?: Episode) {
  const removed = new Map(episodes.map(episode => [episode.id, episode]))
  state.pointInvoices.forEach((invoice) => invoice.usages.forEach((usage) => usage.episodes.forEach((reference) => {
    const episode = removed.get(reference.episodeId)
    if (!episode) return
    reference.episodeTitle = episode.title
    reference.groupTitle = getEpisodeGroupTitle(episode.groupId)
  })))
  state.episodes = state.episodes.filter(episode => !removed.has(episode.id))

  if (removed.has(state.activeEpisodeId)) {
    state.activeEpisodeId = nextEpisode?.id ?? state.episodes[0]?.id ?? ''
    if (!nextEpisode && workspaceView.value !== 'library') returnToLibrary()
  }
}

function isSelectableShot(id: string | null) {
  return Boolean(id && selectableShotCards.value.some(card => card.shot.id === id))
}

function resetSingleExpandedView() {
  state.singleExpandedShotId = selectableShotCards.value.find(card => card.region === 'current')?.shot.id ?? null
  state.shotViewMode = 'expanded'
}
function shotScrollContainer() {
  const list = shotListRef.value!
  return getComputedStyle(list).overflowY === 'visible' ? document.scrollingElement as HTMLElement : list
}
function setNeighborScrollPadding(value: number) {
  neighborScrollPadding = value
  // Animation-only space must not trigger a render of every shot card.
  if (neighborScrollSpacerRef.value) neighborScrollSpacerRef.value.style.flexBasis = `${value}px`
}
async function scrollShotListTo(shotId: string, mode: 'smooth' | 'instant' | 'preserve' = 'smooth', offset = 0) {
  cancelAnimationFrame(shotScrollAnimation)
  await nextTick()
  if (workspaceView.value !== 'editor') return
  const list = shotScrollContainer()
  const row = document.getElementById(shotRowElementId(shotId))!
  const lastRow = shotListRef.value!.querySelector<HTMLElement>('.shot-row:last-of-type')
  const start = list.scrollTop
  const top = list === document.scrollingElement ? 0 : list.getBoundingClientRect().top
  const instant = mode === 'instant' || (mode === 'smooth' && Math.abs(row.getBoundingClientRect().top - top) > list.clientHeight * 2)
  const started = performance.now()
  const frame = (now: number) => {
    if (!row.isConnected) return
    const progress = instant ? 1 : Math.min(1, (now - started) / 550)
    const top = list === document.scrollingElement ? 0 : list.getBoundingClientRect().top
    const naturalEnd = lastRow ? list.scrollTop + lastRow.getBoundingClientRect().bottom - top - list.clientHeight : 0
    const destination = Math.max(0, list.scrollTop + row.getBoundingClientRect().top - top - offset)
    const nextTop = mode === 'smooth' ? start + (destination - start) * (1 - (1 - progress) ** 3) : destination
    // Shrink the spacer with the scroll, so removing it cannot abruptly clamp the current position.
    setNeighborScrollPadding(Math.max(destination - naturalEnd, nextTop > 0 ? nextTop - naturalEnd : 0, 0))
    list.scrollTop = nextTop
    if (progress < 1) shotScrollAnimation = requestAnimationFrame(frame)
  }
  shotScrollAnimation = requestAnimationFrame(frame)
}
function scrollToCurrentEpisodeStart() {
  const first = activeEpisode.value?.shots[0]
  if (first) void scrollShotListTo(first.id, 'instant')
}
async function toggleNeighborUnit(direction: -1 | 1) {
  const episode = activeEpisode.value!
  const removing = direction < 0 ? episode.showPreviousEpisodeUnit : episode.showNextEpisodeUnit
  let retainedPosition: { shotId: string; offset: number } | undefined
  if (removing) {
    cancelAnimationFrame(shotScrollAnimation)
    const list = shotScrollContainer()
    const top = list === document.scrollingElement ? 0 : list.getBoundingClientRect().top
    const remaining = displayedShotCards.value.filter(card => card.region !== (direction < 0 ? 'previous' : 'next'))
      .map(card => ({ shotId: card.shot.id, row: document.getElementById(shotRowElementId(card.shot.id))! }))
    const anchor = remaining.find(item => item.row.getBoundingClientRect().bottom > top) ?? remaining.at(-1)
    if (anchor) retainedPosition = { shotId: anchor.shotId, offset: anchor.row.getBoundingClientRect().bottom > top ? anchor.row.getBoundingClientRect().top - top : 0 }
    setNeighborScrollPadding(neighborScrollPadding + displayedShotCards.value
      .filter(card => card.region === (direction < 0 ? 'previous' : 'next'))
      .reduce((height, card) => height + document.getElementById(shotRowElementId(card.shot.id))!.getBoundingClientRect().height, 0))
  }
  if (direction < 0) episode.showPreviousEpisodeUnit = !episode.showPreviousEpisodeUnit
  else episode.showNextEpisodeUnit = !episode.showNextEpisodeUnit
  await nextTick()
  if (removing) {
    if (retainedPosition) void scrollShotListTo(retainedPosition.shotId, 'preserve', retainedPosition.offset)
    else setNeighborScrollPadding(0)
    return
  }
  const enabled = direction < 0 ? episode.showPreviousEpisodeUnit : episode.showNextEpisodeUnit
  const region = enabled && direction < 0 ? 'previous' : 'current'
  const candidates = selectableShotCards.value.filter(card => card.region === region)
  const useLast = direction > 0 || enabled
  const target = useLast ? candidates.at(-1) : candidates[0]
  state.singleExpandedShotId = target?.shot.id ?? selectableShotCards.value.find(card => card.region === 'current')?.shot.id ?? null
  if (state.singleExpandedShotId) void scrollShotListTo(state.singleExpandedShotId)
  else setNeighborScrollPadding(0)
}
function handleShotViewModeChange(value: string | number | boolean | undefined) {
  const shot = typeof value === 'string'
    ? displayedShotCards.value.find(card => card.shot.id === value)?.shot
    : null
  if (shot) selectShotView(shot)
}

function shotRowElementId(id: string) {
  return `shot-row-${id}`
}

function selectShotView(shot: Shot) {
  if (!isSelectableShot(shot.id)) {
    return
  }

  state.singleExpandedShotId = shot.id
  void scrollShotListTo(shot.id)
}

function isShotCollapsed(shot: Shot) {
  return linkedCurrentShotIds.value.has(shot.id)
}

function toggleDisplayedShotCompletion(shot: Shot) {
  const status = shot.status === 'complete' ? 'incomplete' : 'complete'
  const cards = displayedShotCards.value
  for (const card of cards) card.shot.status = status
  notify.success(`已将 ${cards.length} 条分镜标记为${status === 'complete' ? '完成' : '未完成'}`)
}

function completeShotViewBadge(shotId: string) {
  displayedShotCards.value.find(card => card.shot.id === shotId)!.shot.status = 'complete'
}

function isShotMounted(id: string) {
  return visibleShotIds.value.has(id) || focusedShotId.value === id || shotTimeConfirmation.value?.shot.id === id
}

function rememberFocusedShot(event: FocusEvent) {
  const row = (event.target as HTMLElement).closest<HTMLElement>('[data-shot-id]')
  if (row) focusedShotId.value = row.dataset.shotId!
}

function hasModifiedShots(episode: Episode) {
  return episode.shots.some((shot) => (
    Boolean(shot.text.trim())
    || Boolean(shot.remark.trim())
    || !shot.thirtySecondMode
    || shot.connectPreviousCount > 0
    || shot.connectNextCount > 0
    || hasConfiguredScenes(shot)
    || shot.characters.length > 0
    || shot.timingSegments.some((segment) => (
      segment.kind === 'dialogue'
        ? segment.speechRate !== 'medium'
        : segment.mode !== 'async' || segment.shotCount !== 1 || segment.secondsPerShot !== 2
    ))
    || shot.firstFrameMode
    || Boolean(shot.precisionTiming?.length)
    || shot.referenceShotNumber !== null
    || shot.referenceEpisodeId !== null
    || shot.status !== 'incomplete'
    || !isReviewDefault(shot.review)
  ))
}

function hasExistingShotConfiguration(episode: Episode) {
  return episode.shots.length > 1 || hasModifiedShots(episode)
}

function deleteShot(id: string) {
  const episode = shotOwners.value.get(id)
  if (!episode) {
    return
  }

  if (episode.shots.length === 1) {
    notify.warning('至少保留一条分镜')
    return
  }

  episode.shots = episode.shots.filter((shot) => shot.id !== id)
  const unitMap = episode.units.length ? new Map(episode.units.map(unit => [unit.unitNumber, unit.unitNumber])) : compactShotUnitNumbers(episode.shots)
  remapSceneUnitNumbers(episode.scenes, unitMap)
  for (const asset of assetsFor(state, episode)) mapCharacterUnitReferences(asset, units => units.filter(unit => unit.episodeId !== episode.id || unitMap.has(unit.unitNumber))
    .map(unit => unit.episodeId === episode.id ? { ...unit, unitNumber: unitMap.get(unit.unitNumber)! } : unit))
  normalizeEpisodeShotConnections(episode)
}

function removeMaterial(kind: MaterialKind, value: string, episode = activeEpisode.value) {
  if (!episode) {
    return
  }

  if (kind === 'characters') {
    assetsFor(state, episode).splice(0, assetsFor(state, episode).length, ...assetsFor(state, episode).filter((item) => item.name !== value))
    state.episodes.filter(item => episode.groupId ? item.groupId === episode.groupId : item.id === episode.id).forEach(item => item.shots.forEach(shot => { shot.characters = shot.characters.filter(character => character.name !== value) }))
    return
  }

  episode.scenes = episode.scenes.filter((item) => sceneAssetKey(item) !== value)
}

function shotSceneAssetOptions(episode: Episode, shot: Shot) {
  const selected = new Set(shot.scenes.map(sceneAssetKey))
  const scenes = new Map(episode.scenes.filter(scene => scene.availableUnits === undefined || scene.availableUnits.includes(shot.unitNumber) || selected.has(sceneAssetKey(scene)))
    .map(scene => [sceneAssetKey(scene), scene]))
  const restricted = new Set(episode.scenes.filter(scene => scene.availableUnits !== undefined).map(sceneAssetKey))
  for (const { episode: source, unitNumber } of neighboringBoundaryUnits(state, episode, shot.unitNumber)) {
    const unitScenes = source.units.find(unit => unit.unitNumber === unitNumber)?.scenes ?? []
    const shotScenes = source.shots.filter(shot => shot.unitNumber === unitNumber).flatMap(shot => shot.scenes)
    for (const scene of [...unitScenes, ...shotScenes]) {
      const key = sceneAssetKey(scene)
      const asset = source.scenes.find(item => sceneAssetKey(item) === key)
      if (scene.name.trim() && !scenes.has(key) && !restricted.has(key) && asset?.availableUnits === undefined) scenes.set(key, scene)
    }
  }
  return [...scenes.values()]
}

function selectShotSceneAsset(episode: Episode, scene: SceneConfig, selected: SceneAsset) {
  addSceneMaterials(episode, [selected])
  scene.name = selected.name
  scene.time = selected.time
  scene.space = selected.space
}

function nearbyCharacterEpisodeIds(episode: Episode) {
  const number = parseEpisodeNumber(episode.title)
  if (!episode.groupId || !number) return [episode.id]
  return state.episodes.filter(item => {
    if (item.groupId !== episode.groupId) return false
    const candidateNumber = parseEpisodeNumber(item.title)
    return candidateNumber > 0 && Math.abs(candidateNumber - number) <= 1
  }).map(item => item.id)
}

function availableCharacterAssets(shot: Shot) {
  const episode = episodeForShot(shot)
  return assetsFor(state, episode).filter(asset => !shot.characters.some(character => character.name === asset.name))
    .sort((a, b) => compareCharacterAssets(a, b, referencedCharactersByEpisode.value.get(episode.id)))
}

async function addCharacterToShot(shot: Shot, name: string) {
  const asset = availableCharacterAssets(shot).find((character) => character.name === name)

  if (!asset) {
    notify.info('暂无可添加的角色')
    return
  }

  await applyShotCharacters(shot, [...shot.characters, createCharacterConfig(asset.name)])
}

function removeCharacterFromShot(shot: Shot, id: string) {
  shot.characters = shot.characters.filter((character) => character.id !== id)
}

function materialMenuShots(source: Shot, expanded: boolean) {
  const currentEpisode = episodeForShot(source)
  const boundaryUnits = expanded ? [] : neighboringBoundaryUnits(state, currentEpisode, source.unitNumber)
  return continuousEpisodes(state.episodes, currentEpisode).flatMap(episode => {
    const boundary = boundaryUnits.find(unit => unit.episode.id === episode.id)
    if (!expanded && episode.id !== currentEpisode.id && !boundary) return []
    return episode.shots.flatMap((shot, index) => !boundary || shot.unitNumber === boundary.unitNumber ? [{ episode, shot, index }] : [])
  })
}

function materialOverwriteTargets(source: Shot, expanded: boolean) {
  const currentEpisode = episodeForShot(source)
  const sourceIndex = shotIndex(source)
  const sources = materialMenuShots(source, expanded).map(item => ({
    ...item,
    adjacentLabel: item.episode.id === currentEpisode.id
      ? item.index === sourceIndex - 1 ? '前' : item.index === sourceIndex + 1 ? '后' : ''
      : '',
  }))
  return sources.map((item, index) => ({ ...item, divided: index > 0 && item.episode.id !== sources[index - 1].episode.id }))
}

function shotReferenceOptions(episode: Episode, shot: Shot) {
  const expanded = expandedReferenceShotIds.value.has(shot.id)
  const boundaryUnits = expanded ? [] : neighboringBoundaryUnits(state, episode, shot.unitNumber)
  const sources = continuousEpisodes(state.episodes, episode)
  const episodeIndex = sources.findIndex(source => source.id === episode.id)
  return sources.flatMap((source, sourceIndex) => source.shots.flatMap((item, index) => {
    const uses = shotReferenceUseCounts.value.get(`${source.id}:${index + 1}`) ?? 0
    if (!expanded && sourceIndex !== episodeIndex && !(uses && Math.abs(sourceIndex - episodeIndex) === 1)
      && !boundaryUnits.some(unit => unit.episode.id === source.id && unit.unitNumber === item.unitNumber)) return []
    return [{ id: item.id, label: `${formatShotNumber(source, index)}${uses > 0 ? ` · ${uses} 次` : ''}`, episodeId: source.id }]
  })).map((option, index, options) => ({ ...option, divided: index > 0 && option.episodeId !== options[index - 1].episodeId }))
}

function referenceSelectionId(episode: Episode, index: number) {
  const shot = episode.shots[index]
  const source = shot.referenceEpisodeId ? state.episodes.find(item => item.id === shot.referenceEpisodeId)! : episode
  return source.shots[(shot.referenceShotNumber ?? index + 1) - 1]?.id
}

function selectShotReference(shot: Shot, sourceShotId: string) {
  const episode = episodeForShot(shot)
  const source = continuousEpisodes(state.episodes, episode).find(item => item.shots.some(shot => shot.id === sourceShotId))!
  shot.referenceEpisodeId = source.id === episode.id ? null : source.id
  shot.referenceShotNumber = source.shots.findIndex(shot => shot.id === sourceShotId) + 1
  shot.usePositionReference = true
}

async function overwriteShotMaterials(source: Shot, selectedIds: string[], includeScenes: boolean) {
  const sourceEpisode = episodeForShot(source)
  const sourceAssets = assetsFor(state, sourceEpisode)
  const targets = materialOverwriteTargets(source, true).filter(item => selectedIds.includes(item.shot.id))
  const referenceEpisodeId = source.referenceEpisodeId ?? sourceEpisode.id
  const referenceShotNumber = source.referenceShotNumber ?? shotIndex(source) + 1
  const assetDrafts = new Map<string, { episode: Episode; assets: CharacterAsset[] }>()
  const episodeDrafts = new Map<string, Episode>()
  for (const { episode, shot: target } of targets) {
    const owner = episode.groupId ?? episode.id
    if (!assetDrafts.has(owner)) assetDrafts.set(owner, { episode, assets: JSON.parse(JSON.stringify(assetsFor(state, episode))) })
    const assets = assetDrafts.get(owner)!.assets
    const characters: CharacterConfig[] = []
    for (const character of source.characters) {
      const sourceAsset = sourceAssets.find(asset => asset.name === character.name)!
      let asset = assets.find(item => item.name === character.name)
      if (!asset) {
        asset = { ...JSON.parse(JSON.stringify(sourceAsset)), id: createId('asset'), availableUnits: [] }
        assets.push(asset!)
      }
      let outfitId = character.outfitId
      if (outfitId && outfitId !== 'original') {
        const outfit = sourceAsset.outfits.find(item => item.id === outfitId)!
        const matched = asset!.outfits.find(item => item.id === outfitId || item.note === outfit.note)
        if (!matched) { notify.warning(`目标分集的${character.name}缺少服装“${outfit.note}”，请先添加`); return }
        outfitId = matched.id
      }
      const includeVoice = target.characters.find(item => item.name === character.name)?.includeVoice ?? false
      characters.push({ ...character, id: createId('character'), characterId: asset!.id, outfitId, includeVoice })
    }
    if (!episodeDrafts.has(episode.id)) episodeDrafts.set(episode.id, { ...episode, shots: [...episode.shots] })
    const draft = episodeDrafts.get(episode.id)!
    const nextShot = { ...target, characters, pendingDetection: null, autoSyncNotice: null, undoCharacters: null }
    if (includeScenes) {
      nextShot.scenes = source.scenes.map(scene => ({ ...scene, id: createId('scene') }))
      nextShot.usePositionReference = source.usePositionReference
      if (source.usePositionReference) {
        nextShot.referenceEpisodeId = referenceEpisodeId === episode.id ? null : referenceEpisodeId
        nextShot.referenceShotNumber = referenceShotNumber
      }
      draft.scenes = [...draft.scenes, ...source.scenes
        .filter(scene => scene.name.trim() && !draft.scenes.some(asset => sceneAssetKey(asset) === sceneAssetKey(scene)))
        .map(scene => createSceneAsset(scene.name, scene.time, scene.space))]
    }
    draft.shots = draft.shots.map(shot => shot.id === target.id ? nextShot : shot)
  }
  const proposed = {
    ...state,
    episodes: state.episodes.map(episode => episodeDrafts.get(episode.id) ?? episode),
    episodeGroups: state.episodeGroups.map(group => assetDrafts.has(group.id) ? { ...group, characters: assetDrafts.get(group.id)!.assets } : group),
  }
  for (const draft of episodeDrafts.values()) if (!draft.groupId) draft.characters = assetDrafts.get(draft.id)!.assets
  for (const { episode, assets } of assetDrafts.values()) {
    if (!await approveCharacterOutfits(proposed, episodeDrafts.get(episode.id)!, assets)) return
  }
  for (const draft of episodeDrafts.values()) {
    extendCharacterScopes(assetDrafts.get(draft.groupId ?? draft.id)!.assets, draft, state.episodes.find(episode => episode.id === draft.id))
  }
  for (const { episode, assets } of assetDrafts.values()) {
    const group = state.episodeGroups.find(item => item.id === episode.groupId)
    if (group) group.characters = assets
    else episode.characters = assets
  }
  for (const { episode, shot } of targets) {
    const draft = episodeDrafts.get(episode.id)!
    if (includeScenes) episode.scenes = draft.scenes
    Object.assign(shot, draft.shots.find(item => item.id === shot.id)!)
  }
  notify.success(`已覆盖 ${targets.length} 条${includeScenes ? '素材' : '角色'}配置`)
}

function characterAppearanceInfo(character: CharacterConfig, shot: Shot) {
  const episode = episodeForShot(shot)
  const asset = assetsFor(state, episode).find(asset => asset.name === character.name)
  const appearance = asset ? characterAppearance(asset, episode.id, shot, unitCharactersFor(episode, shot)) : null
  const ensemble = asset?.isEnsemble === true
  const outfitName = character.voiceOnly && !ensemble ? '' : appearance?.outfitName
  return { emoji: characterTypeEmoji(asset), ensemble, outfitName, outfits: asset?.outfits ?? [], unitOutfitId: appearance?.unitOutfitId ?? null, appearanceEnabled: appearance?.appearanceEnabled ?? false, includeAppearance: appearance?.includeAppearance ?? false, description: appearance?.description ?? '', referenceName: appearance?.referenceName }
}

async function copyCharacterReference(character: CharacterConfig, shot: Shot) {
  const reference = characterAppearanceInfo(character, shot).referenceName
  if (reference && await copyText(formatPromptReferenceName(reference))) notify.success('已复制角色引用')
}

function characterVoiceDescription(name: string, episode = activeEpisode.value!) {
  const asset = assetsFor(state, episode).find(character => character.name === name)
  return asset?.voiceDescriptionEnabled ? asset.voiceDescription.trim() : ''
}

function isEnsembleCharacter(name: string, episode = activeEpisode.value!) {
  return assetsFor(state, episode).find((character) => character.name === name)?.isEnsemble ?? false
}

function isVoiceOverflow(shot: Shot) {
  return shot.characters.filter((character) => character.includeVoice && !isEnsembleCharacter(character.name, episodeForShot(shot))).length > 3
}

function hasConfiguredScenes(shot: Shot) {
  return shot.scenes.some((scene) => scene.name.trim() || scene.statusText?.trim())
}

function createShotDisplay(shot: Shot) {
  return {
    timingNames: computed(() => {
      const episode = shotOwners.value.get(shot.id)
      const names = episode ? assetsFor(state, episode).map(character => character.name) : []
      return [...new Set([...names, ...shot.characters.map(character => character.name)].map(name => name.trim()).filter(Boolean))]
    }),
    characters: computed(() => shotTextCharacters(shot, episodeForShot(shot))),
    timing: computed(() => calculateShotTimingAnalysis(shot)),
    previewStatus: computed(() => buildShotPreviewStatus(shot)),
    detail: computed(() => buildShotPrompt(shot, true)),
    full: computed(() => buildShotPrompt(shot, false)),
    referenceChoices: () => shotReferenceChoices(episodeForShot(shot)),
  }
}

function shotDisplay(shot: Shot) {
  let display = shotDisplays.get(shot)
  if (!display) {
    display = createShotDisplay(shot)
    shotDisplays.set(shot, display)
  }
  return display
}

function timingCharacterNames(shot: Shot) {
  return shotDisplay(shot).timingNames.value
}

function syncShotTimingSegments(shot: Shot) {
  const reconciled = reconcileTimingSegments(shot.text, timingCharacterNames(shot), shot.timingSegments, shot.firstFrameMode, shot.inlineBlocks ?? [])
  if (JSON.stringify(reconciled) !== JSON.stringify(shot.timingSegments)) {
    shot.timingSegments = reconciled
  }
}

function updateShotContent(shot: Shot, text: string, blocks: ShotInlineBlock[], durations: ShotTimeBlock[], timings?: ShotTimingSegment[]) {
  deferShotSave()
  // Save the text, inline blocks and reconciled timing as one update.
  updatingShotContent = shot
  shot.inlineBlocks = blocks
  if (shot.precisionTiming || durations.length) shot.precisionTiming = durations.length ? durations : undefined
  if (timings) shot.timingSegments = timings
  shot.text = text
  updatingShotContent = undefined
  syncShotTimingSegments(shot)
}

function sourceShotTimingAnalysis(shot: Shot, start = 0, end = shot.text.length) {
  return analyzeTimingRange(shot.text, timingCharacterNames(shot), shot.timingSegments, start, end, shot.firstFrameMode, shot.inlineBlocks ?? [])
}

function shotTimingAnalysis(shot: Shot) {
  return shotDisplay(shot).timing.value
}

function calculateShotTimingAnalysis(shot: Shot): TimingAnalysis & { settingSeconds: number | null } {
  const episode = episodeForShot(shot)
  const index = shotIndex(shot)
  const connected: TimingAnalysis[] = []

  if (episode && index > 0 && shot.connectPreviousCount > 0) {
    const previous = episode.shots[index - 1]
    const fragment = previousShotTail(index, shot.connectPreviousCount, episode)
    const start = previous.text.lastIndexOf(fragment)
    if (fragment && start >= 0) {
      connected.push(sourceShotTimingAnalysis(previous, start, start + fragment.length))
    }
  }

  if (episode && index >= 0 && index < episode.shots.length - 1 && shot.connectNextCount > 0) {
    const next = episode.shots[index + 1]
    const fragment = nextShotHead(index, shot.connectNextCount, episode)
    const start = next.text.indexOf(fragment)
    if (fragment && start >= 0) {
      connected.push(sourceShotTimingAnalysis(next, start, start + fragment.length))
    }
  }

  const context = sumTimingAnalyses(connected)
  const recommended = sumTimingAnalyses([sourceShotTimingAnalysis(shot), context])
  const firstFrame = shot.firstFrameMode ? FIRST_FRAME_SECONDS : 0
  const durations = precisionTimingRows(shot)
  const hasFirstFrameBlock = shot.firstFrameMode && shot.precisionTiming?.some(block => block.lineStart === null)
  return {
    ...recommended,
    totalSeconds: recommended.totalSeconds + firstFrame,
    settingSeconds: durations.length || hasFirstFrameBlock
      ? (durations.reduce((total, row) => total + row.tenths, 0) + firstFrame * 10) / 10
      : null,
  }
}

function formatTimingSeconds(seconds: number) {
  return `${seconds.toFixed(1)} 秒`
}

function formatTimingShare(seconds: number, totalSeconds: number) {
  const percent = totalSeconds > 0 ? Math.round(seconds / totalSeconds * 100) : 0
  return `${formatTimingSeconds(seconds)} · 占比 ${percent}%`
}

function shotTimingTitleStats(shot: Shot) {
  const analysis = shotTimingAnalysis(shot)
  if (analysis.settingSeconds !== null) {
    return `${analysis.settingSeconds.toFixed(1)}/${analysis.totalSeconds.toFixed(1)}S`
  }
  return `${analysis.totalSeconds.toFixed(1)}S`
}

function requestShotTimeGeneration(shot: Shot, event: MouseEvent) {
  const anchor = event.currentTarget as HTMLButtonElement
  if (shot.precisionTiming?.length) shotTimeConfirmation.value = { shot, anchor }
  else void applyShotTimeBlocks(shot, generateShotTimeBlocks(shot), anchor)
}

function confirmShotTimeGeneration() {
  const { shot, anchor } = shotTimeConfirmation.value!
  shotTimeConfirmation.value = null
  void applyShotTimeBlocks(shot, generateShotTimeBlocks(shot), anchor)
}

function clearShotTimeBlocks(shot: Shot, event: MouseEvent) {
  shotTimeConfirmation.value = null
  void applyShotTimeBlocks(shot, [], event.currentTarget as HTMLButtonElement)
}

async function applyShotTimeBlocks(shot: Shot, blocks: ShotTimeBlock[], anchor: HTMLButtonElement) {
  if (!blocks.length && !shot.precisionTiming?.length) return
  const readout = anchor.parentElement!.querySelector<HTMLButtonElement>('.shot-mode-trigger')!
  const previousWidth = readout.getBoundingClientRect().width
  readout.getAnimations().find(animation => animation.id === 'shot-duration-width')?.cancel()
  shotTextEditors.value!.find(editor => editor.$props.historyKey === shot)!.replaceTimeBlocks(blocks)
  if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return

  await nextTick()
  const currentWidth = readout.getBoundingClientRect().width
  readout.animate([{ width: `${previousWidth}px` }, { width: `${currentWidth}px` }], {
    id: 'shot-duration-width', duration: 180, easing: 'ease-out',
  })
}

function isDurationOutsideRange(seconds: number, hasText: boolean, thirtySecondMode = false) {
  const min = 4
  const max = 15 * (thirtySecondMode ? 2 : 1)
  return { warn: hasText && (seconds < min || seconds > max) }
}

function shotDurationState(shot: Shot) {
  const timing = shotTimingAnalysis(shot)
  return isDurationOutsideRange(timing.settingSeconds ?? timing.totalSeconds, Boolean(effectiveShotText(shot)), shot.thirtySecondMode)
}

function promptPreviewWarnings(shot: Shot) {
  const warnings: string[] = []
  const configuredCharacters = shot.characters.filter((character) => character.name.trim())
  const text = effectiveShotText(shot)

  if (!configuredCharacters.length) {
    warnings.push('未配置角色')
  }

  if (!hasConfiguredScenes(shot)) {
    warnings.push('未配置场景')
  }

  if (!shot.thirtySecondMode && isVoiceOverflow(shot)) {
    warnings.push('发生角色超过 3 个')
  }

  const timing = shotTimingAnalysis(shot)
  const seconds = timing.settingSeconds ?? timing.totalSeconds
  const min = 4
  const max = 15 * (shot.thirtySecondMode ? 2 : 1)

  if (text && (seconds < min || seconds > max)) {
    warnings.push(`${timing.settingSeconds === null ? '推荐' : '设置'}时长 ${formatTimingSeconds(seconds)}，超出推荐范围 ${formatTimingSeconds(min)}～${formatTimingSeconds(max)}`)
  }

  return warnings
}

function formatPromptPreviewWarnings(warnings: string[]) {
  return warnings.map((warning, index) => `${index + 1}.${warning}`)
}

function promptPreviewStatus(shot: Shot) {
  return shotDisplay(shot).previewStatus.value
}

function buildShotPreviewStatus(shot: Shot): { type: 'success' | 'warning'; message: string; htmlMessage: string } {
  const warnings = promptPreviewWarnings(shot)

  if (warnings.length) {
    const numberedWarnings = formatPromptPreviewWarnings(warnings)

    return {
      type: 'warning',
      message: numberedWarnings.join('\n'),
      htmlMessage: numberedWarnings.map(escapeHtml).join('<br>'),
    }
  }

  return {
    type: 'success',
    message: '提示词检查通过',
    htmlMessage: '提示词检查通过',
  }
}

function shotTextCharacters(shot: Shot, episode: Episode) {
  const assets = assetsFor(state, episode)
  return shot.characters.map(character => ({
    name: character.name,
    includeVoice: character.includeVoice && !assets.find(asset => asset.name === character.name)?.isEnsemble,
  }))
}

function shotReferenceChoices(episode: Episode) {
  const episodes = episode.groupId ? state.episodes.filter(item => item.groupId === episode.groupId) : [episode]
  const configuredAssets = new Set([
    ...assetsFor(state, episode).map(asset => asset.name),
    ...episodes.flatMap(item => item.scenes.flatMap(scene => [scene.name, sceneReferenceName(scene)])),
  ])
  const choices = new Set<string>()
  for (const item of episodes) {
    for (const shot of item.shots) {
      for (const reference of shotReferenceRanges(shot.text, shot.inlineBlocks)) {
        const name = prepareManualReferenceName(reference.label, shot.text.slice(0, reference.from))
        if (/\.mp3$/i.test(formatPromptReferenceName(name)) || configuredAssets.has(name.replace(/\.[a-z\d]+$/i, ''))) continue
        choices.add(reference.label)
      }
    }
  }
  return [...choices]
}

function highlightDialogueReplacements(line: string, replacementTerms: string[]) {
  if (!replacementTerms.length) {
    return escapeHtml(line)
  }

  const pattern = new RegExp(replacementTerms.map(escapeRegExp).join('|'), 'g')
  const highlightedParts: string[] = []
  let cursor = 0

  line.replace(pattern, (match, offset: number) => {
    highlightedParts.push(escapeHtml(line.slice(cursor, offset)))
    highlightedParts.push(`<mark class="dialogue-replacement-highlight">${escapeHtml(match)}</mark>`)
    cursor = offset + match.length
    return match
  })

  highlightedParts.push(escapeHtml(line.slice(cursor)))
  return highlightedParts.join('')
}

function escapeRegExp(value: string) {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
}

function escapeHtml(value: string) {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;')
}
function toggleEpisodeFirstFrameModeFromShot(shot: Shot) {
  const enabled = !shot.firstFrameMode
  episodeForShot(shot).shots.forEach((item) => {
    item.firstFrameMode = enabled
  })
  notify.success(`已${enabled ? '开启' : '关闭'}本集全部首帧`)
}

function toggleEpisodeThirtySecondModeFromShot(shot: Shot) {
  const enabled = !shot.thirtySecondMode
  episodeForShot(shot).shots.forEach((item) => {
    item.thirtySecondMode = enabled
  })
  notify.success(`已将本集全部分镜切换为 ${enabled ? 'SD2.5' : 'SD2.0'}`)
}

function shotIndex(shot: Shot) {
  return episodeForShot(shot).shots.findIndex((item) => item.id === shot.id) ?? -1
}

function previousShotTail(index: number, count = 1, episode = activeEpisode.value!) {
  const previous = episode.shots[index - 1]
  return takeTrailingPunctuationSegments(previous?.text ?? '', count)
}

function nextShotHead(index: number, count = 1, episode = activeEpisode.value!) {
  const next = episode.shots[index + 1]
  return takeLeadingPunctuationSegments(next?.text ?? '', count)
}

function connectedPreviousText(shot: Shot, index: number) {
  return previousShotTail(index, shot.connectPreviousCount, episodeForShot(shot))
}

function connectedNextText(shot: Shot, index: number) {
  return nextShotHead(index, shot.connectNextCount, episodeForShot(shot))
}

function shotConnectionValue(shot: Shot, index: number) {
  const connection = normalizeStoredShotConnection(
    shot.connectPreviousCount,
    shot.connectPrevious,
    shot.connectNextCount,
    shot.connectNext,
    index > 0,
    index < episodeForShot(shot).shots.length - 1,
  )

  return [
    connection.connectNext ? -connection.connectNextCount : 0,
    connection.connectPrevious ? connection.connectPreviousCount : 0,
  ]
}

function updateShotConnectionValue(shot: Shot, index: number, value: unknown) {
  if (!Array.isArray(value) || value.length < 2) {
    return
  }

  const nextValue = Number(value[0])
  const previousValue = Number(value[1])
  const lastIndex = episodeForShot(shot).shots.length - 1
  const connectPreviousCount = index > 0 && Number.isFinite(previousValue) && previousValue > 0
    ? normalizeConnectionPunctuationCount(previousValue)
    : 0
  const connectNextCount = index < lastIndex && Number.isFinite(nextValue) && nextValue < 0
    ? normalizeConnectionPunctuationCount(Math.abs(nextValue))
    : 0
  Object.assign(shot, {
    connectPrevious: connectPreviousCount > 0,
    connectPreviousCount,
    connectNext: connectNextCount > 0,
    connectNextCount,
  })
}

function formatShotConnectionTooltip(value: number) {
  if (value < 0) {
    return `启下 ${Math.abs(value)}`
  }

  if (value > 0) {
    return `承上 ${value}`
  }

  return '不衔接'
}

function normalizeEpisodeShotConnections(episode: Episode) {
  const lastIndex = episode.shots.length - 1
  episode.shots.forEach((shot, index) => {
    Object.assign(shot, normalizeStoredShotConnection(
      shot.connectPreviousCount,
      shot.connectPrevious,
      shot.connectNextCount,
      shot.connectNext,
      index > 0,
      index < lastIndex,
    ))
  })
}

function effectiveShotText(shot: Shot, forPrompt = false) {
  const index = shotIndex(shot)
  const episode = episodeForShot(shot)
  let previous = index > -1 ? previousShotTail(index, shot.connectPreviousCount, episode) : ''
  let next = index > -1 ? nextShotHead(index, shot.connectNextCount, episode) : ''
  let text = shot.text
  if (forPrompt) {
    text = shotDetailSource(shot)
    if (previous) {
      const source = episode.shots[index - 1]
      const start = source.text.lastIndexOf(previous)
      previous = protectLiteralShotReferences(source.text, source.inlineBlocks, true).slice(start, start + previous.length)
    }
    if (next) {
      const source = episode.shots[index + 1]
      const start = source.text.indexOf(next)
      next = protectLiteralShotReferences(source.text, source.inlineBlocks, true).slice(start, start + next.length)
    }
  }
  return [previous, text.trim(), next].filter(Boolean).join('\n').trim()
}

async function detectShotCharacters(shot: Shot, options: { silent?: boolean; showConflict?: boolean } = {}) {
  const episode = episodeForShot(shot)
  const showConflict = options.showConflict ?? true

  if (!episode) {
    return false
  }

  const detected = detectCharacters(effectiveShotText(shot), assetsFor(state, episode).map((character) => character.name))
    .map((character) => ({ ...character, includeVoice: character.includeVoice && !isEnsembleCharacter(character.name, episode) }))
  shot.autoSyncNotice = null

  if (!detected.length) {
    shot.pendingDetection = null
    if (!options.silent) {
      notify.info('未识别到本集角色')
    }
    return false
  }

  const currentNames = shot.characters.map((character) => character.name).filter(Boolean)
  const voiceSuggestions = detected
    .filter((character) => character.includeVoice)
    .filter((character) => shot.characters.some((item) => item.name === character.name && !item.includeVoice))
    .map((character) => character.name)

  if (!currentNames.length) {
    if (!await applyShotCharacters(shot, buildDetectedCharacters(detected))) return false
    shot.pendingDetection = null
    if (!options.silent) {
      notify.success('已识别并添加角色配置')
    }
    return true
  }

  const mergeNames = Array.from(new Set([...currentNames, ...detected.map((character) => character.name)]))
  const replaceNames = detected.map((character) => character.name)

  if (sameNames(currentNames, replaceNames) && !voiceSuggestions.length) {
    if (!options.silent) {
      notify.success('角色配置与识别结果一致')
    }
    return true
  }

  shot.pendingDetection = {
    id: createId('detect'),
    detected,
    currentNames,
    mergeNames,
    replaceNames,
    voiceSuggestions,
  }

  if (!showConflict) {
    if (!await applyShotCharacters(shot, mergeDetectedCharacters(shot.characters, detected, true))) return false
    shot.pendingDetection = null
    return true
  }

  detectionConflictShotId.value = shot.id
  detectionDialogVisible.value = true
  return false
}

function characterConfigSignature(characters: CharacterConfig[]) {
  return characters
    .map((character) => `${character.name.trim()}::${character.includeVoice ? '1' : '0'}`)
    .join('\n')
}

function detectionMergeChanged() {
  const shot = detectionConflictShot.value
  const pending = shot?.pendingDetection

  if (!shot || !pending) {
    return false
  }

  return characterConfigSignature(shot.characters) !== characterConfigSignature(mergeDetectedCharacters(shot.characters, pending.detected, true))
}

function detectionReplaceChanged() {
  const shot = detectionConflictShot.value
  const pending = shot?.pendingDetection

  if (!shot || !pending) {
    return false
  }

  return characterConfigSignature(shot.characters) !== characterConfigSignature(buildDetectedCharacters(pending.detected))
}

async function mergeActiveDetection() {
  const shot = detectionConflictShot.value

  if (!shot?.pendingDetection) {
    detectionDialogVisible.value = false
    return
  }

  if (!detectionMergeChanged()) {
    return
  }

  if (!await applyShotCharacters(shot, mergeDetectedCharacters(shot.characters, shot.pendingDetection.detected, true))) return
  notify.success('已合并角色配置')
  shot.pendingDetection = null
  detectionConflictShotId.value = null
  detectionDialogVisible.value = false
}

async function replaceActiveDetection() {
  const shot = detectionConflictShot.value

  if (!shot?.pendingDetection) {
    detectionDialogVisible.value = false
    return
  }

  if (!detectionReplaceChanged()) {
    return
  }

  if (!await applyShotCharacters(shot, buildDetectedCharacters(shot.pendingDetection.detected))) return
  notify.success('已替换角色配置')
  shot.pendingDetection = null
  detectionConflictShotId.value = null
  detectionDialogVisible.value = false
}

function cancelActiveDetection() {
  const shot = detectionConflictShot.value

  if (shot?.pendingDetection) {
    shot.pendingDetection = null
  }

  detectionConflictShotId.value = null
  detectionDialogVisible.value = false
}

function normalizePromptReview(review: unknown): PromptReview {
  if (!review || typeof review !== 'object') {
    return createPromptReview()
  }

  const value = review as Partial<PromptReview>
  const rating = typeof value.rating === 'number' && Number.isFinite(value.rating)
    ? Math.max(0, Math.min(5, Math.round(value.rating)))
    : 0
  const drawCount = typeof value.drawCount === 'number' && Number.isFinite(value.drawCount)
    ? Math.max(1, Math.min(8, Math.round(value.drawCount * 2) / 2))
    : 1

  return {
    rating,
    drawCount,
    notePrefix: typeof value.notePrefix === 'string' ? value.notePrefix : '',
    note: typeof value.note === 'string' ? value.note : '',
  }
}

function normalizeEpisodeProductionData(data: unknown): EpisodeProductionData {
  if (!data || typeof data !== 'object') {
    return createEpisodeProductionData()
  }

  const value = data as Partial<EpisodeProductionData>

  return {
    pointUsage: typeof value.pointUsage === 'number' && Number.isFinite(value.pointUsage) ? Math.max(0, Math.round(value.pointUsage)) : 0,
    pointCost: typeof value.pointCost === 'number' && Number.isFinite(value.pointCost) ? Math.max(0, Number(value.pointCost.toFixed(4))) : 0,
    productionDate: typeof value.productionDate === 'string' ? value.productionDate : '',
  }
}

function isShotReviewed(shot: Shot) {
  return shot.review.rating > 0
    || shot.review.drawCount !== 1
    || Boolean(shot.review.notePrefix.trim())
    || Boolean(shot.review.note.trim())
}

function isEpisodeAutoStarred(episode: Episode) {
  return episode.shots.length > 0 && episode.shots.every(isShotReviewed)
}

function isGroupAutoStarred(groupId: string) {
  const episodes = episodesForGroup(groupId)
  return episodes.length > 0 && episodes.every(isEpisodeAutoStarred)
}

function isReviewDefault(review: PromptReview) {
  return review.rating === 0
    && review.drawCount === 1
    && !review.notePrefix.trim()
    && !review.note.trim()
}

function calculateAutomaticReviewRating(drawCount: number, notePrefix: string) {
  const normalizedDrawCount = Math.max(1, Math.min(8, drawCount))
  const drawCountPenalty = normalizedDrawCount > 6 ? 3 : normalizedDrawCount > 4 ? 2 : normalizedDrawCount > 2 ? 1 : 0
  const notePrefixCategory = notePrefix.split('→')[0]?.trim() ?? ''
  const notePrefixPenalty = notePrefixCategory === '抽卡失误' ? 1 : 0

  return Math.max(1, Math.min(5, 5 - drawCountPenalty - notePrefixPenalty))
}

function updateAutomaticReviewRating() {
  const drawCount = currentReviewDrawCount()

  if (!drawCount) {
    reviewDraft.value.rating = 0
    return
  }

  reviewDraft.value.drawCount = drawCount
  reviewDraft.value.rating = calculateAutomaticReviewRating(drawCount, reviewDraft.value.notePrefix)
}

function currentReviewDrawCount() {
  return reviewDrawCountMode.value || (isValidReviewDrawCount(reviewCustomDrawCount.value) ? reviewCustomDrawCount.value : null)
}

function isValidReviewDrawCount(value: unknown): value is number {
  return typeof value === 'number' && Number.isInteger(value * 2) && value >= 1 && value <= 8
}

function selectReviewDrawCountMode(value: string | number | boolean | undefined) {
  reviewDrawCountMode.value = value as ReviewDrawCountMode
  reviewCustomDrawCount.value = undefined
  updateAutomaticReviewRating()
}

function updateReviewCustomDrawCount(value: number | null | undefined) {
  if (!isValidReviewDrawCount(value)) {
    return
  }

  reviewDrawCountMode.value = ''
  reviewDraft.value.drawCount = value
}

function finalizeReviewDrawCountInput() {
  updateAutomaticReviewRating()
}

function updateReviewNotePrefix(value: unknown) {
  const path = Array.isArray(value) ? value.filter((item): item is string => typeof item === 'string') : []
  reviewNotePrefixPath.value = path
  reviewDraft.value.notePrefix = path.length === 2 ? path.join('→') : ''
  updateAutomaticReviewRating()
}

function formatReviewNote(review: PromptReview) {
  const prefix = review.notePrefix.trim()
  const note = review.note.trim()

  if (prefix && note) {
    return `${prefix}：${note}`
  }

  return prefix || note || '无'
}

function resetReviewDraft() {
  reviewDraft.value = createPromptReview()
  reviewDrawCountMode.value = ''
  reviewCustomDrawCount.value = undefined
  reviewNotePrefixPath.value = []
}

function clearReviewDialog() {
  resetReviewDraft()

  const shot = activeReviewShot.value

  if (!shot) {
    return
  }

  shot.review = normalizePromptReview(reviewDraft.value)
  notify.success('已清空评分')
}

function openReviewDialog(shot: Shot) {
  const episode = state.episodes.find((episode) => episode.shots.some((item) => item.id === shot.id))
  if (!episode) return
  activeReviewEpisodeId.value = episode.id
  activeReviewShot.value = shot
  reviewDraft.value = { ...normalizePromptReview(shot.review) }
  const isDefaultReview = isReviewDefault(reviewDraft.value)
  reviewDrawCountMode.value = isDefaultReview
    ? ''
    : reviewDrawCountOptions.find((count) => count === reviewDraft.value.drawCount) ?? ''
  reviewCustomDrawCount.value = reviewDrawCountMode.value || isDefaultReview ? undefined : reviewDraft.value.drawCount
  reviewNotePrefixPath.value = reviewDraft.value.notePrefix.split('→').filter(Boolean)
  reviewDialogVisible.value = true
}

function saveReviewDialog() {
  const shot = activeReviewShot.value

  if (!shot) {
    reviewDialogVisible.value = false
    return
  }

  const drawCount = currentReviewDrawCount()

  if (!drawCount) {
    notify.warning('请输入抽卡次数')
    return
  }

  reviewDraft.value.drawCount = drawCount
  updateAutomaticReviewRating()
  const normalizedReview = normalizePromptReview(reviewDraft.value)

  if (isReviewDefault(normalizedReview)) {
    notify.warning('请至少填写一项评分内容')
    return
  }

  shot.review = normalizedReview
  reviewDialogVisible.value = false
  notify.success('已保存评分')
}

function openReviewSummary(episode = activeEpisode.value) {
  if (!episode) return
  const alreadyOpen = dataDialogVisible.value
  reviewDialogVisible.value = false
  reviewSummaryEpisodeId.value = episode.id
  activeGroupSummaryId.value = episode.groupId
  groupSummaryScrollEpisodeId = episode.id
  dataDialogVisible.value = true
  if (alreadyOpen) void nextTick(restoreGroupSummaryPosition)
}

function openGroupSummary(groupId: string | null | undefined) {
  if (!groupId || !state.episodeGroups.some((group) => group.id === groupId)) {
    return
  }

  const alreadyOpen = dataDialogVisible.value
  reviewDialogVisible.value = false
  activeGroupSummaryId.value = groupId
  reviewSummaryEpisodeId.value = null
  groupSummaryScrollEpisodeId = null
  dataDialogVisible.value = true
  if (alreadyOpen) void nextTick(restoreGroupSummaryPosition)
}

function clearDataDialogContext() {
  if (dataDialogVisible.value) return
  reviewSummaryEpisodeId.value = null
  activeGroupSummaryId.value = null
}

function clearReviewContext() {
  if (reviewDialogVisible.value) return
  activeReviewShot.value = null
  activeReviewEpisodeId.value = null
  resetReviewDraft()
}

function updateGroupResultTier(value: number | undefined | '') {
  const group = activeGroupSummary.value
  if (!group) return
  const tier = groupResultTiers.find((tier) => tier.playCount === value)
  group.results.playCount = tier?.playCount ?? 0
  group.results.commission = tier?.commission ?? 0
}

function openDialogueDialog(episode: Episode) {
  dialogueEpisodeId.value = episode.id
  const savedDialogue = episode.extractedDialogueText
  dialogueView.value = 'original'
  dialogueOriginalDraft.value = savedDialogue ?? extractDialogueText(dialogueSourceText.value)
  dialogueReplacedDraft.value = savedDialogue == null
    ? extractDialogueText(dialogueSourceText.value, state.globalConfig.dialogueExtraction.replacementRules)
    : replaceDialogueText(savedDialogue, state.globalConfig.dialogueExtraction.replacementRules)
  dialogueDialogVisible.value = true
}

function resetDialogueExtraction() {
  const original = dialogueSourceText.value
  dialogueOriginalDraft.value = extractDialogueText(original)
  dialogueReplacedDraft.value = extractDialogueText(original, state.globalConfig.dialogueExtraction.replacementRules)
}

function resetDialogueDialog() {
  dialogueEpisodeId.value = null
  dialogueOriginalDraft.value = ''
  dialogueReplacedDraft.value = ''
  dialogueView.value = 'original'
}

function toggleDialogueReplacement() {
  if (dialogueView.value === 'replaced') {
    dialogueView.value = 'original'
    return
  }

  dialogueReplacedDraft.value = replaceDialogueText(dialogueOriginalDraft.value, state.globalConfig.dialogueExtraction.replacementRules)
  dialogueView.value = 'replaced'
}

async function copyExtractedDialogue() {
  const episode = dialogueEpisode.value
  if (!episode || dialogueSaving.value) return

  if (!dialogueOutputDraft.value.trim()) {
    notify.warning('暂无可复制的台词')
    return
  }

  dialogueSaving.value = true
  try {
    const copied = await copyText(dialogueOutputDraft.value)
    if (!copied) {
      notify.error('复制失败，请手动选择文本复制')
      return
    }
    episode.extractedDialogueText = dialogueOutputDraft.value
    if (!await saveNow()) return
    notify.success('已复制并保存台词')
    dialogueDialogVisible.value = false
  } finally {
    dialogueSaving.value = false
  }
}

function promptFor(shot: Shot, detailOnly = false) {
  const display = shotDisplay(shot)
  return (detailOnly ? display.detail : display.full).value
}

function buildShotPrompt(shot: Shot, detailOnly: boolean) {
  const group = state.episodeGroups.find((item) => item.id === episodeForShot(shot).groupId)
  const profileId = group?.promptProfileId ?? state.globalConfig.prompt.activeProfileId
  const args = [
    state.globalConfig,
    shot,
    profileId,
    undefined,
  ] as const
  const characters = assetsFor(state, episodeForShot(shot))
  const referenceName = formatShotReference(episodeForShot(shot), shotIndex(shot), state.episodes)
  const referenceMode = group?.referenceMode ?? state.globalConfig.prompt.referenceMode
  const appearanceReferencePrefix = `${parseEpisodeNumber(episodeForShot(shot).title)}-${normalizeShotUnitNumber(shot.unitNumber)}`
  const detailSource = effectiveShotText(shot, true)
  return detailOnly
    ? composeShotDetail(...args, characters, referenceName, referenceMode, detailSource)
    : composePrompt(...args, characters, referenceName, referenceMode, appearanceReferencePrefix, episodeForShot(shot).id, unitCharactersFor(episodeForShot(shot), shot), detailSource)
}

function unitCharactersFor(episode: Episode, shot: Shot) {
  return episode.units.find(unit => unit.id === shot.unitId || unit.unitNumber === shot.unitNumber)?.characters ?? []
}

function isEditableShortcutTarget(target: EventTarget | null) {
  if (!(target instanceof HTMLElement)) {
    return false
  }

  if (target.isContentEditable) {
    return true
  }

  const tagName = target.tagName.toLowerCase()
  return (tagName === 'input' && (target as HTMLInputElement).type !== 'radio') || tagName === 'textarea' || tagName === 'select'
}

function isShortcutBlocked() {
  return workspaceView.value !== 'editor' || episodeSwitchVisible.value || outfitAssignmentVisible.value || materialDialogVisible.value
    || globalDialogVisible.value
    || webDavAuthVisible.value
    || pointLedgerVisible.value
    || detectionDialogVisible.value
    || dataDialogVisible.value
    || reviewDialogVisible.value
    || dialogueDialogVisible.value
    || episodeScriptDialogVisible.value
}

function handleShotNumberShortcut(event: KeyboardEvent) {
  if (event.defaultPrevented || event.ctrlKey || event.metaKey || event.shiftKey || event.isComposing) {
    return
  }

  if (!/^[1-9]$/.test(event.key) || isShortcutBlocked() || isEditableShortcutTarget(event.target)) {
    return
  }

  const shot = activeEpisode.value?.shots[Number(event.key) - 1]

  if (!shot) {
    return
  }

  event.preventDefault()

  if (event.altKey) {
    void copyPrompt(shot)
    return
  }

  selectShotView(shot)
}

function shotCopyLabel(shot: Shot) {
  const episode = episodeForShot(shot)
  const index = episode?.shots.findIndex((item) => item.id === shot.id) ?? -1
  return episode && index >= 0 ? formatShotNumber(episode, index) : '当前'
}

async function copyShotNumber(shot: Shot) {
  const label = shotCopyLabel(shot)
  const copied = await copyText(label)

  if (copied) {
    notify.success(`已复制分镜编号 ${label}`)
    return
  }

  notify.error('复制失败，请手动选择文本复制')
}

async function copySceneReference(shot: Shot, scene: SceneConfig) {
  const reference = shot.usePositionReference ? formatShotReference(episodeForShot(shot), shotIndex(shot), state.episodes) : sceneReferenceName(scene)
  const label = formatPromptReferenceName(reference)
  if (await copyText(label)) notify.success(`已复制${shot.usePositionReference ? '引用序号' : '场景引用'} ${label}`)
  else notify.error('复制失败，请手动选择文本复制')
}

function isBlankShotCopyTarget(target: EventTarget | null) {
  if (!(target instanceof HTMLElement)) {
    return false
  }

  if (isEditableShortcutTarget(target)) {
    return false
  }

  return !target.closest([
    'button',
    'a',
    'pre',
    '.el-button',
    '.el-input',
    '.el-textarea',
    '.el-select',
    '.el-checkbox',
    '.el-tag',
    '.cell-title',
    '.config-line',
    '.empty-note',
    '.shot-text-editor',
    '.script-inline-stats',
    '.shot-index',
    '.shot-index-area',
    '.shot-tools',
  ].join(','))
}

function copyPromptFromShotBlank(event: MouseEvent, shot: Shot) {
  if (!isBlankShotCopyTarget(event.target)) {
    return
  }

  event.preventDefault()
  void copyPrompt(shot)
}

async function copyPrompt(shot: Shot) {
  const copied = await copyText(promptFor(shot))

  if (copied) {
    const status = promptPreviewStatus(shot)
    const message = `已复制 ${shotCopyLabel(shot)}`

    if (status.type === 'warning') {
      notify.warning(`${message}\n${status.message}`)
    } else {
      notify.success(message)
    }

    return
  }

  notify.error('复制失败，请手动选择文本复制')
}

async function copyShotDetail(shot: Shot) {
  const copied = await copyText(promptFor(shot, true))

  if (copied) {
    notify.success('已复制分镜详情')
    return
  }

  notify.error('复制失败，请手动选择文本复制')
}

async function copyCharacterSettings(shot: Shot) {
  const episode = episodeForShot(shot)
  const group = state.episodeGroups.find(group => group.id === episode.groupId)
  const detailed = (group?.referenceMode ?? state.globalConfig.prompt.referenceMode) === 'detailed'
  const copied = await copyText(formatPromptReferences(composeCharacterSettings(shot, assetsFor(state, episode), detailed, `${parseEpisodeNumber(episode.title)}-${shot.unitNumber}`, episode.id, unitCharactersFor(episode, shot))))

  if (copied) {
    notify.success('已复制角色配置')
    return
  }

  notify.error('复制失败，请手动选择文本复制')
}

function preventBrowserContextMenu(event: MouseEvent) {
  event.preventDefault()
}

function handleDrawerOutsideClick(event: MouseEvent) {
  const target = event.target
  if (!(target instanceof Element)) return
  if (!target.classList.contains('dismissible-drawer-overlay')) return
  if (target.querySelector('.detection-dialog')) detectionDialogVisible.value = false
  if (target.querySelector('.review-dialog')) reviewDialogVisible.value = false
  if (target.querySelector('.outfit-assignment-drawer')) outfitAssignmentVisible.value = false
}

onMounted(() => {
  refreshHistoryDate()
  window.addEventListener('focus', refreshHistoryDate)
  document.addEventListener('visibilitychange', handleHistoryVisibilityChange)
  window.addEventListener('keydown', handleContactDropdownEscape, true)
  window.addEventListener('keydown', handleShotNumberShortcut)
  document.addEventListener('contextmenu', preventBrowserContextMenu)
  document.addEventListener('click', handleDrawerOutsideClick)
  document.addEventListener('pointerdown', handleShotTimeConfirmationPointerDown)
  window.addEventListener('keydown', handleShotTimeConfirmationKeydown)
})

onUnmounted(() => {
  shotTimingWatchers.forEach(stop => stop())
  shotTimingWatchers.clear()
  cancelAnimationFrame(shotScrollAnimation)
  groupSummaryTableObserver?.disconnect()
  window.clearTimeout(historyDateTimer)
  window.removeEventListener('focus', refreshHistoryDate)
  document.removeEventListener('visibilitychange', handleHistoryVisibilityChange)
  window.removeEventListener('keydown', handleContactDropdownEscape, true)
  window.removeEventListener('keydown', handleShotNumberShortcut)
  document.removeEventListener('contextmenu', preventBrowserContextMenu)
  document.removeEventListener('click', handleDrawerOutsideClick)
  document.removeEventListener('pointerdown', handleShotTimeConfirmationPointerDown)
  window.removeEventListener('keydown', handleShotTimeConfirmationKeydown)
  if (materialSceneTransitionFrame !== null) {
    cancelAnimationFrame(materialSceneTransitionFrame)
  }
  dialogueInputRef?.textarea.removeEventListener('scroll', dialogueInputRef.handler)
  dialogueInputRef?.observer?.disconnect()
})

function namesText(names: string[]) {
  return names.length ? names.join('、') : '无'
}

function sameNames(left: string[], right: string[]) {
  return left.length === right.length && left.every((name) => right.includes(name))
}

async function exportAllEpisodes() {
  const filename = `${archiveFilename()}.json`

  try {
    const result = await saveJson(filename, exportPayload())

    if (result === 'saved') {
      notify.success('已保存备份')
    } else if (result === 'downloaded') {
      notify.warning('无法选择保存位置，已改为默认下载')
    }
  } catch {
    notify.error('备份导出失败')
  }
}

function exportPayload(): ExportPayload {
  return {
    version: state.version,
    exportedAt: new Date().toISOString(),
    episodeGroups: state.episodeGroups.map((group) => ({
      ...JSON.parse(JSON.stringify(group)),
      starred: isGroupAutoStarred(group.id),
    })) as EpisodeGroup[],
    episodes: state.episodes.map((episode) => ({
      ...JSON.parse(JSON.stringify(episode)),
      starred: isEpisodeAutoStarred(episode),
      characters: JSON.parse(JSON.stringify(assetsFor(state, episode))),
      confirmedMaterialReferences: [...(state.episodeGroups.find(group => group.id === episode.groupId)?.confirmedMaterialReferences ?? episode.confirmedMaterialReferences)],
    })) as Episode[],
    globalConfigSnapshot: JSON.parse(JSON.stringify(state.globalConfig)),
    pointInvoices: JSON.parse(JSON.stringify(state.pointInvoices)),
  }
}

function archiveFilename() {
  const now = new Date()
  const pad = (value: number) => String(value).padStart(2, '0')
  const year = pad(now.getFullYear() % 100)
  const month = pad(now.getMonth() + 1)
  const day = pad(now.getDate())
  const hour = pad(now.getHours())
  const minute = pad(now.getMinutes())

  return `S2P ${year}年${month}月${day}日 ${hour}时${minute}分`
}

async function saveJson(filename: string, payload: unknown): Promise<'saved' | 'downloaded' | 'cancelled'> {
  const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' })
  const pickerWindow = window as SaveFilePickerWindow

  if (window.isSecureContext && pickerWindow.showSaveFilePicker) {
    try {
      const handle = await pickerWindow.showSaveFilePicker({
        suggestedName: filename,
        types: [
          {
            description: 'JSON',
            accept: { 'application/json': ['.json'] },
          },
        ],
      })
      const writable = await handle.createWritable()
      await writable.write(blob)
      await writable.close()
      return 'saved'
    } catch (error) {
      if (error instanceof DOMException && error.name === 'AbortError') {
        return 'cancelled'
      }
    }
  }

  downloadJson(filename, blob)
  return 'downloaded'
}

function downloadJson(filename: string, blob: Blob) {
  const url = URL.createObjectURL(blob)
  const link = document.createElement('a')
  link.href = url
  link.download = filename
  link.click()
  URL.revokeObjectURL(url)
}

async function importBackup(event: Event) {
  const input = event.target as HTMLInputElement
  const file = input.files?.[0]
  input.value = ''
  if (!file) return

  let batch: ImportBatch
  try {
    batch = parseImportPayload(JSON.parse(await file.text()))
  } catch {
    notify.error(`导入失败：文件“${file.name}”不是有效的剧本备份`)
    return
  }

  const importMode = await selectImportMode()
  if (!importMode) return

  try {
    const candidate: AppState = JSON.parse(JSON.stringify(state))
    const importedCount = applyImportBatches([batch], importMode, candidate)
    const scopes = new Set<string>()
    for (const episode of candidate.episodes) {
      const scope = episode.groupId ?? episode.id
      if (scopes.has(scope)) continue
      scopes.add(scope)
      initializeSharedCharacters(candidate, episode)
      if (!await approveCharacterOutfits(candidate, episode, assetsFor(candidate, episode))) return
    }
    await replaceState(candidate)
    if (!activeEpisode.value) returnToLibrary()
    notify.success(importedCount ? `已从备份导入 ${importedCount} 个单集` : '备份已导入')
  } catch (error) {
    notify.error(`导入失败：${error instanceof Error ? error.message : '无法保存备份数据'}`)
  }
}

function parseImportPayload(value: unknown): ImportBatch {
  if (!value || typeof value !== 'object') {
    throw new Error('invalid payload')
  }

  const payload = value as Partial<ExportPayload> & { episodes?: Episode[] }
  const episodes = Array.isArray(payload.episodes) ? payload.episodes : payload.episode ? [payload.episode] : []
  const storedVersion = typeof payload.version === 'number' && Number.isInteger(payload.version) ? payload.version : 1
  const globalConfig = normalizeGlobalConfigSnapshot(payload.globalConfigSnapshot, storedVersion, state.globalConfig)

  if ((!episodes.length && !(Array.isArray(payload.episodes) && Array.isArray(payload.episodeGroups) && globalConfig))
    || episodes.some(episode => typeof episode?.id !== 'string' || !episode.id || !Array.isArray(episode.shots))) {
    throw new Error('invalid episode')
  }

  return {
    groups: payload.episodeGroups,
    episodes,
    globalConfig,
    pointInvoices: normalizePointInvoices(payload.pointInvoices),
  }
}

function groupImportKey(group: EpisodeGroup) {
  return group.id.startsWith(LEGACY_EPISODE_PROJECT_PREFIX) ? group.id : JSON.stringify([group.title, group.archived])
}

function applyImportBatches(batches: ImportBatch[], importMode: ImportMode, state: AppState) {
  applyImportedGlobalConfigs(batches, importMode, state)

  if (importMode === 'replace') {
    state.episodeGroups = []
    state.episodes = []
    state.pointInvoices = []
    state.activeEpisodeId = ''
  }

  const preparedBatches = batches.map((batch) => {
    const sourceConfig = batch.globalConfig ?? state.globalConfig
    const importedGroups = normalizeImportedEpisodeGroups(
      batch.groups,
      sourceConfig,
      state.globalConfig,
    )
    const groupIdMap = new Map(importedGroups.map((group) => [group.sourceId, group.group.id]))
    const importedEpisodes = batch.episodes.map((episode) => normalizeImportedEpisode(episode, groupIdMap))
    const episodeIds = new Map(batch.episodes.map((episode, index) => [episode.id, importedEpisodes[index].id]))
    for (const group of importedGroups) remapPreparation(group.group.preparation, episodeIds, importedEpisodes)
    for (const episode of importedEpisodes) remapPreparation(episode.preparation, episodeIds, importedEpisodes)
    for (const episode of importedEpisodes) for (const shot of episode.shots) {
      if (shot.referenceEpisodeId) {
        shot.referenceEpisodeId = episodeIds.get(shot.referenceEpisodeId) ?? null
        if (!shot.referenceEpisodeId) shot.referenceShotNumber = null
      }
    }
    reconcileShotReferences(importedEpisodes)
    const unitMaps = new Map(batch.episodes.map((episode, index) => [episode.id, new Map([...(episode.units ?? []).map(unit => [unit.unitNumber, unit.unitNumber] as const), ...episode.shots.map((shot, shotIndex) => [normalizeShotUnitNumber(shot.unitNumber), importedEpisodes[index].shots[shotIndex].unitNumber] as const)])]))
    for (const asset of [...importedGroups.flatMap(item => item.group.characters ?? []), ...importedEpisodes.flatMap(item => item.characters)]) {
      mapCharacterUnitReferences(asset, units => units.filter(unit => unitMaps.get(unit.episodeId)?.has(unit.unitNumber)).map(unit => ({ episodeId: episodeIds.get(unit.episodeId)!, unitNumber: unitMaps.get(unit.episodeId)!.get(unit.unitNumber)! })))
    }
    importedEpisodes.forEach((episode, index) => {
      if (episode.groupId) return
      const group = promoteEpisodeToProject(episode, sourceConfig.prompt, batch.episodes[index].id)
      group.promptProfileId = mapPromptProfileId(group.promptProfileId, sourceConfig, state.globalConfig)
      importedGroups.push({ sourceId: group.id, group })
    })
    const importedState = { ...state, episodeGroups: importedGroups.map(item => item.group), episodes: importedEpisodes }
    for (const episode of importedEpisodes) initializeCharacterScopes(importedState, episode, assetsFor(importedState, episode), false)
    return { batch, importedGroups, importedEpisodes }
  })
  // Compare contacts using the final group membership, before any imported value is cleared.
  const mergedGroupIds = new Map<string, string>()
  state.episodeGroups.forEach((group) => {
    const key = groupImportKey(group)
    if (!mergedGroupIds.has(key)) mergedGroupIds.set(key, group.id)
  })
  const contactEpisodes = state.episodes.map(({ id, groupId, title }) => ({ id, groupId, title }))
  preparedBatches.forEach(({ importedGroups, importedEpisodes }) => {
    const groupIdMap = new Map(importedGroups.map(({ group }) => {
      const key = groupImportKey(group)
      const targetId = importMode === 'merge' ? mergedGroupIds.get(key) ?? group.id : group.id
      mergedGroupIds.set(key, targetId)
      return [group.id, targetId]
    }))
    contactEpisodes.push(...importedEpisodes.map(({ id, groupId, title }) => ({
      id, title, groupId: groupId ? groupIdMap.get(groupId) ?? groupId : null,
    })))
  })
  const editableContactIds = contactEditableEpisodeIds(contactEpisodes)
  let importedCount = 0
  const existingEpisodeSignatures = new Map(state.episodes.map((episode) => [episodeImportSignature(episode, state.episodeGroups, editableContactIds, state.episodes), episode.id]))

  preparedBatches.forEach(({ batch, importedGroups, importedEpisodes }) => {
    const episodeIdMap = new Map<string, string>()
    const episodesToImport = importedEpisodes.filter((episode, index) => {
      const signature = episodeImportSignature(episode, importedGroups.map((item) => item.group), editableContactIds, importedEpisodes)
      const existingId = importMode === 'merge' ? existingEpisodeSignatures.get(signature) : undefined
      episodeIdMap.set(batch.episodes[index].id, existingId ?? episode.id)
      if (existingId) {
        const existing = state.episodes.find(item => item.id === existingId)
        if (existing) existing.confirmedMaterialReferences = [...new Set([...existing.confirmedMaterialReferences, ...episode.confirmedMaterialReferences])]
        return false
      }
      existingEpisodeSignatures.set(signature, episode.id)
      return true
    })
    const resolvedIds = new Map(importedEpisodes.map((episode, index) => [episode.id, episodeIdMap.get(batch.episodes[index].id)!]))
    for (const group of importedGroups) remapPreparation(group.group.preparation, resolvedIds, [...state.episodes, ...importedEpisodes])
    for (const episode of importedEpisodes) remapPreparation(episode.preparation, resolvedIds, [...state.episodes, ...importedEpisodes])
    for (const episode of episodesToImport) for (const shot of episode.shots) {
      if (shot.referenceEpisodeId) shot.referenceEpisodeId = resolvedIds.get(shot.referenceEpisodeId)!
    }
    for (const asset of [...importedGroups.flatMap(item => item.group.characters ?? []), ...importedEpisodes.flatMap(item => item.characters)]) {
      mapCharacterUnitReferences(asset, units => units.map(unit => ({ ...unit, episodeId: resolvedIds.get(unit.episodeId)! })))
    }
    const usedGroupIds = new Set(episodesToImport.map((episode) => episode.groupId).filter((id): id is string => Boolean(id)))

    importedGroups
      .filter(({ group }) => usedGroupIds.has(group.id) || !importedEpisodes.some(episode => episode.groupId === group.id)
        || (importMode === 'merge' && state.episodeGroups.some(item => groupImportKey(item) === groupImportKey(group))))
      .forEach(({ group }) => {
        const sameTitleGroup = importMode === 'merge' ? state.episodeGroups.find(item => groupImportKey(item) === groupImportKey(group)) : null

        if (sameTitleGroup) {
          if (sameTitleGroup.characters === null) {
            const owner = state.episodes.find(episode => episode.groupId === sameTitleGroup.id)
            if (owner) initializeSharedCharacters(state, owner)
            else sameTitleGroup.characters = []
          }
          sameTitleGroup.confirmedMaterialReferences = [...new Set([...sameTitleGroup.confirmedMaterialReferences, ...group.confirmedMaterialReferences])]
          if (sameTitleGroup.characters !== null) {
            for (const asset of group.characters ?? []) {
              const existing = sameTitleGroup.characters.find(item => item.name === asset.name)
              if (!existing) sameTitleGroup.characters.push(asset)
              else {
                if (asset.availableUnits !== null) {
                  const units = existing.availableUnits ?? []
                  existing.availableUnits = [...units, ...asset.availableUnits.filter(unit => !units.some(item => item.episodeId === unit.episodeId && item.unitNumber === unit.unitNumber))]
                }
                if (existing.outfits.length > 1 && asset.outfits.length > 1) asset.outfits.forEach(outfit => {
                  const match = existing.outfits.find(item => item.note === outfit.note)
                  if (match) match.units.push(...outfit.units.filter(unit => !match.units.some(item => item.episodeId === unit.episodeId && item.unitNumber === unit.unitNumber)))
                  else existing.outfits.push(outfit)
                })
              }
            }
            for (const episode of episodesToImport.filter(ep => ep.groupId === group.id)) rebindUnitCharacters(episode.units, episode.shots, group.characters ?? [], sameTitleGroup.characters)
          }
          if (!sameTitleGroup.preparation && group.preparation) {
            sameTitleGroup.preparation = group.preparation
            const target = group.preparation.characters.map(asset => {
              const local = sameTitleGroup.characters?.find(item => item.name === asset.name)
              if (!local) return asset
              const available = local.availableUnits ?? []
              return { ...asset, id: local.id, isMain: local.isMain, isEnsemble: local.isEnsemble,
                availableUnits: asset.availableUnits === null ? local.availableUnits : [...available, ...asset.availableUnits.filter(unit => !available.some(item => item.episodeId === unit.episodeId && item.unitNumber === unit.unitNumber))],
                outfits: asset.outfits.map(outfit => {
                const existing = local.outfits.find(item => item.note === outfit.note)
                const units = existing?.units ?? []
                return { ...outfit, id: existing?.id ?? outfit.id, units: [...units, ...outfit.units.filter(unit => !units.some(item => item.episodeId === unit.episodeId && item.unitNumber === unit.unitNumber))] }
              }) }
            })
            target.push(...(sameTitleGroup.characters ?? []).filter(asset => !target.some(item => item.name === asset.name)))
            const selectedName = group.preparation.characters.find(asset => asset.id === group.preparation!.selectedCharacterId)?.name
            for (const ep of group.preparation.episodes) rebindUnitCharacters(ep.units, ep.units.flatMap(unit => unit.shots), group.preparation.characters, target)
            group.preparation.selectedCharacterId = target.find(asset => asset.name === selectedName)?.id ?? null
            group.preparation.characters = JSON.parse(JSON.stringify(target))
          }
          episodesToImport.forEach((episode) => {
            if (episode.groupId === group.id) {
              episode.groupId = sameTitleGroup.id
            }
          })
          return
        }

        state.episodeGroups.push(group)
      })

    episodesToImport.forEach((episode) => {
      state.episodes.push(episode)
      state.activeEpisodeId = episode.id
      importedCount += 1
    })
    state.pointInvoices = mergePointInvoices(state.pointInvoices, remapPointInvoices(batch.pointInvoices, episodeIdMap), new Set(state.episodes.map((episode) => episode.id)))
  })

  for (const episode of state.episodes) initializeCharacterScopes(state, episode, assetsFor(state, episode), false)
  reconcileShotReferences(state.episodes)
  pruneCharacterScopes(state)
  clearInteriorEpisodeContacts(state.episodes)
  clearInteriorSplitEpisodeNumbers(state.episodes)
  return importedCount
}

function applyImportedGlobalConfigs(
  batches: Array<{ globalConfig: GlobalConfig | null }>,
  importMode: ImportMode,
  state: AppState,
) {
  const importedConfigs = batches.map((batch) => batch.globalConfig).filter((config): config is GlobalConfig => Boolean(config))

  if (!importedConfigs.length) {
    return
  }

  if (importMode === 'replace') {
    state.globalConfig = cloneGlobalConfig(importedConfigs[importedConfigs.length - 1])
    return
  }

  state.globalConfig = importedConfigs.reduce(
    (current, imported) => mergeGlobalConfigs(current, imported),
    cloneGlobalConfig(state.globalConfig),
  )
}

async function selectImportMode(): Promise<ImportMode | null> {
  try {
    await ElMessageBox.confirm('「全部替换」会用备份替换当前项目、集数、全局设置和积分记录。「新旧合并」会保留现有数据，并跳过相同的集数。', '选择导入方式', {
      type: 'warning',
      confirmButtonText: '全部替换',
      cancelButtonText: '新旧合并',
      distinguishCancelAndClose: true,
    })
    return 'replace'
  } catch (action) {
    return action === 'cancel' ? 'merge' : null
  }
}

function episodeComparableSignature(episode: Episode, contactPerson: string, splitEpisodeNumber: number | null, assets: CharacterAsset[], episodes: Episode[]) {
  return JSON.stringify({
    title: episode.title,
    showPreviousEpisodeUnit: episode.showPreviousEpisodeUnit,
    showNextEpisodeUnit: episode.showNextEpisodeUnit,
    characters: assets.map(({ name, note, appearanceDescription, appearanceDescriptionEnabled, voiceDescription, voiceDescriptionEnabled, isEnsemble, isMain, availableUnits, outfits }) => ({
      name, note, appearanceDescription, appearanceDescriptionEnabled, voiceDescription, voiceDescriptionEnabled, isEnsemble, isMain,
      availableUnits: availableUnits?.filter(unit => unit.episodeId === episode.id).map(unit => unit.unitNumber).sort((a, b) => a - b) ?? null,
      outfits: outfits.map(outfit => ({ note: outfit.note, appearanceDescription: outfit.appearanceDescription, appearanceDescriptionEnabled: outfit.appearanceDescriptionEnabled, units: outfit.units.filter(unit => unit.episodeId === episode.id).map(unit => unit.unitNumber).sort((a, b) => a - b) })),
    })),
    contactPerson,
    splitEpisodeNumber,
    scenes: episode.scenes,
    props: episode.props,
    productionData: episode.productionData,
    scriptText: episode.scriptText,
    splitScriptText: episode.splitScriptText,
    extractedDialogueText: episode.extractedDialogueText,
    units: episode.units.map(unit => ({ unitNumber: unit.unitNumber, initialNumber: unit.initialNumber, sourceHeading: unit.sourceHeading, scriptText: unit.scriptText, scenes: unit.scenes, defaultSceneKey: unit.defaultSceneKey, characters: unit.characters.map(c => ({ name: assets.find(asset => asset.id === c.characterId)?.name ?? '', voiceOnly: c.voiceOnly, outfit: c.outfitId === 'original' ? 'original' : assets.flatMap(asset => asset.outfits).find(outfit => outfit.id === c.outfitId)?.note ?? null })) })),
    preparation: episode.preparation,
    shots: episode.shots.map((shot) => ({
      text: shot.text,
      remark: shot.remark,
      thirtySecondMode: shot.thirtySecondMode,
      unitNumber: normalizeShotUnitNumber(shot.unitNumber),
      referenceShotNumber: shot.referenceShotNumber,
      referenceEpisodeNumber: shot.referenceEpisodeId ? parseEpisodeNumber(episodes.find(item => item.id === shot.referenceEpisodeId)!.title) : null,
      connectPrevious: shot.connectPrevious,
      connectPreviousCount: shot.connectPreviousCount,
      connectNext: shot.connectNext,
      connectNextCount: shot.connectNextCount,
      scenes: shot.scenes.map((scene) => ({
        name: scene.name,
        time: scene.time,
        space: scene.space,
        statusText: scene.statusText ?? '',
      })),
      usePositionReference: shot.usePositionReference,
      useReverseAngle: shot.useReverseAngle,
      firstFrameMode: shot.firstFrameMode,
      characters: shot.characters.map((character) => ({
        name: character.name,
        outfit: character.outfitId === 'original' ? 'original' : assets.flatMap(asset => asset.outfits).find(outfit => outfit.id === character.outfitId)?.note ?? null,
        voiceOnly: character.voiceOnly === true,
        includeVoice: character.includeVoice,
        includeAppearance: character.includeAppearance,
        statusText: character.statusText ?? '',
      })),
      timingSegments: shot.timingSegments.map((segment) => segment.kind === 'dialogue'
        ? {
            kind: segment.kind,
            sourceText: segment.sourceText,
            speechRate: segment.speechRate,
          }
        : {
            kind: segment.kind,
            sourceText: segment.sourceText,
            mode: segment.mode,
            shotCount: segment.shotCount,
            secondsPerShot: segment.secondsPerShot,
          }),
      inlineBlocks: shot.inlineBlocks,
      precisionTiming: shot.precisionTiming,
      status: shot.status,
      review: normalizePromptReview(shot.review),
    })),
  })
}

function episodeImportSignature(episode: Episode, groups: EpisodeGroup[], editableContactIds: Set<string>, episodes: Episode[]) {
  const group = groups.find((item) => item.id === episode.groupId)
  const contactPerson = editableContactIds.has(episode.id) ? episode.contactPerson : ''
  const splitEpisodeNumber = editableContactIds.has(episode.id) ? episode.splitEpisodeNumber : null
  return JSON.stringify([group ? groupImportKey(group) : null, episodeComparableSignature(episode, contactPerson, splitEpisodeNumber, group?.characters ?? episode.characters, episodes)])
}

function normalizeImportedShotScene(scene: unknown, assets: SceneAsset[]): SceneConfig | null {
  if (!scene || typeof scene !== 'object') {
    return null
  }

  const value = scene as Partial<SceneConfig>
  const name = typeof value.name === 'string' ? value.name.trim() : ''
  const statusText = typeof value.statusText === 'string' ? value.statusText : ''

  if (!name) {
    return null
  }

  const asset = assets.find((item) => item.name === name && (value.time == null || item.time === value.time))

  return createSceneConfig(
    name,
    value.time ?? asset?.time ?? '白天',
    value.space === '无' || value.space === '室外' || value.space === '室内'
      ? value.space
      : asset?.space ?? '室内',
    statusText,
  )
}

function normalizeImportedShotScenes(scenes: unknown, assets: SceneAsset[]): SceneConfig[] {
  if (!Array.isArray(scenes)) {
    return [createSceneConfig()]
  }

  const normalized = scenes
    .map((scene) => normalizeImportedShotScene(scene, assets))
    .filter((scene): scene is SceneConfig => Boolean(scene))

  return normalizeShotSceneSelection(normalized)
}

function normalizeImportedEpisodeGroups(
  groups: unknown,
  sourceConfig: GlobalConfig,
  targetConfig: GlobalConfig,
): Array<{ sourceId: string; group: EpisodeGroup }> {
  if (!Array.isArray(groups)) {
    return []
  }

  return groups
    .map((group, index) => {
      if (!group || typeof group !== 'object') {
        return null
      }

      const value = group as Partial<EpisodeGroup>
      const sourceId = typeof value.id === 'string' ? value.id : ''
      const title = typeof value.title === 'string' && value.title.trim() ? value.title.trim() : `导入项目 ${index + 1}`

      if (!sourceId) {
        return null
      }

      return {
        sourceId,
        group: {
          preparation: normalizePreparation(value.preparation),
          id: sourceId.startsWith(LEGACY_EPISODE_PROJECT_PREFIX) ? sourceId : createId('group'),
          characters: value.characters === null || value.characters === undefined ? null : normalizeCharacterAssets(value.characters),
          confirmedMaterialReferences: normalizeMaterialConfirmations(value.confirmedMaterialReferences),
          title,
          starred: Boolean(value.starred),
          fullName: typeof value.fullName === 'string' ? value.fullName : '',
          archived: Boolean(value.archived),
          results: normalizeGroupResults(value.results),
          colorGrading: value.colorGrading === true,
          filter: value.filter === true,
          referenceMode: normalizeReferenceMode(value.referenceMode),
          promptProfileId: mapPromptProfileId(value.promptProfileId, sourceConfig, targetConfig),
        },
      }
    })
    .filter((group): group is { sourceId: string; group: EpisodeGroup } => Boolean(group))
}

function normalizeImportedEpisode(episode: Episode, groupIdMap = new Map<string, string>()): Episode {
  const scenes = normalizeSceneAssets(episode.scenes)
  const shots = Array.isArray(episode.shots) ? episode.shots : []
  const groupId = typeof episode.groupId === 'string' ? groupIdMap.get(episode.groupId) ?? null : null
  const normalizedShots = shots.map((shot, index) => {
    const connection = normalizeStoredShotConnection(
      shot.connectPreviousCount,
      shot.connectPrevious,
      shot.connectNextCount,
      shot.connectNext,
      index > 0,
      index < shots.length - 1,
    )

    const text = typeof shot.text === 'string' ? shot.text.replace(/\r\n?/g, '\n') : ''
    const characters = Array.isArray(shot.characters)
      ? shot.characters.map((character) => ({ ...character, id: createId('character') }))
      : []
    const timingNames = [...normalizeCharacterAssets(episode.characters).map(character => character.name), ...characters.map(character => character.name)]
    const inlineBlocks = shot.inlineBlocks === undefined
      ? identifyLegacyShotBlocks(text, timingNames, shot.timingSegments, Boolean(shot.firstFrameMode))
      : normalizeShotInlineBlocks(shot.inlineBlocks, text)
    const timingSegments = reconcileTimingSegments(
      text,
      timingNames,
      shot.timingSegments,
      Boolean(shot.firstFrameMode),
      inlineBlocks,
    )

    return {
      ...createShot(),
      ...shot,
      ...connection,
      id: createId('shot'),
      text,
      remark: typeof shot.remark === 'string' ? shot.remark : '',
      thirtySecondMode: typeof shot.thirtySecondMode === 'boolean' ? shot.thirtySecondMode : true,
      unitNumber: normalizeShotUnitNumber(shot.unitNumber),
      referenceShotNumber: shot.referenceShotNumber ?? null,
      referenceEpisodeId: typeof shot.referenceEpisodeId === 'string' ? shot.referenceEpisodeId : null,
      usePositionReference: shot.usePositionReference === true,
      useReverseAngle: false,
      firstFrameMode: Boolean(shot.firstFrameMode),
      pendingDetection: null,
      autoSyncNotice: null,
      undoCharacters: null,
      review: normalizePromptReview(shot.review),
      scenes: normalizeImportedShotScenes(shot.scenes, scenes),
      characters,
      timingSegments,
      inlineBlocks,
      precisionTiming: normalizePrecisionTiming(shot.precisionTiming, { text, inlineBlocks, firstFrameMode: Boolean(shot.firstFrameMode) }),
    }
  })
  if (!episode.units?.length) remapSceneUnitNumbers(scenes, compactShotUnitNumbers(normalizedShots))

  const normalized = {
    ...episode,
    id: createId('episode'),
    title: episode.title || '导入单集',
    showPreviousEpisodeUnit: episode.showPreviousEpisodeUnit === true,
    showNextEpisodeUnit: episode.showNextEpisodeUnit === true,
    groupId,
    starred: Boolean(episode.starred),
    characters: normalizeCharacterAssets(episode.characters),
    confirmedMaterialReferences: normalizeMaterialConfirmations(episode.confirmedMaterialReferences),
    contactPerson: typeof episode.contactPerson === 'string' ? episode.contactPerson.trim() : '',
    splitEpisodeNumber: normalizeSplitEpisodeNumber(episode.splitEpisodeNumber),
    scenes,
    props: [],
    productionData: normalizeEpisodeProductionData(episode.productionData),
    scriptText: typeof episode.scriptText === 'string' ? episode.scriptText : '',
    splitScriptText: normalizeSplitScriptText(episode.splitScriptText, normalizedShots),
    extractedDialogueText: typeof episode.extractedDialogueText === 'string' ? episode.extractedDialogueText : null,
    shots: normalizedShots,
  }
  normalized.preparation = normalizePreparation(episode.preparation)
  normalized.units = normalizeEpisodeUnits(episode.units, normalized, normalizeCharacterAssets(episode.characters))
  normalized.units.forEach(unit => { unit.id = createId('unit') })
  normalized.shots.forEach(shot => { shot.unitId = normalized.units.find(unit => unit.unitNumber === shot.unitNumber)?.id ?? null })
  return normalized
}
</script>
