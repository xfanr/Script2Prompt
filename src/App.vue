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
        <div class="selectable-text">{{ saveError }}</div>
        <el-button size="small" @click="saveNow">重试保存</el-button>
        <el-button size="small" @click="exportAllEpisodes">导出备份</el-button>
      </el-alert>
      <input ref="fileInputRef" class="file-input" type="file" accept="application/json,.json" @change="importBackup" />

      <header v-if="desktop?.showMenu" class="desktop-titlebar">
        <img :src="brandIconUrl" alt="" width="18" height="18" draggable="false">
        <span>短剧工作台</span>
        <button v-for="label in ['工作台','视图']" :key="label" type="button" aria-haspopup="menu"
          @click="desktop.showMenu(label, ($event.currentTarget as HTMLElement).getBoundingClientRect().left)">{{ label }}</button>
        <div class="window-actions">
          <button type="button" title="最小化" aria-label="最小化" @click="desktop.windowAction('minimize')">
            <svg viewBox="0 0 12 12"><path d="M1 6.5h10"/></svg>
          </button>
          <button type="button" :title="maximizeLabel" :aria-label="maximizeLabel" @click="desktop.windowAction('toggle')">
            <svg viewBox="0 0 12 12">
              <path v-if="maximized" d="M3.5 2.5v-2h8v8h-2 M.5 3.5h8v8h-8z"/>
              <rect v-else x="1" y="1" width="10" height="10"/>
            </svg>
          </button>
          <button type="button" title="关闭" aria-label="关闭" @click="desktop.windowAction('close')">
            <svg viewBox="0 0 12 12"><path d="M1 1l10 10M11 1 1 11"/></svg>
          </button>
        </div>
      </header>
      <div class="workspace">
        <header v-if="workspaceView !== 'preparation'" class="workspace-header" :class="{ 'is-library': workspaceView === 'library' }">
          <div class="workspace-header-left">
            <WorkspaceBrand v-if="workspaceView === 'library'" :pending-results="pendingResults" />
            <ProjectNavigation v-else-if="activeEpisode && activeProject" :project="activeProject" @back="returnToLibrary"
              @data="openGroupSummary" @settings="openProjectSettings" v-slot="{ title }">
              <el-dropdown :persistent="false" class="stage-group-switch" trigger="click" popper-class="stage-title-switch-dropdown" @command="switchActiveEpisodeGroup">
                <button class="stage-title-switch-trigger" type="button" :title="activeProject?.title" aria-label="切换剧本">
                  <span>{{ title }}</span>
                </button>
                <template #dropdown>
                  <el-dropdown-menu>
                    <el-dropdown-item
                      v-for="group in sortedEpisodeGroups"
                      :key="group.id"
                      :command="group.id"
                      :aria-current="group.id === activeEpisode.groupId"
                      :disabled="!hasEpisodesInGroup(group.id)"
                    >
                      <span class="stage-title-switch-option">{{ group.title }}<small v-if="!hasEpisodesInGroup(group.id)">无单集</small></span>
                    </el-dropdown-item>
                  </el-dropdown-menu>
                </template>
              </el-dropdown>
              <button class="stage-title-switch-trigger stage-episode-nav" type="button" title="上一集" aria-label="上一集" :disabled="!relativeEpisodes.previous" @click="switchRelativeEpisode(-1)"><el-icon><GoStart /></el-icon></button>
              <el-badge class="episode-unfinished-badge completion-indicator" type="danger" :value="currentEpisodeUnfinishedCount"
                :hidden="!currentEpisodeUnfinishedCount" :show-zero="false"
                badge-class="episode-badge-action">
                <el-dropdown :persistent="false" ref="episodeSwitchDropdownRef" trigger="click" :hide-on-click="false" popper-class="episode-switch-dropdown" @command="switchActiveEpisode" @visible-change="handleEpisodeSwitchVisibleChange">
                  <button class="stage-title-switch-trigger" type="button" title="切换集数" aria-label="切换集数"
                    :aria-description="currentEpisodeUnfinishedCount ? `${currentEpisodeUnfinishedCount} 条分镜未完成` : undefined">
                    <span>{{ activeEpisode.title }}{{ fullyLinkedEpisodes.has(activeEpisode.id) ? ' · 衔接中' : '' }}</span>
                  </button>
                  <template #dropdown>
                    <div class="episode-switch-panel">
                      <div class="episode-manager-list">
                        <el-dropdown-menu class="dialogue-episode-menu">
                          <template v-for="(group,column) in dialogueEpisodeGroups" :key="group[0].id">
                          <el-dropdown-item v-for="(episode,index) in group" :style="{gridColumn:column+1,gridRow:index+1}" :key="episode.id" :command="episode.id" class="episode-manager-row" :aria-current="episode.id === activeEpisode.id">
                            <div v-if="editingEpisodeId === episode.id" class="rename-inline" data-rename-kind="episode" :data-rename-id="episode.id" @click.stop @keydown.stop>
                              <el-input v-model="editingEpisodeNumber" size="small" inputmode="numeric" aria-label="集号"
                                :formatter="filterEpisodeNumberInput" :parser="filterEpisodeNumberInput"
                                @keydown.enter.prevent="finishEpisodeRename(episode)" @keydown.esc.prevent="cancelEpisodeRename(episode)" />
                              <el-button-group size="small">
                                <el-button type="primary" aria-label="确认命名" :disabled="!editingEpisodeNumber" @click="finishEpisodeRename(episode)">确认</el-button>
                                <el-button aria-label="取消命名" @click="cancelEpisodeRename(episode)">取消</el-button>
                              </el-button-group>
                            </div>
                            <template v-else>
                              <span class="stage-title-switch-option">
                                <span>{{ episode.title }} <UiEmoji v-if="isEpisodeAutoStarred(episode)" emoji="⭐️" label="星标" />{{ fullyLinkedEpisodes.has(episode.id) ? ' · 衔接中' : '' }}</span>
                              </span>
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
                              <el-dropdown :persistent="false" trigger="click" popper-class="episode-switch-actions" @command="handleEpisodeCommand($event, episode)" @click.stop>
                                <el-button class="sidebar-row-action-button" :icon="MoreFilled" text aria-label="更多单集操作" @click.stop />
                                <template #dropdown><el-dropdown-menu>
                                  <el-dropdown-item command="summary" :icon="DataAnalysis">数据</el-dropdown-item>
                                  <el-dropdown-item command="edit" :icon="WriteIcon">命名</el-dropdown-item>
                                  <el-dropdown-item command="delete" :icon="Delete">删除</el-dropdown-item>
                                </el-dropdown-menu></template>
                              </el-dropdown>
                            </template>
                          </el-dropdown-item>
                          </template>
                        </el-dropdown-menu>
                      </div>
                    </div>
                  </template>
                </el-dropdown>
                <template #content="{ value }">
                  <button type="button" :title="completionHint" :aria-label="completionHint"
                    @click="setEpisodeBadgeCompletion($event, activeEpisode.id, 'complete')">{{ value }}</button>
                </template>
              </el-badge>
              <button class="stage-title-switch-trigger stage-episode-nav" type="button" title="下一集" aria-label="下一集" :disabled="!relativeEpisodes.next" @click="switchRelativeEpisode(1)"><el-icon><GoEnd /></el-icon></button>
            </ProjectNavigation>
          </div>
          <nav v-if="workspaceView === 'library'" class="project-section-menu workbench-menu workbench-switch-menu" aria-label="项目分类">
            <el-button v-for="section in projectSections" :key="section.id" size="large" text :icon="projectSection === section.id ? section.filledIcon : section.icon" :aria-pressed="projectSection === section.id" @click="selectProjectSection(section.id)">{{ section.title }}</el-button>
          </nav>
          <nav v-else-if="workspaceView === 'editor' && activeEpisode" class="stage-header workbench-menu" aria-label="工作区菜单">
            <el-button :icon="ScriptAnalysisIcon" size="large" text @click="openPreparation">剧本</el-button>
            <el-button v-if="desktop" :icon="CreationTabIcon" size="large" text :bg="imagesOpen" :aria-pressed="imagesOpen" @click="toggleImages">创作</el-button>
          </nav>
          <div class="brand-tools" role="group" aria-label="积分与设置">
            <CanvasAccount v-if="desktop" />
            <el-tooltip :content="String(remainingPoints)" placement="bottom">
              <el-button class="header-points-button" :icon="PointBalanceIcon" link aria-label="积分记录" @click="openPointLedger">{{ formatPoints(remainingPoints) }}</el-button>
            </el-tooltip>
            <el-divider direction="vertical" />
            <el-button
              class="global-config-icon"
              :icon="Setting"
              circle
              title="全局设置"
              aria-label="全局设置"
              @click="openGlobalDialog"
            />
          </div>
        </header>

        <main v-if="workspaceView === 'library'" ref="projectLibraryRef" class="project-library" aria-label="剧本管理" @scroll="rememberProjectScroll">
          <div class="project-library-content">
            <div class="project-library-toolbar">
              <h2>{{ projectSearchKeyword ? '搜索结果' : projectSections.find(section => section.id === projectSection)?.title }}</h2>
              <div class="project-library-tools">
                <el-button v-if="hasDuplicateProjects" text type="primary" :disabled="Boolean(webDavAction)" @click="deduplicateProjects">项目去重</el-button>
                <el-tooltip content="WebDAV 设置" placement="bottom"><el-button :icon="SettingComputerIcon" text circle aria-label="WebDAV 设置" :disabled="Boolean(webDavAction)" @click="webDavDialogVisible = true" /></el-tooltip>
                <el-tooltip content="从云端下载" placement="bottom"><el-button :icon="Download" text circle aria-label="从云端下载" :loading="webDavAction === 'download'" :disabled="Boolean(webDavAction)" @click="requestWebDavTransfer('download')" /></el-tooltip>
                <el-tooltip content="上传到云端" placement="bottom"><el-button :icon="Upload" text circle aria-label="上传到云端" :loading="webDavAction === 'upload'" :disabled="Boolean(webDavAction)" @click="requestWebDavTransfer('upload')" /></el-tooltip>
                <el-input v-model="projectSearch" class="project-search-input" :prefix-icon="Search" clearable placeholder="搜索项目" aria-label="搜索项目" />
              </div>
            </div>
            <div class="project-grid">
              <template v-if="projectSection === 'projects' && !projectSearchKeyword">
                <form v-if="namingEpisodeGroup" v-click-outside="() => cancelEpisodeGroupName()" class="project-card project-create-card project-create-form"
                  @submit.prevent="addEpisodeGroup" @keydown.esc.stop.prevent="cancelEpisodeGroupName(true)">
                  <el-segmented v-model="episodeGroupLanguageDraft" :options="languageOptions" aria-label="台词语言" />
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
                      <el-button class="project-full-name-copy" v-bind="copyIcon('project:' + card.id)" text size="small" :title="feedback === 'project:' + card.id ? '已复制剧名全称' : '复制剧名全称'" :aria-label="feedback === 'project:' + card.id ? '已复制剧名全称' : '复制剧名全称'" @click.stop="copyWithFeedback(card.fullName, 'project:' + card.id)" />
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
                    <el-button class="sidebar-row-action-button" :icon="ProjectCardSettingIcon" text title="设置" aria-label="设置"
                      @click.stop="openProjectSettings(card.group)" />
                    <el-dropdown :persistent="false" trigger="click" popper-class="project-card-dropdown" @command="handleGroupCommand($event, card.group)">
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

        <ScriptPreparationWorkspace ref="preparationWorkspace" v-else-if="workspaceView === 'preparation' && preparationGroup?.preparation"
          v-model="preparationBatch" :state="state" :group-id="preparationGroup.id"
          :applied-episode="preparationEpisode" :applied-characters="preparationGroup.characters ?? preparationEpisode?.characters ?? []" :saving="preparationSaving"
          @close="leavePreparation" @apply="applyPreparation" @add-material="openPreparationMaterialAdd" @edit-character="openPreparationCharacterEdit" @edit-scene="openPreparationSceneEdit">
          <template #brand="{ close }">
            <ProjectNavigation :project="preparationGroup" back-label="返回工作区" @back="close" @data="openGroupSummary" @settings="openProjectSettings" />
          </template>
        </ScriptPreparationWorkspace>
        <div v-else class="workspace-body">
        <aside class="sidebar">
          <el-tabs v-model="workspaceSidebarTab" class="panel episode-panel material-library-panel workspace-sidebar-tabs" aria-label="工作区侧栏">
            <div class="material-library-search-row">
              <el-input v-if="workspaceSidebarTab === 'materials'" v-model="materialLibrarySearch" :prefix-icon="Search" clearable placeholder="搜索素材" aria-label="搜索素材库" />
              <el-input v-else v-model="scriptSearch" :prefix-icon="Search" clearable placeholder="搜索原文" aria-label="搜索剧本原文" />
              <el-button v-if="desktop" :icon="RefreshOneIcon" circle text title="刷新目录和画布" aria-label="刷新目录和画布" :loading="canvasOperation?.mode === 'refresh'" :disabled="canvasBusy" @click="canvas.refresh().catch(canvasError)" />
              <el-dropdown :persistent="false" v-if="activeEpisode" class="dialogue-episode-dropdown" trigger="hover" placement="right-start" @command="openDialogueDialog">
                <el-button :icon="DialogueIcon" text circle title="台词" aria-label="台词" @click="openDialogueDialog(activeEpisode)" />
                <template #dropdown>
                  <el-dropdown-menu class="dialogue-episode-menu">
                    <template v-for="(group, column) in dialogueEpisodeGroups" :key="group[0].id">
                      <el-dropdown-item v-for="(episode, index) in group" :key="episode.id" :style="{ gridColumn: column + 1, gridRow: index + 1 }"
                        :command="episode" :aria-current="episode.id === activeEpisode.id">{{ episode.title }}</el-dropdown-item>
                    </template>
                  </el-dropdown-menu>
                </template>
              </el-dropdown>
            </div>
            <el-tab-pane label="素材库" name="materials">
              <div class="material-library-filters" role="group" aria-label="素材筛选">
                <SidebarEpisodeFilter v-model="materialLibraryEpisodeId" :episodes="activeGroupEpisodes" />
                <el-dropdown v-if="desktop" trigger="click" placement="bottom-start" @command="materialLibraryType = $event">
                  <el-button text class="material-library-filter" aria-label="筛选素材类型">
                    {{ materialLibraryTypeOptions.find(o => o.value === materialLibraryType)?.label }}<el-icon><ArrowDown /></el-icon>
                  </el-button>
                  <template #dropdown><el-dropdown-menu>
                    <el-dropdown-item v-for="option in materialLibraryTypeOptions" :key="option.value" :command="option.value" :aria-current="materialLibraryType===option.value">{{ option.label }}</el-dropdown-item>
                  </el-dropdown-menu></template>
                </el-dropdown>
                <el-segmented v-if="desktop" v-model="canvasGrid" class="segmented-compact material-view" aria-label="素材显示方式" :options="materialViewOptions">
                  <template #default="{ item }">
                    <el-icon class="material-segment-icon" :title="segmentedOptionLabel(item)" :aria-label="segmentedOptionLabel(item)">
                      <component :is="segmentedOptionIcon(item)" />
                    </el-icon>
                  </template>
                </el-segmented>
                <el-segmented v-else v-model="materialLibraryType" :options="materialLibraryTypeOptions" block aria-label="筛选素材类型" />
              </div>
              <el-scrollbar :key="`${materialLibraryEpisodeId || activeEpisode?.groupId}:${materialLibraryType}`" class="material-management-scrollbar">
                <section v-for="section in materialLibrarySections" :key="section.id" class="material-library-section" :aria-label="section.title">
                  <h3 class="material-library-section-title">
                    <UiEmoji :emoji="section.emoji" />{{ section.title }}
                    <el-button v-if="section.id !== 'props'" :icon="AddIcon" link type="primary"
                      :title="'添加' + section.title" :aria-label="'添加' + section.title"
                      @click="openMaterialAddDialog(section.id, materialLibraryEpisode ?? activeEpisode)" />
                  </h3>
                  <div v-if="desktop && canvasGrid" class="canvas-grid" :class="{ 'character-grid': section.id === 'characters' }">
                    <CanvasThumb v-for="item in canvasCards[section.id].filter(x=>!imagesOpen || x.type==='image')" :key="mediaKey(item)" :item="item"
                      :fit="section.id === 'props' ? 'contain' : 'cover'" :reference-index="imagesOpen?imageIndex(item):undefined" @reference="studio?.reference(item)"
                      :label="section.id === 'characters' ? '服装图片' : section.title + '图片'" />
                  </div>
                  <div v-else-if="imagesOpen" class="material-library-cards">
                    <MaterialCard v-for="item in canvasCards[section.id].filter(x=>x.type==='image')" :key="mediaKey(item)"
                      class="image-text-card" :name="item.name" :label="item.name" :shot-numbers="[]" :reference-index="imageIndex(item)"
                      @click="studio?.reference(item)">
                      <template v-if="item.edit" #actions>
                        <el-button class="sidebar-row-action-button" :icon="WriteIcon" text size="small" aria-label="修改素材" @click.stop="item.edit?.()"/>
                      </template>
                    </MaterialCard>
                  </div>
                  <div v-else class="material-library-cards">
                    <template v-if="section.id === 'scenes'">
                      <MaterialCard v-for="item in materialLibraryCards.scenes" :key="sceneAssetKey(item)" class="material-scene-card"
                        :name="item.name" :label="`${sceneAssetLabel(item)}场景素材`"
                        :description="[item.time, item.space === '无' ? '' : item.space].filter(Boolean).join('·')"
                        :shot-numbers="[...item.shots.values()]">
                        <template #actions>
                          <el-button class="sidebar-row-action-button" :icon="WriteIcon" text size="small" aria-label="修改场景素材" :title="!materialLibraryEpisode ? `修改${item.episode.title}的场景素材` : undefined" @click="openMaterialEditDialog('scenes', sceneAssetKey(item), item.episode)" />
                          <el-popconfirm :title="!materialLibraryEpisode ? `确认删除${item.episode.title}的这条场景素材？` : '确认删除这条场景素材？'" confirm-button-text="删除" @confirm="removeMaterial('scenes', sceneAssetKey(item), item.episode)">
                            <template #reference><el-button class="sidebar-row-action-button" :icon="Delete" text size="small" aria-label="删除场景素材" /></template>
                          </el-popconfirm>
                        </template>
                      </MaterialCard>
                    </template>
                    <template v-else-if="section.id === 'characters'">
                      <MaterialCard v-for="item in materialLibraryCards.characters" :key="item.id" class="material-character-card"
                        :name="item.name" :label="`${item.name}角色素材`"
                        :description="item.isMain ? '主角' : item.isEnsemble ? '群像' : '配角'"
                        :shot-numbers="[...item.shots.values()]" :outfit-names="item.outfitNames">
                        <template #actions>
                          <el-button class="sidebar-row-action-button" :icon="WriteIcon" text size="small" :aria-label="`修改角色${item.name}`" @click="openMaterialEditDialog('characters', item.name, item.episode)" />
                          <el-popconfirm title="确认删除此角色及本项目分镜中的角色配置？" confirm-button-text="删除" @confirm="removeMaterial('characters', item.name, item.episode)">
                            <template #reference><el-button class="sidebar-row-action-button" :icon="Delete" text size="small" :aria-label="`从项目删除角色「${item.name}」`" /></template>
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
              <div class="material-library-filters">
                <SidebarEpisodeFilter v-model="scriptScope" :episodes="activeGroupEpisodes" />
              </div>
              <el-scrollbar ref="scriptPanel" class="workspace-original-script selectable-text" aria-label="剧本原文">
                <section v-for="entry in scriptEntries" :key="entry.id">
                  <component v-for="(parts, line) in entry.lines" :key="line" :is="line ? 'p' : 'strong'">
                    <template v-for="(part, i) in parts" :key="i">
                      <mark v-if="i % 2">{{ part }}</mark><template v-else>{{ part }}</template>
                    </template>
                  </component>
                  <span v-if="entry.empty" class="empty-note">本集暂无剧本原文</span>
                </section>
              </el-scrollbar>
            </el-tab-pane>
          </el-tabs>
        </aside>

        <ImageWorkspace v-if="imagesOpen && canvas.config.value" :key="studioKey" ref="studio" :presets="state.globalConfig.imagePresets"
          :config="canvas.config.value" :targets="imageTargets" :wait="waitImage" :save="saveNow" :active="imagesOpen" @create="newImageMaterial" @edit-prompt="deferInputSave"/>
        <main v-if="activeEpisode" v-show="!imagesOpen" class="main-stage">
          <section ref="shotListRef" class="shot-list" @focusin="rememberFocusedShot">
            <ShotRow
              v-for="{ shot, episode, index, order } in displayedShotCards"
              :key="shot.id"
              :id="shotRowElementId(shot.id)"
              :data-shot-id="shot.id"
              class="shot-row"
              :class="{
                'desktop-shot': !!desktop,
                'is-complete': shot.status === 'complete',
                'is-collapsed': isShotCollapsed(shot),
                'is-viewport-placeholder': !isShotMounted(shot.id),
                'is-even-unit': normalizeShotUnitNumber(shot.unitNumber) % 2 === 0,
                'is-same-unit-as-previous':
                  index > 0 &&
                  normalizeShotUnitNumber(episode.shots[index - 1].unitNumber) ===
                    normalizeShotUnitNumber(shot.unitNumber),
              }"
            >
              <div class="shot-meta">
                <div class="shot-index-area">
                  <span class="shot-order">{{ order }}</span>
                  <span v-if="isShotCollapsed(shot)" class="shot-number" @dblclick.stop.prevent="copyWithFeedback(shotCopyLabel(shot), 'number:' + shot.id)">{{ shotCopyLabel(shot) }}（衔接中）</span>
                  <div v-else-if="isShotMounted(shot.id)" class="shot-version-bar" role="group" aria-label="分镜版本与操作" @dblclick.stop>
                      <el-button :icon="AddIcon" text
                        title="复制当前分镜详情和素材为新版本" aria-label="添加版本" @click="addShotVersion(shot, $event)" />
                    <el-segmented class="segmented-compact shot-version-switch" size="small" aria-label="切换分镜版本"
                      :model-value="activeShotVersion(shot).id"
                      :options="shot.detailVersions.map((version, i) => ({value:version.id, label:(i === 0 ? formatShotNumber(episode,index) : '') + (shot.detailVersions.length > 1 ? shotVersionLetter(i) : '')}))"
                      @change="switchShotVersion(shot, shot.detailVersions.find(version => version.id === $event)!)"
                      @dblclick.stop.prevent="copyWithFeedback(shotCopyLabel(shot), 'number:' + shot.id)">
                      <template #default="{item}">
                        <span class="shot-number" :class="{ 'action-success': feedback === 'number:' + shot.id && item.value === activeShotVersion(shot).id }">{{ item.label }}</span>
                      </template>
                    </el-segmented>
                      <el-dropdown v-if="shot.detailVersions.length > 1" trigger="click" placement="bottom-start"
                        :persistent="false" max-height="320px" @command="requestShotDeletion(shot, $event)">
                        <el-button class="shot-delete-trigger" :icon="Delete" text
                          :bg="pendingShotDeletion?.shotId === shot.id" title="删除选项" aria-label="删除选项" />
                        <template #dropdown>
                          <el-dropdown-menu>
                            <el-dropdown-item command="">整体</el-dropdown-item>
                            <el-dropdown-item v-for="(version, versionIndex) in shot.detailVersions" :key="version.id" :command="version.id" :divided="versionIndex === 0">
                              {{ shotVersionLetter(versionIndex) }}
                            </el-dropdown-item>
                          </el-dropdown-menu>
                        </template>
                      </el-dropdown>
                      <el-button v-else class="shot-delete-trigger" :icon="Delete" text
                        :bg="pendingShotDeletion?.shotId === shot.id"
                        title="删除分镜" aria-label="删除分镜" @click="requestShotDeletion(shot)" />
                    <el-popconfirm v-if="pendingShotDeletion?.shotId === shot.id" virtual-triggering
                      :reference-el="pendingShotDeletion.anchor" :trigger="[]" :visible="true"
                      title="确认删除这条分镜？" placement="bottom-start"
                      confirm-button-text="删除"
                      @update:visible="(visible: boolean) => { if (!visible) pendingShotDeletion = null }"
                      @confirm="pendingShotDeletion = null; deleteShot(shot.id)" />
                  </div>
                </div>
                <el-button v-if="!desktop || isShotCollapsed(shot)" class="shot-completion-button" circle v-bind="completionButton(shot, true)" />
              </div>

              <div v-if="isShotMounted(shot.id) && !isShotCollapsed(shot)" class="shot-grid">
                <ShotCell class="script-cell">
                  <div class="cell-title script-title">
                    <div class="script-title-main">
                      <span class="script-title-label">分镜详情</span>
                      <el-button class="title-copy-button" v-bind="copyIcon('detail:' + shot.id)" text type="primary"
                        :title="shotCopyButtonLabel(shot) + '，右键复制纯文本'" :aria-label="shotCopyButtonLabel(shot)"
                        @mousedown.prevent @click="copyShotDetail(shot)" @contextmenu.prevent.stop="copyShotDetail(shot, true)" />
                      <div class="script-title-actions">
                        <el-popover v-if="translations && shotDisplay(shot).unmarkedDialogue.value.length" trigger="click" :width="330">
                          <template #reference>
                            <el-button class="title-copy-button" :icon="DialogueTabIcon" text type="primary" title="编辑无镜头块的译文" aria-label="编辑无镜头块的译文" />
                          </template>
                          <el-scrollbar max-height="45vh">
                            <el-form label-position="top">
                              <el-form-item v-for="line in shotDisplay(shot).unmarkedDialogue.value" :key="line.id" :label="line.text">
                                <el-input v-model="translations[line.id]" type="textarea" :rows="2" resize="none" aria-label="译文" />
                              </el-form-item>
                            </el-form>
                          </el-scrollbar>
                        </el-popover>
                        <el-button class="title-copy-button" :icon="Search" text type="primary" title="识别角色" aria-label="识别角色" @click="detectShotCharacters(shot)" />
                        <ShotAdjustments :shot="shot" @apply="shotEditorRefs.get(shot.id)?.applyAdjustment($event)" />
                      </div>
                    </div>
                    <div class="script-title-stats" role="group" aria-label="分镜时长">
                      <ShotDurationLimitMenu v-model="shot.durationLimitSeconds">
                        <el-button
                          class="shot-mode-trigger"
                          :type="shotDisplay(shot).view.value.text.trim() && shotDisplay(shot).timing.value.totalTenths < 40 ? 'danger' : 'default'"
                          text
                          :aria-label="`时长上限 ${shot.durationLimitSeconds} 秒`"
                          :title="`时长上限 ${shot.durationLimitSeconds} 秒`"
                        >
                          <ShotDurationBadge :tenths="shotDisplay(shot).timing.value.requestedTenths" />
                        </el-button>
                      </ShotDurationLimitMenu>
                    </div>
                  </div>
                  <div class="script-input-wrap">
                    <Transition name="shot-completion">
                      <ShotCompletionPrism v-if="shot.status === 'complete'" />
                    </Transition>
                    <div class="script-textarea-stack">
                      <ShotTextEditor
                        :key="activeShotVersion(shot).id"
                        :ref="(editor) => setShotEditorRef(shot.id, editor)"
                        :history-key="activeShotVersion(shot)"
                        :model-value="shot.content"
                        :translations="translations"
                        :characters="shotDisplay(shot).characters.value"
                        :keyword-pattern="keywordPattern"
                        :timing-character-names="timingCharacterNames(shot)"
                        :timing="shotDisplay(shot).timing.value"
                        :voices="shotDisplay(shot).voices.value"
                        :shot-presets="state.globalConfig.shotPresets"
                        :camera-presets="state.globalConfig.shotCameraPresets"
                        :reference-choices="shotDisplay(shot).referenceChoices"
                        @update:model-value="updateShotContent(shot, $event)"
                      />
                    </div>
                  </div>
                </ShotCell>

                <section class="shot-cell config-cell">
                  <div class="config-group character-config-group">
                    <div class="config-heading character-heading">
                      <div class="character-heading-title">
                        <span>分镜素材</span>
                        <el-button
                          class="title-copy-button"
                          v-bind="copyIcon('materials:' + shot.id)"
                          text
                          type="primary"
                          title="复制角色配置"
                          aria-label="复制角色配置"
                          :disabled="!composeCharacterSettings(shot, assetsFor(state, episode))"
                          @click="copyCharacterSettings(shot)"
                        />
                        <ShotOverwriteMenu label="复用全部素材" emoji="🎬" scene-option :disabled="!shot.characters.length && !hasConfiguredScenes(shot) && !shot.usePositionReference" :options="expanded => materialOverwriteTargets(shot, expanded).map(item => ({ value: item.shot.id, label: `${formatShotNumber(item.episode, item.index)} · ${item.shot.characters.length} 人`, current: item.shot.id === shot.id, divided: item.divided }))" @confirm="(ids, includeScenes) => overwriteShotMaterials(shot, ids, includeScenes)" />
                      </div>
                      <div class="character-heading-actions">
                        <CharacterAddMenu :assets="shotDisplay(shot).availableCharacters.value" :preview-name="asset => characterAppearance(asset, episode.id, shot, unitCharactersFor(episode, shot)).referenceName" :unit="{ episodeId: episode.id, unitNumber: shot.unitNumber }"
                          :boundary-units="neighboringBoundaryUnits(state, episode, shot.unitNumber).map(({ episode, unitNumber }) => ({ episodeId: episode.id, unitNumber }))"
                          :nearby-episode-ids="nearbyCharacterEpisodeIds(episode)" @select="addCharacterToShot(shot, $event)">
                          <el-button class="title-copy-button" :icon="User" text type="primary" title="选择角色" aria-label="选择角色" />
                        </CharacterAddMenu>
                      </div>
                    </div>
                    <div v-for="{scene,thumb,position} in shotDisplay(shot).sceneRows.value" :key="scene.id" class="config-line scene-line">
                      <div class="shot-material-control scene-selection-controls scene-reference-controls">
                        <CanvasThumb v-if="thumb" :item="thumb" label="场景图片" compact><UiEmoji emoji="🧭" /></CanvasThumb>
                        <span v-else class="shot-reference-emoji"><UiEmoji emoji="🧭" /></span>
                        <div class="material-labels">
                          <div class="shot-reference-name scene-name-row">
                            <span class="shot-reference-name-label scene-name-control" :class="{ 'action-success': feedback === 'scene:' + shot.id + scene.id }"
                              :title="scene.name ? sceneReferenceName(scene) : '选择场景'"
                              @dblclick.stop.prevent="scene.name && copyWithFeedback(sceneReferenceName(scene), 'scene:' + shot.id + scene.id)">{{ scene.name || '选择场景' }}</span>
                            <el-dropdown
                              :persistent="false" class="material-choice" trigger="click" :max-height="320" @command="selectShotSceneAsset(episode, scene, $event)">
                              <button class="material-choice-trigger" type="button" aria-label="选择场景" title="选择场景">
                                <el-icon><ArrowDown /></el-icon>
                              </button>
                              <template #dropdown>
                                <el-dropdown-menu class="material-choice-menu">
                                  <el-dropdown-item v-for="item in shotSceneAssetOptions(episode, shot)" :key="sceneAssetKey(item)" :command="item" :aria-current="sceneAssetKey(item) === sceneAssetKey(scene)">
                                    <CanvasOptionImage :item="canvasImage(sceneReferenceName(item))" emoji="🧭" />
                                    <span>{{ sceneAssetLabel(item) }}</span>
                                  </el-dropdown-item>
                                </el-dropdown-menu>
                              </template>
                            </el-dropdown>
                          </div>
                          <div class="material-choice-label">
                            <span v-if="position" :class="{ 'action-success': feedback === 'position:' + shot.id + scene.id }"
                              @dblclick.stop.prevent="copyWithFeedback(position, 'position:' + shot.id + scene.id)">{{ position }}</span>
                            <span v-else>{{ [scene.time, scene.space].filter(value => value !== '无').join('·') }}</span>
                            <el-dropdown :persistent="false" class="material-choice" trigger="click" :max-height="320"
                              @visible-change="!$event && expandedReferenceShotIds.delete(shot.id)">
                              <button class="material-choice-trigger" type="button" :aria-label="`分镜 ${index + 1} 场景号`">
                                <el-icon><ArrowDown /></el-icon>
                              </button>
                              <template #dropdown>
                                <el-dropdown-menu class="material-choice-menu shot-reference-menu">
                                  <li class="material-menu-heading el-select-group__title" role="presentation">
                                    <UiEmoji emoji="🧭" /><span>场景号</span>
                                    <div class="material-menu-scopes">
                                      <el-checkbox size="small" :model-value="expandedReferenceShotIds.has(shot.id)"
                                        :disabled="!shotDisplay(shot).references.value.canToggle" @click.stop
                                        @update:model-value="$event ? expandedReferenceShotIds.add(shot.id) : expandedReferenceShotIds.delete(shot.id)">邻集</el-checkbox>
                                    </div>
                                  </li>
                                  <el-dropdown-item v-for="option in shotDisplay(shot).references.value.options" :key="option.id" :divided="option.divided" :aria-current="option.selected" @click="selectShotReference(shot, option.id)">
                                    <CanvasOptionImage :item="canvasImage(option.name)" emoji="🧭" />
                                    <span>{{ option.name }}<span v-if="option.id === shot.id && !option.selected" class="current-shot-arrow">⬅️</span></span>
                                  </el-dropdown-item>
                                </el-dropdown-menu>
                              </template>
                            </el-dropdown>
                          </div>
                        </div>
                        <el-button class="material-toggle" :icon="PositionReference" :type="shot.usePositionReference ? 'primary' : undefined" :plain="shot.usePositionReference" :aria-pressed="shot.usePositionReference" aria-label="多角色位置参考" :title="shot.usePositionReference ? '关闭多角色位置参考' : '开启多角色位置参考'" @click="shot.usePositionReference = !shot.usePositionReference" />
                      </div>
                      <ShotStatusInput v-model="scene.statusText" class="scene-status-input" label="场景状态">
                        <ShotOverwriteMenu label="复用场景状态" emoji="🧭" :options="expanded => sceneStatusTargets(shot, expanded)" @confirm="overwriteSceneStatus(shot, scene, $event)" />
                      </ShotStatusInput>
                      <el-button
                        class="config-side-action config-edit-button"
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
                    <el-scrollbar class="character-config-scroll">
                    <VueDraggable
                      v-model="shot.characters"
                      class="character-config-list"
                      :animation="150"
                      :bubble-scroll="false"
                      handle=".character-drag-handle"
                      ghost-class="character-drag-ghost"
                    >
                      <div v-if="!shot.characters.length" class="empty-note">暂无角色配置</div>
                      <div v-for="{ character, appearance, thumb, voice, voiceEnabled, voiceType } in shotDisplay(shot).characterRows.value" :key="character.id" class="config-line character-line">
                      <el-button
                        class="config-side-action character-drag-handle"
                        :icon="Sort"
                        text
                        type="primary"
                        title="拖拽排序"
                        aria-label="拖拽排序"
                      />
                      <div class="character-identity-controls">
                        <div class="shot-material-control character-name-input" role="group" aria-label="角色素材">
                          <CanvasThumb v-if="thumb" :item="thumb" :label="thumb.type==='audio'?'音频文件':'服装图片'" class="outfit-preview" compact><UiEmoji :emoji="appearance.emoji" /></CanvasThumb>
                          <button v-else class="shot-reference-emoji" type="button" title="修改角色" :aria-label="'修改角色'+character.name"
                            :disabled="!assetsFor(state, episode).some(item => item.name === character.name)"
                            @click="openMaterialEditDialog('characters', character.name, episode)">
                            <UiEmoji :emoji="appearance.emoji" />
                          </button>
                          <div class="material-labels">
                            <span class="shot-reference-name character-name-text" :title="character.name" @dblclick.stop.prevent="character.name && copyWithFeedback(character.name, 'role:' + shot.id + character.id)">
                              <span class="shot-reference-name-label" :class="{ 'action-success': feedback === 'role:' + shot.id + character.id }">{{ character.name }}</span>
                            </span>
                            <div v-if="!character.voiceOnly || appearance.ensemble" class="material-choice-label">
                              <span :title="appearance.outfitName" :class="{ 'action-success': feedback === 'outfit:' + shot.id + character.id }"
                                @dblclick.stop.prevent="appearance.referenceName && copyWithFeedback(appearance.referenceName, 'outfit:' + shot.id + character.id)">{{ appearance.outfitName || (appearance.outfits.length > 1 ? '待分配' : '') }}</span>
                              <el-dropdown
                                :persistent="false" v-if="appearance.outfits.length > 1" :max-height="320" class="material-choice" trigger="click" @command="character.outfitId = $event || null">
                                <button class="material-choice-trigger" type="button" :title="appearance.outfitName" :aria-label="`${character.name}服装`">
                                  <el-icon><ArrowDown /></el-icon>
                                </button>
                                <template #dropdown>
                                  <el-dropdown-menu class="material-choice-menu">
                                    <el-dropdown-item v-for="outfit in shotOutfitSelection(appearance.outfits, appearance.unitOutfitId, character.outfitId).options" :key="outfit.value" :command="outfit.value" :aria-current="outfit.selected">
                                      <CanvasOptionImage :emoji="appearance.emoji" :item="outfit.label === '待分配' ? undefined : canvasImage(canvasOutfit(character.name, outfit.label))" />
                                      <span>{{ outfit.label }}<UiEmoji v-if="outfit.value === ''" class="follow-unit" emoji="💡" label="跟随单元" /></span>
                                    </el-dropdown-item>
                                  </el-dropdown-menu>
                                </template>
                              </el-dropdown>
                            </div>
                          </div>
                          <el-button
                            class="material-toggle"
                            :disabled="appearance.ensemble || character.voiceOnly || !appearance.appearanceEnabled"
                            :type="appearance.includeAppearance ? 'primary' : undefined"
                            :plain="appearance.includeAppearance"
                            :icon="OutfitDescriptionIcon"
                            :aria-pressed="appearance.includeAppearance"
                            :title="appearance.includeAppearance ? appearance.description : '开启服装描述'"
                            :aria-label="appearance.ensemble ? '群像形象描述始终输出' : appearance.includeAppearance ? '关闭服装描述' : '开启服装描述'"
                            @click="character.includeAppearance = !appearance.includeAppearance"
                          />
                          <CanvasHover :item="voice">
                            <el-button
                              class="material-toggle voice-toggle"
                              :disabled="appearance.ensemble"
                              :type="voiceType"
                              :plain="voiceEnabled"
                              :icon="voiceEnabled ? Microphone : Mute"
                              :title="desktop && voice ? undefined : appearance.ensemble ? '角色群像不使用音色' : characterVoiceDescription(character.name, episode) || (voiceEnabled ? '关闭音色' : '开启音色')"
                              :aria-label="appearance.ensemble ? '角色群像不使用音色' : voiceEnabled ? '关闭音色' : '开启音色'"
                              :aria-description="voiceType === 'danger' ? '缺少音频' : voiceType === 'warning' ? '音色数量超限' : undefined"
                              :aria-pressed="voiceEnabled"
                              @click="character.includeVoice = !character.includeVoice"
                            />
                          </CanvasHover>
                        </div>
                      </div>
                      <ShotStatusInput v-model="character.statusText" class="character-status-input" label="角色状态">
                        <el-icon v-if="!character.name.trim()" class="status-sync-suffix-icon is-disabled" title="请先选择角色" aria-label="请先选择角色"><OverwriteIcon /></el-icon>
                        <ShotOverwriteMenu v-else label="复用角色状态" :emoji="appearance.emoji" :options="expanded => characterStatusSources(shot, character, expanded).map(option => ({ value: option.character.id, label: option.label, current: option.character.id === character.id, divided: option.divided }))" @confirm="confirmCharacterStatusOverwrite(shot, character, $event)" />
                      </ShotStatusInput>
                      <el-button
                        class="config-side-action config-edit-button"
                        :icon="DeleteCharacterIcon"
                        type="primary"
                        text
                        size="small"
                        title="从分镜移除角色"
                        :aria-label="'从分镜移除角色「'+character.name+'」'"
                        @click="removeCharacterFromShot(shot, character.id)"
                      />
                      </div>
                    </VueDraggable>
                    </el-scrollbar>
                    <ShotPropList :key="activeShotVersion(shot).id"
                      :references="shotDisplay(shot).propReferences"
                      @edit="(tokens, anchor) => shotEditorRefs.get(shot.id)?.openToken(tokens, anchor)" />
                  </div>
                </section>

                <ShotCell class="preview-cell">
                  <VideoHistory v-if="desktop && videoVisible(shot)" :key="activeShotVersion(shot).id"
                    :id="activeShotVersion(shot).id" :shot="shot" />
                  <template v-else>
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
                          v-bind="copyIcon('prompt:' + shot.id)"
                          text
                          type="primary"
                          title="复制完整提示词"
                          aria-label="复制完整提示词"
                          @click="copyPrompt(shot)"
                        />
                        <el-button type="primary" text :bg="shot.showOutputSeconds !== false"
                          :aria-pressed="shot.showOutputSeconds !== false"
                          :title="shot.showOutputSeconds === false ? '显示输出秒数' : '隐藏输出秒数'"
                          @click="shot.showOutputSeconds = shot.showOutputSeconds === false">秒数</el-button>
                      </span>
                    </div>
                    <pre class="selectable-text">{{ promptFor(shot) }}</pre>
                  </template>
                  <VideoRail v-if="desktop" :ref="el=>setGenerator(shot.id,el)" :key="'rail:'+activeShotVersion(shot).id"
                    :id="activeShotVersion(shot).id" :shot="shot" />
                  <VideoSwitch v-if="desktop" :id="activeShotVersion(shot).id" />
                </ShotCell>
              </div>
              <GenerateShot v-if="desktop && isShotMounted(shot.id) && !isShotCollapsed(shot)" :key="activeShotVersion(shot).id"
                :shot="shot" :id="activeShotVersion(shot).id">
                <el-button class="shot-completion-button" circle v-bind="completionButton(shot, false)" />
              </GenerateShot>
            </ShotRow>
            <div ref="neighborScrollSpacerRef" class="neighbor-scroll-spacer" style="flex: 0 0 0px" aria-hidden="true"></div>
          </section>
          <nav class="shot-navigation-bar" aria-label="分镜导航">
            <div class="shot-view-controls" ref="shotViewControls">
              <el-button text circle :icon="PreviousEpisodeUnit" :bg="activeEpisode.showPreviousEpisodeUnit" :disabled="Boolean(previousEpisodeUnit.reason)" :title="previousEpisodeUnit.reason || '衔接上集单元'" aria-label="衔接上集单元" :aria-pressed="activeEpisode.showPreviousEpisodeUnit" @click="toggleNeighborUnit(-1)" />
              <ShotViewSelector
                :state="state"
                :options="shotViewModeOptions"
                @change="handleShotViewModeChange"
                @complete="completeShotViewBadge"
              />
              <el-button text circle :icon="NextEpisodeUnit" :bg="activeEpisode.showNextEpisodeUnit" :disabled="Boolean(nextEpisodeUnit.reason)" :title="nextEpisodeUnit.reason || '衔接下集单元'" aria-label="衔接下集单元" :aria-pressed="activeEpisode.showNextEpisodeUnit" @click="toggleNeighborUnit(1)" />
            </div>
            <VideoManager v-if="desktop && activeEpisode && canvas.config.value" :key="activeGroupId ?? undefined"
              :episode="activeEpisode" :episodes="activeGroupEpisodes" @locate="locateVideo" />
          </nav>
        </main>
        </div>
      </div>
    </div>

      <el-dialog v-model="importVisible" title="选择导入方式" width="480px" align-center class="app-modal" @close="finishImport(null)">
        <p>合并导入会去除重复项目，遇到冲突时可选择保留哪一份。</p>
        <p>全部替换会覆盖本机所有项目、全局设置和积分记录。</p>
        <template #footer>
          <el-button round type="primary" @click="finishImport('merge')">合并导入</el-button>
          <el-button round plain type="danger" @click="finishImport('replace')">全部替换</el-button>
        </template>
      </el-dialog>
      <GlobalConfigDialog v-model="globalDialogVisible" :config="state.globalConfig" @save="saveGlobalConfig" />
      <CanvasPicker v-if="desktop" />
      <el-dialog v-model="projectSettingsVisible" :before-close="closeProjectSettings" title="项目设置" width="620px" align-center class="app-modal">
        <template v-if="desktop" #header="{ titleId, titleClass }">
          <span :id="titleId" :class="titleClass">项目设置</span>
          <nav class="app-modal-sections">
            <el-link v-for="tab in ['基础设置','即梦画布']" :key="tab" :type="projectTab===tab?'primary':'default'" underline="never" @click="projectTab=tab">{{ tab }}</el-link>
          </nav>
        </template>
        <el-form v-if="projectDraft" label-position="top" @submit.prevent>
          <div v-show="projectTab==='基础设置'">
          <el-row :gutter="16">
            <el-col :xs="24" :span="8">
              <el-form-item label="剧名简称"><el-input v-model="projectDraft.title" aria-label="剧名简称" /></el-form-item>
            </el-col>
            <el-col :xs="24" :span="16">
              <el-form-item label="剧名全称"><el-input v-model="projectDraft.fullName" aria-label="剧名全称" /></el-form-item>
            </el-col>
            <el-col :xs="24" :span="8">
              <el-form-item label="引用模式">
                <el-segmented v-model="projectDraft.referenceMode" :options="referenceModeOptions" block style="width: 100%" aria-label="引用模式" />
              </el-form-item>
            </el-col>
            <el-col :xs="24" :span="8">
              <el-form-item label="台词语言">
                <el-segmented v-model="projectDraft.dialogueLanguage" :options="languageOptions" block style="width: 100%" aria-label="台词语言" />
              </el-form-item>
            </el-col>
            <el-col :xs="24" :span="8">
              <el-form-item label="方案">
                <el-select v-model="projectDraft.promptProfileId" aria-label="方案">
                  <el-option v-for="profile in state.globalConfig.prompt.profiles" :key="profile.id" :label="profile.name" :value="profile.id" />
                </el-select>
              </el-form-item>
            </el-col>
          </el-row>
          <ReplacementRules v-model="projectDraft.outputReplacementRules" title="输出替换规则" />
          </div>
          <div v-show="projectTab==='即梦画布'">
            <CanvasSettings v-if="desktop && projectSettingsVisible && canvasTabOpened" ref="canvasSettings" :project="projectDraft" />
          </div>
        </el-form>
        <template #footer>
          <el-button type="primary" @click="saveProjectSettings">保存</el-button>
        </template>
      </el-dialog>
      <WebDavSettingsDialog
        v-model="webDavDialogVisible"
        :settings="webDavSettings"
        :action="webDavAction"
        @save="saveWebDavConnection"
        @test="testWebDav"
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
          <el-alert v-if="webDavAuthError" class="selectable-text" :title="webDavAuthError" type="error" :closable="false" show-icon />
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
            <span>{{ detectionChoices?.replace ? '识别结果（替换本分镜全部角色）' : '识别结果' }}</span>
            <div>
              <el-tag v-for="name in detectionConflict.replaceNames" :key="`replace-${name}`" :type="detectionConflict.voiceSuggestions.includes(name) ? 'warning' : 'primary'" effect="light">
                {{ name }}{{ detectionConflict.voiceSuggestions.includes(name) ? ' · 音色' : '' }}
              </el-tag>
            </div>
          </div>
          <div v-if="detectionChoices?.merge" class="detection-compare-row">
            <span>合并后</span>
            <div>
              <el-tag v-for="name in detectionConflict.mergeNames" :key="`merge-${name}`" :type="detectionConflict.voiceSuggestions.includes(name) ? 'warning' : detectionConflict.currentNames.includes(name) ? 'info' : 'success'" effect="light">
                {{ name }}{{ detectionConflict.voiceSuggestions.includes(name) ? ' · 音色' : '' }}
              </el-tag>
            </div>
          </div>
        </div>
        <template #footer>
          <el-button :disabled="!detectionChoices?.merge" @click="applyDetection('merge')">合并角色</el-button>
          <el-button type="primary" :disabled="!detectionChoices?.replace" @click="applyDetection('replace')">替换角色</el-button>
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
            <div class="segmented-number review-choice-field">
              <el-segmented :model-value="reviewDrawCountMode" :options="reviewDrawCountOptions"
                aria-label="抽卡次数" @change="selectReviewDrawCountMode" />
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
            </div>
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
          <div v-if="activeGroupSummary" class="group-summary-reward">
            <el-select :model-value="groupResultTier?.playCount" :placeholder="groupResultPlaceholder" size="default" clearable aria-label="播放与提成档位" @change="updateGroupResultTier">
              <template #prefix><span class="group-summary-select-prefix">绩效</span></template>
              <el-option v-for="tier in groupResultTiers" :key="tier.playCount" :label="tier.label" :value="tier.playCount" />
            </el-select>
            <el-button :type="activeGroupSummary.results.received ? 'primary' : 'default'" :plain="activeGroupSummary.results.received" :icon="Coin" aria-label="到账" :title="activeGroupSummary.results.received ? '取消到账' : '到账'" :aria-pressed="activeGroupSummary.results.received" @click="activeGroupSummary.results.received = !activeGroupSummary.results.received" />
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
            <el-statistic :title="reviewSummaryEpisode ? '本集成本' : '整剧成本'" :value="Number((reviewSummaryEpisode ? episodeTotalCost : groupProductionSummary.totalCostValue).toFixed(2))" :precision="2" suffix="元" />
            <div class="episode-statistic-detail">
              <span v-if="reviewSummaryEpisode">平均分镜成本 {{ (reviewSummary.total ? episodeTotalCost / reviewSummary.total : 0).toFixed(2) }} 元</span>
              <template v-else>
                <span>平均单集 {{ groupProductionSummary.averageEpisodeCost }}</span>
                <span>总集数 {{ groupProductionSummary.episodeCount }} 集</span>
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
              <span>总抽卡数 {{ displayedSummaryStats.drawTotal }} 次</span>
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
                <el-table-column prop="noteText" label="备注" min-width="160" show-overflow-tooltip>
                  <template #default="{ row }"><span class="selectable-text">{{ row.noteText }}</span></template>
                </el-table-column>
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
                    <el-dropdown-item v-if="isHistoricalContactPerson(row.episode)" disabled>{{ row.episode.contactPerson }}</el-dropdown-item>
                    <el-dropdown-item v-for="option in state.globalConfig.dataCollection.contactPersonOptions" :key="option.id" :aria-current="option.label === row.episode.contactPerson" :command="option.label">{{ option.label }}</el-dropdown-item>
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
            <template #default="{ row }">{{ row.total }} 条 / {{ row.drawTotal }} 次</template>
          </el-table-column>
          <el-table-column prop="averageDrawRate" label="抽卡成功率" :min-width="1" />
        </el-table>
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
              placeholder="本集暂无剧本正文，请先在剧本处理中导入"
              readonly
            />
          </div>
          <div class="dialogue-result-panel">
            <div class="episode-script-panel-title has-inline-action">
              <span>{{ episodeEnglish ? '译文' : '提取结果' }}</span>
              <el-link type="primary" underline="never" :disabled="dialogueSaving" @click="resetDialogueExtraction">{{ episodeEnglish ? '还原译文' : '重新提取' }}</el-link>
            </div>
            <DialogueResultEditor v-if="dialogueEpisode" :key="dialogueView" v-model="dialogueOutputDraft"
              :translated="!!episodeEnglish" :readonly="dialogueView === 'replaced'" :saving="dialogueSaving"
              :replacement-pattern="dialogueReplacementPattern" />
          </div>
        </div>
        <template #footer>
          <el-button
            :disabled="dialogueSaving || (dialogueView === 'original' && !episodeEnglish && !state.globalConfig.dialogueExtraction.replacementRules.length)"
            @click="toggleDialogueReplacement"
          >
            {{ dialogueView === 'replaced' ? '替换前' : '替换后' }}
          </el-button>
          <el-button type="primary" :disabled="!dialogueOutputDraft.trim()" :loading="dialogueSaving" @click="copyExtractedDialogue">保存并复制</el-button>
        </template>
      </el-dialog>
      <el-dialog v-model="materialDialogVisible" :width="shouldShowMaterialScenes ? '480px' : '840px'" :title="materialDialogTitle"
        align-center append-to-body :before-close="closeMaterialDraft" class="app-modal" :class="{ 'material-dialog': shouldShowMaterialCharacters }" @closed="handleMaterialDialogClosed">
        <el-form class="material-form" label-position="top" @submit.prevent>
          <CharacterOutfitEditor v-if="shouldShowMaterialCharacters && materialDialogVisible" ref="materialOutfitEditorRef" :initial-outfit-id="initialOutfitId" v-model:outfits="materialCharacterOutfitsDraft" v-model:description="materialCharacterAppearanceDraft" v-model:note="materialCharacterNoteDraft" :units="materialCharacterUnits" :assigned-units="materialCharacterAssignedUnitsDraft" :ensemble="materialCharacterIsEnsembleDraft">
            <template #details>
              <div class="material-character-details">
                <h3 class="character-editor-section-title">角色信息</h3>
                <el-form-item label="角色">
                  <el-input
                    v-model="materialCharacterDraft"
                    class="material-character-input"
                    clearable
                    placeholder="请输入角色名称"
                    @input="materialDialogMode === 'add' && !materialCharacterTypeManuallySelected && (materialCharacterTypeDraft = /(?:们|群像|若干)$/.test($event.trim()) ? 'ensemble' : 'ordinary')"
                    @keyup.enter="confirmMaterialDialog"
                  >
                    <template #append>
                      <el-segmented v-model="materialCharacterTypeDraft" :options="materialCharacterTypeOptions"
                        aria-label="角色类型" @change="materialCharacterTypeManuallySelected = true">
                        <template #default="{ item }">
                          <el-icon class="material-segment-icon" :title="segmentedOptionLabel(item)" :aria-label="segmentedOptionLabel(item)">
                            <component :is="segmentedOptionIcon(item)" />
                          </el-icon>
                        </template>
                      </el-segmented>
                    </template>
                  </el-input>
                </el-form-item>
                <el-form-item label="可选范围">
                  <el-cascader v-model="materialCharacterScopeSelection" class="material-scope" :options="materialScopeOptions" :props="{ multiple: true, emitPath: true }" :show-all-levels="false" collapse-tags collapse-tags-tooltip clearable :disabled="materialCharacterTypeDraft === 'main'" :placeholder="materialCharacterTypeDraft === 'main' ? '全剧所有单元' : '选择单元'" aria-label="角色可选范围">
                <template #default="{data}"><span v-episode-cell="data.episodeCell" :class="{'episode-cell':data.episodeCell}">{{data.label}}</span></template>
              </el-cascader>
                </el-form-item>
                <section v-if="!materialCharacterIsEnsembleDraft">
                  <header class="character-editor-section-heading">
                    <h3 class="character-editor-section-title">音色</h3>
                    <el-checkbox v-if="materialCharacterTypeDraft === 'main'" v-model="materialCharacterNarratorDraft">设为旁白</el-checkbox>
                  </header>
                  <CanvasFile v-if="desktop" v-model="fileDrafts.voice" label="音频文件" :item="canvasAudio(materialCharacterDraft.trim())" />
                  <InlineDescription v-model="materialCharacterVoiceDraft" label="音色描述" />
                </section>
              </div>
            </template>
            <template #outfit-image="{ outfit }">
              <CanvasFile v-if="desktop" v-model="fileDrafts[outfit.id]" label="服装图片" :item="canvasImage(canvasOutfit(materialCharacterDraft.trim(), outfit.note))" />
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
            <CanvasFile v-if="desktop" v-model="fileDrafts.scene" label="场景图片" :item="canvasImage(sceneImageName)" />
            <el-form-item label="场景">
              <div class="material-scene-row scene-dialog-row">
                <el-input
                  v-model="materialSceneDraft.name"
                  clearable
                  placeholder="请输入场景名称"
                  @keyup.enter="confirmMaterialDialog"
                />
                <el-segmented
                  v-model="materialSceneDraft.time"
                  :options="materialSceneTimeOptions"
                  block
                  size="small"
                  aria-label="场景时间"
                  class="segmented-circle material-scene-segmented"
                  :class="{ 'is-transition-ready': materialSceneTransitionsReady }"
                >
                  <template #default="{ item }">
                    <el-icon class="material-segment-icon" :aria-label="segmentedOptionLabel(item)">
                      <component :is="segmentedOptionIcon(item)" />
                    </el-icon>
                  </template>
                </el-segmented>
                <el-segmented
                  v-model="materialSceneDraft.space"
                  :options="materialSceneSpaceOptions"
                  block
                  size="small"
                  aria-label="场景空间"
                  class="segmented-circle material-scene-segmented"
                  :class="{ 'is-transition-ready': materialSceneTransitionsReady }"
                >
                  <template #default="{ item }">
                    <el-icon class="material-segment-icon" :aria-label="segmentedOptionLabel(item)">
                      <component :is="segmentedOptionIcon(item)" />
                    </el-icon>
                  </template>
                </el-segmented>
              </div>
            </el-form-item>
            <el-form-item label="可选范围">
              <el-cascader v-model="materialSceneScopeSelection" class="material-scope" :options="materialScopeOptions" :props="{ multiple: true, emitPath: true }"
                :show-all-levels="false" collapse-tags collapse-tags-tooltip clearable placeholder="选择单元" aria-label="场景可选范围">
                <template #default="{data}"><span v-episode-cell="data.episodeCell" :class="{'episode-cell':data.episodeCell}">{{data.label}}</span></template>
              </el-cascader>
            </el-form-item>
          </template>
        </el-form>
        <template #footer>
          <el-popconfirm v-if="editingMaterial?.kind === 'characters'" :title="characterRemovalTitle" :width="300"
            confirm-button-text="删除" confirm-button-type="danger" @confirm="deleteEditedCharacter">
            <template #reference>
              <el-button class="delete-edited-character" :icon="Delete" text type="danger">删除角色</el-button>
            </template>
          </el-popconfirm>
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
import { escapeRegExp } from './escapeRegExp'
import { computed, h, nextTick, onMounted, onUnmounted, ref, shallowReactive, shallowRef, useTemplateRef, watch, type Component, type ComputedRef } from 'vue'
import { VueDraggable } from 'vue-draggable-plus'
import { ClickOutside as vClickOutside, type InputInstance } from 'element-plus'
import brandIconUrl from './assets/brand.png'
import ProjectNavigation from './components/ProjectNavigation.vue'
import WorkspaceBrand from './components/WorkspaceBrand.vue'
import DialogueResultEditor from './components/DialogueResultEditor.vue'
import WebDavSettingsDialog from './components/WebDavSettingsDialog.vue'
import GlobalConfigDialog from './components/GlobalConfigDialog.vue'
import ReplacementRules from './components/ReplacementRules.vue'
import PointLedgerDialog from './components/PointLedgerDialog.vue'
import ShotViewSelector from './components/ShotViewSelector.vue'
import GroupPlayMedal from './components/GroupPlayMedal.vue'
import { isEpisodeFullyLinked, neighboringBoundaryUnits, neighboringEpisode, visibleShotCards } from './neighborUnits'
import EpisodeSplitNumberCell from './components/EpisodeSplitNumberCell.vue'
import { activePromptProfile, cloneGlobalConfig, mergeGlobalConfigs, normalizeGlobalConfigSnapshot } from './config'
import { resolveShotColors, shotKeywordPattern } from './shotAppearance'
import { closeDraft } from './closeDraft'
import { ElMessageBox, ElRadioGroup, ElRadioButton, type CascaderValue, type DropdownInstance } from 'element-plus'
import { AddIcon, ArrowDown, Check, SquareIcon, CheckCorrectIcon, CircleCheckFilled, CloseBold, Coin, DataAnalysis, SettingComputerIcon, DataLine, Delete, DialogueTabIcon, CreationTabIcon, Download, Grape, Location, MainCharacter, ScriptAnalysisIcon, Microphone, Moon, MoreFilled, Mute, NextEpisodeUnit, OverwriteIcon, Position, PositionReference, PreviousEpisodeUnit, Search, Setting, Sort, Sunny, Upload, User, WarningFilled, WriteIcon } from './icons'
import { englishLines } from './englishTiming'
import { initializeEnglish, languageOptions, spokenLines } from './translations'
import { expandDialogueRules, applyDialogueReplacementRules, createOutputReplacer, extractDialogueText, replaceDialogueText, replacementRuleError } from './dialogue'
import { shortEpisodeTitle, episodeNumber as parseEpisodeNumber, clearInteriorEpisodeContacts, contactEditableEpisodeIds, renameEpisodeContacts } from './episodeContacts'
import { clearInteriorSplitEpisodeNumbers, consecutiveEpisodeGroups, episodeMenuOptions, vEpisodeCell, episodePreviewRanges } from './episodeSplits'
import { effectiveProductionData, formatPoints, invoiceUsedPoints, mergePointInvoices, remapPointInvoices } from './pointLedger'
import { pendingGroupResults } from './groupResults'
import { isHistoricalEpisodeGroup, latestGroupProductionDate as groupProductionDate } from './groupHistory'
import type { PointInvoice } from './types'
import {
  createCharacterConfig,
  createCharacterAsset,
  createEpisodeGroup,
  formatEpisodeTitle,
  createId,
  createPromptReview,
  createSceneAsset,
  DEFAULT_OUTFIT_NAME,
  sceneAssetKey,
  SHOT_DOCUMENT_VERSION,
} from './defaults'
import {
  buildDetectedCharacters,
  composeCharacterSettings,
  composePrompt,
  detectCharacters,
  firstFrameSceneReference,
  formatPromptReferenceName,
  mergeDetectedCharacters,
  prepareManualReferenceName,
  sceneReferenceName,
} from './prompt'
import { compactShotUnitNumbers, continuousEpisodes, formatShotNumber, formatShotReference, reconcileShotReferences, normalizeShotUnitNumber } from './shotNumber'
import type { AppState, CharacterConfig, CharacterUnit, Episode, EpisodeGroup, ExportPayload, GlobalConfig, PromptReview, SceneAsset, SceneConfig, SceneSpace, SceneTime, Shot, ShotDetailVersion, ShotMaterials } from './types'
import { protectLiteralShotReferences, shotReferenceRanges } from './shotBlocks'
import { outputShotTiming, type ShotTiming } from './precisionTiming'
import { activeShotVersion, selectShotVersion, shotDetailFields, shotDetails, shotVersionLetter } from './shotVersions'
import { preparedSceneAssets, remapSceneUnitNumbers, renameSceneSelection, saveSceneAsset } from './sceneAssets'
import { characterAssetsFor as assetsFor, initializeSharedCharacters, characterAppearance, characterTypeEmoji, characterUnits, missingEnsembleAppearance, shotOutfitSelection, validateCharacterOutfits, outfitNameError } from './sharedCharacters'
import { compareCharacterAssets, episodeCharacterUnits, extendCharacterScopes, mapCharacterUnitReferences, pruneCharacterScopes, referencedCharacterNames } from './characterScopes'
import { formatPromptReferences } from './prompt'
import { firstFrameBodyStart, hasFirstFrame, parseShotComments } from './firstFrame'
import { DeleteCharacterIcon, GoStart, GoEnd, OutfitDescriptionIcon, PointBalanceIcon, ProjectCardSettingIcon, DialogueIcon } from './icons'
import { ProjectFolder, ProjectFolderFilled, ArchiveFolder, HistoryFolder, HistoryFolderFilled, MoreOneIcon } from './icons'
import { normalizeAppState, normalizePromptReview } from './stateNormalization'
import { reconcileProjects, type ProjectChoice, type ProjectCopy } from './projectMerge'
import ShotRow from './components/ShotRow.vue'
import ShotCell from './components/ShotCell.vue'
import MaterialCard from './components/MaterialCard.vue'
import ShotStatusInput from './components/ShotStatusInput.vue'
import ShotOverwriteMenu from './components/ShotOverwriteMenu.vue'
import ShotDurationBadge from './components/ShotDurationBadge.vue'
import ShotDurationLimitMenu from './components/ShotDurationLimitMenu.vue'
import ShotTextEditor from './components/ShotTextEditor.vue'
import ShotCompletionPrism from './components/ShotCompletionPrism.vue'
import ShotPropList from './components/ShotPropList.vue'
import { MaterialListIcon, MaterialGridIcon, RefreshOneIcon } from './icons'
import { provideCanvas, desktop, image as canvasImage, audio as canvasAudio, key as mediaKey, basename, outfit as canvasOutfit, report as canvasError, type Material as CanvasMaterial } from './canvas'
import ImageWorkspace from './components/ImageWorkspace.vue'
import {useImageTasks} from './imageGeneration'
import CanvasAccount from './components/CanvasAccount.vue'
import CanvasSettings from './components/CanvasSettings.vue'
import GenerateShot from './components/GenerateShot.vue'
import VideoRail from './components/VideoRail.vue'
import VideoHistory from './components/VideoHistory.vue'
import VideoSwitch from './components/VideoSwitch.vue'
import VideoManager from './components/VideoManager.vue'
import ShotAdjustments from './components/ShotAdjustments.vue'
import { provideGeneration } from './videoGeneration'
import CanvasPicker from './components/CanvasPicker.vue'
import CanvasFile from './components/CanvasFile.vue'
import type { FileChoice } from './canvas'
import SidebarEpisodeFilter from './components/SidebarEpisodeFilter.vue'
import CanvasOptionImage from './components/CanvasOptionImage.vue'
import CanvasHover from './components/CanvasHover.vue'
import CanvasThumb from './components/CanvasThumb.vue'
import UiEmoji from './components/UiEmoji.vue'
import CharacterAddMenu from './components/CharacterAddMenu.vue'
import InlineDescription from './components/InlineDescription.vue'
import CharacterOutfitEditor from './components/CharacterOutfitEditor.vue'
import ScriptPreparationWorkspace from './components/ScriptPreparationWorkspace.vue'
import { createPreparation, preparationState, outfitOptions, stripScriptMetadata } from './scriptPreparation'
import type { ScriptPreparation } from './types'
import type { CharacterOutfit, CharacterAsset } from './types'
import { useAppState } from './useAppState'
import { LocalRepository, readSyncTarget } from './storage'
import { dialogueNodes, documentSegments, projectDocument, shotText, type ShotDocument } from './shotDocument'
import { resolveDialogueVoice } from './timing'
import { buildDataFiles, canonicalJson, groupFilePath, mergeDownloadedFiles } from './dataFiles'
import { acceptDownloadedFiles, downloadDataFiles, uploadDataFiles, type TransferItem, type TransferResult } from './webdavSync'
import { notify, notifyUndo } from './notification'
import { useActionFeedback } from './useActionFeedback'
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
  groups: EpisodeGroup[]
  episodes: Episode[]
  globalConfig: GlobalConfig | null
  pointInvoices: PointInvoice[]
  rebuildShots: boolean
}
const reviewDrawCountOptions = [1, 1.5, 2, 2.5, 3, 3.5, 4]
type ReviewDrawCountMode = '' | typeof reviewDrawCountOptions[number]

const props = defineProps<{
  initialGlobalConfig: GlobalConfig
  initialState: AppState
  repository: LocalRepository
}>()

const { state, activeEpisode, saveError, saveNow, deferInputSave, replaceState, isReplacing } = useAppState(props.initialState, props.repository)
const workspaceSidebarTab = ref<'materials' | 'original-script'>('materials')
const materialLibraryTypes = [
  { id: 'scenes', title: '场景', emoji: '🧭' },
  { id: 'characters', title: '角色', emoji: '👥' },
  { id: 'props', title: '道具', emoji: '📌' },
] as const
const materialLibraryEpisodeId = ref('')
const materialLibraryType = ref<'all' | typeof materialLibraryTypes[number]['id']>('all')
const materialLibraryTypeOptions = [
  { value: 'all', label: '全部' },
  ...materialLibraryTypes.map(({ id, title }) => ({ value: id, label: title })),
]
const materialLibrarySearch = ref('')
const expandedReferenceShotIds = ref(new Set<string>())
const referencedShots = computed(() => {
  const keys = new Set<string>()
  for (const episode of state.episodes) episode.shots.forEach((shot, index) => {
    for (const detail of shotDetails(shot)) {
      if (detail.usePositionReference) keys.add(`${detail.referenceEpisodeId ?? episode.id}:${detail.referenceShotNumber ?? index + 1}`)
    }
  })
  return keys
})
const shotLocations = computed(() => {
  const locations = new Map<string, { episode: Episode; index: number }>()
  for (const episode of state.episodes) episode.shots.forEach((shot, index) => locations.set(shot.id, { episode, index }))
  return locations
})
function episodeForShot(shot: Shot) { return shotLocations.value.get(shot.id)!.episode }
function shotIndex(shot: Shot) { return shotLocations.value.get(shot.id)!.index }
const displayedShotCards = computed(() => activeEpisode.value ? visibleShotCards(state, activeEpisode.value) : [])
const episodeReferences = new WeakMap<Episode, ComputedRef<Set<string>>>()
function referencedNames(episode: Episode) {
  let names = episodeReferences.get(episode)
  if (!names) {
    names = computed<Set<string>>(previous => {
      const next = referencedCharacterNames(episode)
      return previous?.size === next.size && [...next].every(name => previous.has(name)) ? previous : next
    })
    episodeReferences.set(episode, names)
  }
  return names.value
}
const linkedCurrentShotIds = computed(() => new Set(displayedShotCards.value
  .filter(card => card.region === 'current' && linkedShotIds.value.has(card.shot.id)).map(card => card.shot.id)))
const selectableShotCards = computed(() => displayedShotCards.value.filter(card => !linkedCurrentShotIds.value.has(card.shot.id)))
const neighborScrollSpacerRef = ref<HTMLElement | null>(null)
let neighborScrollPadding = 0
let shotScrollAnimation = 0
const previousEpisodeUnit = computed(() => activeEpisode.value ? neighboringEpisode(state, activeEpisode.value, -1) : { episode: null, reason: '' })
const nextEpisodeUnit = computed(() => activeEpisode.value ? neighboringEpisode(state, activeEpisode.value, 1) : { episode: null, reason: '' })
const fileDrafts = ref<Record<string, FileChoice>>({})
const initialOutfitId = ref<string>()
const scenePosition = ref<string>()
const sceneImageName = computed(() => scenePosition.value || sceneReferenceName(materialSceneDraft.value))
const materialDialogVisible = ref(false)
const outfitAssignmentVisible = ref(false)
const assignmentOutfitEditorRefs = ref<InstanceType<typeof CharacterOutfitEditor>[]>([])
const outfitAssignmentDrafts = ref<{ asset: CharacterAsset; units: ReturnType<typeof characterUnits> }[]>([])
let finishOutfitAssignment: ((accepted: boolean) => void) | null = null

async function approveEpisodeCharacters(candidate: Episode, candidateAssets?: CharacterAsset[]): Promise<boolean> {
  const assets = candidateAssets ?? assetsFor(state, candidate)
  for (const shot of candidate.shots) for (const detail of shotDetails(shot)) for (const character of detail.characters) {
    character.characterId = assets.find(asset => asset.name === character.name)?.id ?? null
  }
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
      notify.warning(`请为「${asset.name}」的每套服装填写形象描述`); return
    }
    if (asset.outfits.length < 2) continue
    const error = outfitNameError(asset)
    if (error) return notify.warning(error)
    if (units.some(unit => asset.outfits.filter(outfit => outfit.units.some(item => item.episodeId === unit.episodeId && item.unitNumber === unit.unitNumber)).length !== 1)) {
      notify.warning('请为所有单元分配服装'); return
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
const webDavDialogVisible = ref(false)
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
const preparationWorkspace = useTemplateRef<InstanceType<typeof ScriptPreparationWorkspace>>('preparationWorkspace')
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
const episodeGroupLanguageDraft = ref<EpisodeGroup['dialogueLanguage']>('zh')
const episodeGroupNameInput = useTemplateRef<InputInstance>('episodeGroupNameInput')
const createEpisodeGroupButton = useTemplateRef<HTMLButtonElement>('createEpisodeGroupButton')
const projectScrollPositions: Record<ProjectSection, number> = { projects: 0, history: 0 }
const lastGroupEpisodes = new Map<string, string>()
const episodeSwitchDropdownRef = ref<DropdownInstance | null>(null)
const episodeSwitchVisible = ref(false)
const shotAppearanceVariables = computed(() => Object.fromEntries(
  Object.entries(resolveShotColors(state.globalConfig.appearance.shotColors)).map(([key, color]) => [`--shot-color-${key}`, color]),
))
const materialDialogMode = ref<MaterialDialogMode>('add')
const preparationMaterialTargetIds = ref<string[] | null>(null)
const materialDialogKind = ref<MaterialKind>('characters')
const editingMaterial = ref<EditingMaterial | null>(null)
const materialCharacterDraft = ref('')
const materialCharacterNoteDraft = ref('')
const materialCharacterAppearanceDraft = ref('')
const materialCharacterVoiceDraft = ref('')
const materialCharacterNarratorDraft = ref(false)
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
const scopeEpisodes = computed(() => {
  if (preparationMaterialTargetIds.value) return preparationBatch.value.episodes.filter(episode => materialDialogKind.value === 'characters' || (episode.action !== 'skip' && episode.units.length > 0)).map(episode => ({
    value: episode.episodeId, label: formatEpisodeTitle(episode.number),
    children: episode.units.map(unit => ({ value: unit.unitNumber, label: `${episode.number}-${unit.unitNumber}` })),
  }))
  return [...materialScopeEpisodes.value]
    .sort((a, b) => parseEpisodeNumber(a.title) - parseEpisodeNumber(b.title))
    .map(episode => ({ value: episode.id, label: episode.title, children: episodeCharacterUnits(episode).map(unit => ({ value: unit.unitNumber, label: `${parseEpisodeNumber(episode.title)}-${unit.unitNumber}` })) }))
})
const materialScopeOptions = computed(() => episodeMenuOptions(scopeEpisodes.value))
const materialOutfitEditorRef = ref<InstanceType<typeof CharacterOutfitEditor> | null>(null)
const materialCharacterUnits = computed(() => {
  if (preparationMaterialTargetIds.value) return preparationBatch.value.episodes.flatMap(episode => episode.units
    .filter(unit => preparationMaterialTargetIds.value!.includes(unit.id))
    .map(unit => ({ episodeId: episode.episodeId, unitNumber: unit.unitNumber, label: `${episode.number}-${unit.unitNumber}`,
      voiceOnly: !materialCharacterIsEnsembleDraft.value && materialDialogMode.value === 'edit' && unit.characters.find(usage => usage.characterId === editedDraftCharacter.value?.id)?.voiceOnly,
    })))
  const episode = materialEditingEpisode.value
  const asset = (episode ? assetsFor(state, episode) : []).find(item => item.name === editingMaterial.value?.value)
  return episode && asset ? characterUnits(state, episode, asset) : []
})
const materialSceneDraft = ref<MaterialSceneDraft>(createMaterialSceneDraft())
const materialSceneTransitionsReady = ref(false)
const dialogueView = ref<DialogueView>('original')
const dialogueOriginalDraft = ref('')
const dialogueReplacedDraft = ref('')
const editingEpisodeId = ref<string | null>(null)
const editingEpisodeOriginalTitle = ref('')
const editingEpisodeNumber = ref('')
const materialCharacterTypeOptions: MaterialSegmentedOption<typeof materialCharacterTypeDraft.value>[] = [
  { label: '主角', value: 'main', icon: MainCharacter },
  { label: '配角', value: 'ordinary', icon: User },
  { label: '群像', value: 'ensemble', icon: Grape },
]
const materialViewOptions = [
  { label: '文字', value: false, icon: MaterialListIcon },
  { label: '图片', value: true, icon: MaterialGridIcon },
]
const materialSceneTimeOptions: MaterialSegmentedOption<SceneTime>[] = [
  { label: '白天', value: '白天', icon: Sunny },
  { label: '深夜', value: '深夜', icon: Moon },
]
const materialSceneSpaceOptions: MaterialSegmentedOption<SceneSpace>[] = [
  { label: '室内', value: '室内', icon: Location },
  { label: '室外', value: '室外', icon: Position },
  { label: '无', value: '无', icon: CloseBold },
]
const shotViewModeOptions = computed(() => displayedShotCards.value.map(({ shot, episode, index, order }) => ({
  label: `${formatShotNumber(episode, index)}${shotDetailSuffix(shot)}${linkedCurrentShotIds.value.has(shot.id) ? '（衔接中）' : ''}`,
  value: shot.id,
  number: order,
  disabled: linkedCurrentShotIds.value.has(shot.id),
  incomplete: shot.status !== 'complete',
})))
let materialSceneTransitionFrame: number | null = null
const fileInputRef = ref<HTMLInputElement | null>(null)
const shotListRef = ref<HTMLElement | null>(null)
const visibleShotIds = shallowRef(new Set<string>())
const focusedShotId = ref('')
const shotDisplays = new WeakMap<Shot, ReturnType<typeof createShotDisplay>>()
const pendingShotDeletion = shallowRef<{ shotId: string; anchor: HTMLElement } | null>(null)
const dataDialogVisible = ref(false)
const reviewDialogVisible = ref(false)
const dialogueDialogVisible = ref(false)
const dialogueEpisodeId = ref<string | null>(null)
const dialogueEpisode = computed(() => state.episodes.find(episode => episode.id === dialogueEpisodeId.value))
const dialogueSourceText = computed(() => stripScriptMetadata(dialogueEpisode.value?.scriptText ?? ''))
const activeReviewShot = ref<Shot | null>(null)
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
const historyToday = ref(new Date())
let historyDateTimer: number | undefined
const reviewRateTexts = ['拉完了', 'NPC', '人上人', '顶级', '夯']
const reviewNoteCascaderProps = { expandTrigger: 'hover' as const }
const { feedback, flash, copyWithFeedback, copyIcon } = useActionFeedback()

type MaterialReferences = { names: string[]; voiceIds: string[] }
const shotMaterialReferences = new WeakMap<Shot, ComputedRef<MaterialReferences>>()

function bracketMaterialReferences(text: string) {
  return Array.from(text.matchAll(/\[([^\[\]\r\n]+)\]/g), match =>
    prepareManualReferenceName(match[1].trim(), text.slice(0, match.index)))
}

function materialReferencesForShot(shot: Shot, episode: Episode) {
  let references = shotMaterialReferences.get(shot)
  if (!references) {
    references = computed<MaterialReferences>(previous => {
      const voiceIds = new Set<string>()
      const names = new Set<string>()
      const assets = assetsFor(state, episode)
      for (const detail of shotDetails(shot)) {
        const view = projectDocument(detail.content)
        for (const { config, voiceCue } of documentSegments(view)) {
          if (config.kind !== 'dialogue') continue
          const voice = resolveDialogueVoice(assets, voiceCue, config.voiceCharacterId)
          if (voice) voiceIds.add(voice.id)
        }
        const { detailText, timingText } = parseShotComments(protectLiteralShotReferences(view.text, view.inlineBlocks))
        if (!detail.usePositionReference && hasFirstFrame(view.precisionTiming) && !timingText.slice(0, firstFrameBodyStart(timingText, view.precisionTiming)).trim()) {
          const scene = firstFrameSceneReference(detail)
          if (scene) names.add(scene)
        }
        for (const name of bracketMaterialReferences(detailText)) names.add(name)
      }
      const next = { names: [...names], voiceIds: [...voiceIds] }
      const unchanged = (key: keyof MaterialReferences) => previous?.[key].length === next[key].length && next[key].every((value, index) => value === previous[key][index])
      return previous && unchanged('names') && unchanged('voiceIds') ? previous : next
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
  const byName = new Map(assets.map(asset => [asset.name, asset]))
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
    const unitCharacters = unitCharactersFor(episode, shot)
    for (const detail of shotDetails(shot)) {
      for (const scene of detail.scenes) {
        const usage = scenes.get(sceneAssetKey(scene))
        if (!usage) continue
        const reference = detail.usePositionReference
          ? mode === 'basic' ? '@' : formatPromptReferenceName(formatShotReference(episode, index, state.episodes, detail))
          : mode === 'basic' ? `${sceneReferenceName(scene)}@` : formatPromptReferenceName(sceneReferenceName(scene))
        addReference(usage, occurrence, reference)
      }
      for (const character of detail.characters) {
        const name = character.name.trim()
        const usage = characters.get(name)
        if (!usage) continue
        const asset = byName.get(name)
        const appearance = asset ? characterAppearance(asset, episode.id, { unitNumber: shot.unitNumber, characters: detail.characters }, unitCharacters) : null
        if (appearance?.description) collectBracketReferences(bracketMaterialReferences(appearance.description), occurrence)
        if (asset?.isEnsemble) {
          addReference(usage, occurrence)
          continue
        }
        if (!character.voiceOnly) addReference(usage, occurrence, mode === 'basic' ? `${name}@` : formatPromptReferenceName(appearance?.referenceName ?? name))
        if (character.includeVoice) {
          voicedCharacters.add(name)
          addReference(usage, occurrence, mode === 'basic' ? `${name}@` : formatPromptReferenceName(`${name}.`))
        }
      }
    }
    const references = materialReferencesForShot(shot, episode)
    for (const voiceId of references.voiceIds) {
      const asset = assets.find(({ id, isEnsemble }) => id === voiceId && !isEnsemble)
      if (asset) addReference(characters.get(asset.name.trim())!, occurrence, `${asset.name.trim()}.mp3`)
    }
    collectBracketReferences(references.names, occurrence)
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
  const referenced = referencedNames(episode)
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
const activeProject = computed(() => state.episodeGroups.find(group => group.id === activeGroupId.value))
const translations = computed(() => activeProject.value?.dialogueLanguage === 'en' ? activeProject.value.translations : undefined)
watch(translations, table => {
  if (table) initializeEnglish(state.episodes.filter(ep => ep.groupId === activeGroupId.value))
}, { immediate: true })
const outputReplacer = computed(() => createOutputReplacer(activeProject.value?.outputReplacementRules ?? []))
const keywordPattern = computed(() => shotKeywordPattern(state.globalConfig.appearance.shotKeywords))
const projectSettingsVisible = ref(false)
const projectTab = ref('基础设置')
const canvasTabOpened = ref(false)
watch(projectTab, tab => { if (tab === '即梦画布') canvasTabOpened.value = true })
const canvasSettings = ref<InstanceType<typeof CanvasSettings>>()
const canvas = provideCanvas(activeProject, (shot, seconds) => {
  const timing = shotDisplay(shot).timing.value
  return {
    title: formatShotNumber(episodeForShot(shot), shotIndex(shot)) + shotDetailSuffix(shot),
    prompt: buildShotPrompt(shot, seconds ? {...timing,outputSeconds:seconds} : timing, true),
    duration: seconds ?? Math.ceil(timing.totalTenths / 10),
    missing: missingEnglish(shot),
  }
}, () => {
  openProjectSettings(activeProject.value!)
  projectTab.value = '即梦画布'
  canvasTabOpened.value = true
}, saveNow)
const waitImage=useImageTasks(canvas,()=>state.episodeGroups,saveNow)
const studioKey=ref(0)
watch(canvas.config,()=>studioKey.value++)
const studio=ref<InstanceType<typeof ImageWorkspace>>()
const imagesOpen=ref(false)
watch([workspaceView,activeGroupId,()=>canvas.config.value?.projectId],()=>imagesOpen.value=false)
function toggleImages(){
  if(!imagesOpen.value && !canvas.connected.value){
    notify.warning('请先登录即梦并关联当前空间的画布')
    return canvas.configure()
  }
  if(!imagesOpen.value)shotListRef.value?.querySelectorAll('video').forEach(v=>v.pause())
  imagesOpen.value=!imagesOpen.value
}
let imageCreated:((name:string)=>void)|undefined
function newImageMaterial(kind:MaterialKind,done:(name:string)=>void){
  imageCreated=done
  openMaterialAddDialog(kind)
}
const generation = provideGeneration(canvas, () => state.episodeGroups, saveNow)
function videoVisible(shot:Shot) {
  const id = activeShotVersion(shot).id
  return generation.playing[id] !== false && !!canvas.config.value?.videos?.[id]?.history?.length
}
const { grid: canvasGrid, busy: canvasBusy, operation: canvasOperation } = canvas
const projectDraft = ref<Pick<EpisodeGroup, 'id' | 'title' | 'fullName' | 'promptProfileId' | 'referenceMode' | 'dialogueLanguage' | 'outputReplacementRules' | 'dreamina'>>()

function openProjectSettings(project: EpisodeGroup) {
  const { id, title, fullName, promptProfileId, referenceMode, dialogueLanguage, outputReplacementRules } = project
  projectTab.value = '基础设置'
  canvasTabOpened.value = false
  projectDraft.value = { dreamina: project.dreamina, id, title, fullName, promptProfileId, referenceMode, dialogueLanguage, outputReplacementRules: outputReplacementRules.map(rule => ({ ...rule })) }
  projectInitial = projectSignature()
  projectSettingsVisible.value = true
}

let projectInitial = ''
function projectSignature() {
  const { dreamina, ...fields } = projectDraft.value!
  return JSON.stringify(fields)
}
function closeProjectSettings(done: () => void) {
  closeDraft(projectSignature() !== projectInitial || !!canvasSettings.value?.dirty, done)
}

function saveProjectSettings() {
  const { id, outputReplacementRules, ...fields } = projectDraft.value!
  const error = replacementRuleError(outputReplacementRules)
  if (error) return notify.warning(error)
  const project = state.episodeGroups.find(group => group.id === id)!
  if (canvasSettings.value) fields.dreamina = canvasSettings.value.save()
  Object.assign(project, fields, {
    outputReplacementRules: outputReplacementRules.map(rule => ({ ...rule, forbidden: rule.forbidden.trim() })),
  })
  projectSettingsVisible.value = false
}

const activeGroupEpisodes = computed(() => activeGroupId.value !== undefined
  ? sortEpisodesForDisplay(state.episodes.filter((episode) => episode.groupId === activeGroupId.value))
  : [])
const dialogueEpisodeGroups = computed(() => consecutiveEpisodeGroups(activeGroupEpisodes.value).reverse())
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
const scriptScope = ref('邻集')
const scriptSearch = ref('')
const completionHint = computed(() => {
  const shots = episodeShotCounts.value.get(activeEpisode.value?.id ?? '')?.shots ?? []
  return `将此处统计的 ${currentEpisodeUnfinishedCount.value} 条未完成分镜标记为已完成${shots.some(s => linkedShotIds.value.has(s.id)) ? '（含衔接分镜）' : ''}`
})
const scriptPanel = ref<{ wrapRef: HTMLElement }>()
const nearbyEpisodes = computed(() => activeEpisode.value ? continuousEpisodes(activeGroupEpisodes.value, activeEpisode.value) : [])
function sidebarEpisodes(scope: string) {
  if (scope === '本集') return activeEpisode.value ? [activeEpisode.value] : []
  if (scope === '邻集') return nearbyEpisodes.value
  const selected = activeGroupEpisodes.value.find(ep => ep.id === scope)
  return selected ? [selected] : activeGroupEpisodes.value
}
const scriptEntries = computed(() => {
  const query = scriptSearch.value.trim()
  const pattern = query && new RegExp(`(${escapeRegExp(query)})`, 'gi')
  return sidebarEpisodes(scriptScope.value).map(({ id, title, scriptText }) => {
    const heading = scriptText.match(/^第\s*[\d０-９一二三四五六七八九十百零〇两]+\s*集[^\n]*/)?.[0]
    const body = heading ? scriptText.slice(heading.length).replace(/^\r?\n/, '') : scriptText
    const lines = [heading || title, body].map(text => pattern ? text.split(pattern) : [text])
    return { id, lines, empty: !body }
  })
})
watch([scriptSearch, scriptScope, activeEpisode], () => {
  const panel = scriptPanel.value?.wrapRef
  if (!panel) return
  const match = panel.querySelector('mark')
  panel.scrollTop = match ? panel.scrollTop + match.getBoundingClientRect().top - panel.getBoundingClientRect().top - 32 : 0
}, { flush: 'post' })
const materialEpisodes = computed(() => sidebarEpisodes(materialLibraryEpisodeId.value))
const materialLibraryEpisode = computed(() => materialLibraryEpisodeId.value === '本集' ? activeEpisode.value : materialEpisodes.value.find(ep => ep.id === materialLibraryEpisodeId.value))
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
  const showUnused = !materialLibraryEpisodeId.value
  const episodeCards = materialEpisodes.value.map(episode => {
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
          .map(reference => ({ ...reference, kind: 'image' as const })),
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
  (materialLibraryType.value === 'all' || type.id === materialLibraryType.value) &&
  (materialLibraryCards.value[type.id].length || (type.id !== 'props' && !materialLibrarySearch.value.trim()))))
function sceneThumb(name:string, key:string, episode:Episode, position?:string):CanvasMaterial {
  return {...canvasImage(name), edit:()=>openMaterialEditDialog('scenes',key,episode,undefined,position)}
}
function outfitThumb(name:string, character:string, episode:Episode, outfitId?:string, voice?:string):CanvasMaterial {
  return {...canvasImage(name), edit:()=>openMaterialEditDialog('characters',character,episode,outfitId),voice}
}
const canvasCards = computed<Record<'characters'|'scenes'|'props',CanvasMaterial[]>>(() => {
  const cards = materialLibraryCards.value
  const positions = new Map<string, Map<string, CanvasMaterial>>()
  for (const ep of materialEpisodes.value) {
    ep.shots.forEach((shot, index) => {
      for (const detail of shotDetails(shot)) {
        if (!detail.usePositionReference) continue
        const name = formatShotReference(ep,index,state.episodes,detail)
        for (const scene of detail.scenes) {
          const k = sceneAssetKey(scene)
          if (!positions.has(k)) positions.set(k,new Map())
          const group = positions.get(k)!
          group.set(name,sceneThumb(name,k,ep,name))
        }
      }
    })
  }
  return {
    scenes: [...new Map(cards.scenes.flatMap(scene => [
      sceneThumb(sceneReferenceName(scene),sceneAssetKey(scene),scene.episode), ...Array.from(positions.get(sceneAssetKey(scene))?.values() ?? []),
    ]).map(item => [mediaKey(item),item])).values()],
    characters: cards.characters.flatMap(asset => outfitOptions(asset).map(o =>
      outfitThumb(canvasOutfit(asset.name,o.note),asset.name,asset.episode,o.id,asset.isEnsemble ? undefined : asset.name))),
    props: cards.props.map(item => {
      const ref = item.referenceBlocks[0]
      return {name:basename(ref.name.replace(/@$/, '')),type:ref.kind}
    }),
  }
})
const imageTargets=computed(()=>{
  const episodes=activeGroupEpisodes.value
  const scenes=new Set<string>(),positions=new Set<string>(),props=new Set<string>()
  for(const ep of episodes){
    for(const scene of ep.scenes)scenes.add(sceneReferenceName(scene))
    ep.shots.forEach((_,i)=>positions.add(formatShotNumber(ep,i)))
    for(const asset of collectEpisodeMaterials(ep,true).custom)
      for(const ref of asset.references)if(!/\.mp3$/i.test(ref.name))props.add(basename(ref.name.replace(/@$/,'')))
  }
  return [
    {label:'角色服装',names:(activeProject.value?.characters??episodes.flatMap(ep=>ep.characters)).flatMap(a=>outfitOptions(a).map(o=>canvasOutfit(a.name,o.note)))},
    {label:'场景',names:[...scenes]},{label:'场景号',names:[...positions]},{label:'道具',names:[...props]},
  ]
})
function imageIndex(item:CanvasMaterial){
  if(!imagesOpen.value)return 0
  const link=canvas.link(item),file=canvas.file(item)
  return (canvas.config.value?.imageDraft?.refs.findIndex(r=>(!!file && r.fileId===file.id) || (!!link && r.resourceId===link.resourceId))??-1)+1
}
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
      originalNumbers: episodes.map(episode => shortEpisodeTitle(episode.title)).join(', '),
      contacts: episodes.filter(episode => episode.contactPerson).map(episode => `${shortEpisodeTitle(episode.title)} · ${episode.contactPerson}`),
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
const detectionConflictShot = computed(() => {
  const location = detectionConflictShotId.value && shotLocations.value.get(detectionConflictShotId.value)
  return location ? location.episode.shots[location.index] : null
})
const dialogueOutputDraft = computed({
  get: () => dialogueView.value === 'replaced' ? dialogueReplacedDraft.value : dialogueOriginalDraft.value,
  set: (value: string) => {
    if (dialogueView.value === 'original') {
      dialogueOriginalDraft.value = value
    }
  },
})
const dialogueReplacementPattern = computed(() => {
  const replacementTerms = dialogueView.value === 'original'
    ? Array.from(new Set(expandDialogueRules(state.globalConfig.dialogueExtraction.replacementRules)
      .map((rule) => rule.forbidden)
      .filter(Boolean)))
      .sort((a, b) => b.length - a.length)
    : []

  return replacementTerms.length ? new RegExp(replacementTerms.map(escapeRegExp).join('|'), 'g') : null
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
const reviewLocation = computed(() => activeReviewShot.value && shotLocations.value.get(activeReviewShot.value.id))
const activeReviewEpisode = computed(() => reviewLocation.value?.episode)
const dataDialogGroupTitle = computed(() => activeGroupSummary.value?.title ?? '')
const activeGroupSummary = computed(() => state.episodeGroups.find((group) => group.id === activeGroupSummaryId.value) ?? null)
const referenceModeOptions = [
  { label: '简洁', value: 'basic' },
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
const reviewShotNumber = computed(() => {
  const location = reviewLocation.value
  return location ? formatShotNumber(location.episode, location.index) : ''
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
  if (scenePosition.value) return '修改场景 · ' + scenePosition.value
  const action = materialDialogMode.value === 'add' ? '添加' : '修改'
  return `${action}${materialDialogKind.value === 'characters' ? '角色' : '场景素材'}`
})
const materialDialogConfirmText = computed(() => materialDialogMode.value === 'add' ? '添加' : '保存')
const shouldShowMaterialCharacters = computed(() => materialDialogKind.value === 'characters')
const shouldShowMaterialScenes = computed(() => materialDialogKind.value === 'scenes')
const groupSummarySubtitle = computed(() => {
  const episodeNumbers = groupSummaryEpisodes.value.map(episode => shortEpisodeTitle(episode.title)).join('/')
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
    episodeNumber: episode.title,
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
  return Math.max(0, value).toFixed(2) + ' 元'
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
    notify.success('已保存 WebDAV 设置')
    webDavDialogVisible.value = false
  } catch (error) { notifyWebDavError(error) }
}

function requestWebDavTransfer(action: 'upload' | 'download') {
  if (webDavAction.value || webDavAuthVisible.value || webDavAuthSubmitting.value) return
  const settings = webDavSettings.value
  if (!settings.baseUrl.trim() || !settings.username.trim()) {
    webDavDialogVisible.value = true
    notify.info('请先填写 WebDAV 地址和用户名')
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
    notifyWebDavTransferResults(result.results, result.complete)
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
    const sources = new Map<string, string>()
    for (const file of downloaded.files.values()) if (file.kind === 'group' && file.group) sources.set(file.group.id, '云端')
    if (!await reconcileProjects(next, sources, resolveProject)) return
    if (before !== canonicalJson({ groups: state.episodeGroups, episodes: state.episodes, config: state.globalConfig, pointInvoices: state.pointInvoices })) {
      throw new Error('下载期间本地数据已变化，请重新下载后确认')
    }
    await replaceState(next, {
      identity: webDavTargetIdentity(normalized),
      update: target => {
        acceptDownloadedFiles(target, downloaded.files, downloaded.remote)
        const retained = new Set(next.episodeGroups.map(group => group.id))
        for (const id of sources.keys()) if (!retained.has(id)) target.pendingDeletes.push(groupFilePath(id))
      },
    })
    await persistWebDavSettings(normalized)
    notify.success('WebDAV 下载完成')
  } catch (error) { notifyWebDavError(error) }
  finally { webDavAction.value = null }
}

function notifyWebDavError(error: unknown) {
  const message = error instanceof Error ? error.message : 'WebDAV 操作失败'
  notify.error(message)
}

function notifyWebDavTransferResults(results: TransferResult[], complete: boolean) {
  const count = (status: TransferResult['status']) => results.filter(item => item.status === status).length
  const stats = [`已上传 ${count('uploaded')} 项`]
  const deleted = count('deleted')
  const unchanged = count('unchanged')
  const failed = count('failed')
  const skipped = count('skipped')
  if (deleted) stats.push(`已删除 ${deleted} 项`)
  if (unchanged) stats.push(`${unchanged} 项无变化`)
  if (failed) stats.push(`${failed} 项失败`)
  if (skipped) stats.push(`已跳过 ${skipped} 项`)
  const summary = `WebDAV 上传${complete ? '完成' : '未完成'}\n${stats.join('，')}`
  if (complete) return notify.success(summary)
  const details = results.filter(item => item.status === 'failed' || item.status === 'skipped')
    .map(item => `「${item.title}」${item.message}`)
  notify.warning([summary, ...details].join('\n'))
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

async function applyPreparation(documents?: ReadonlyMap<string, ShotDocument>) {
  preparationSaving.value = true
  try {
    const names = preparationBatch.value.characters.map(asset => asset.name.trim())
    if (new Set(names).size !== names.length) throw new Error('本次导入已有同名角色')
    for (const asset of preparationBatch.value.characters) {
      if (!asset.name.trim()) throw new Error('请填写角色名称')
      const error = outfitNameError(asset)
      if (error) throw new Error(error)
    }
    const next = preparationState(state, preparationBatch.value, preparationGroup.value!.id, undefined, documents)
    await replaceState(next)
    workspaceView.value = 'editor'
    notify.success('已应用剧本、素材及分镜')
  } catch (error) {
    notify.warning(error instanceof Error ? error.message : '剧本应用失败，请重试')
  } finally {
    preparationSaving.value = false
  }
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
  if (groupId === activeGroupId.value) return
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
    notify.warning('集号必须为正整数')
    return
  }

  if (isEpisodeNumberUsed(episode.groupId, episodeNumber, episode.id)) {
    notify.warning(`${formatEpisodeTitle(episodeNumber)}已存在`)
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
  episodeGroupLanguageDraft.value = 'zh'
  if (restoreFocus) void nextTick(() => createEpisodeGroupButton.value?.focus())
}

function addEpisodeGroup() {
  const title = episodeGroupNameDraft.value.trim()
  if (!title) return
  const group = createEpisodeGroup(state.globalConfig.prompt.activeProfileId)
  group.title = title
  group.dialogueLanguage = episodeGroupLanguageDraft.value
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
      scriptSearch.value = ''
      scriptScope.value = '邻集'
      materialLibraryEpisodeId.value = ''
    } else if (previousEpisode && episode.id !== previousEpisode.id) {
      for (const scope of [materialLibraryEpisodeId, scriptScope]) {
        if (scope.value && scope.value !== '邻集' && scope.value !== '本集') scope.value = episode.id
      }
    }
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

watch(
  materialDialogVisible,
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
    await ElMessageBox.confirm(`确认删除项目「${group.title}」${detail}？`, '删除项目', {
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
      notify.warning('请为群像的每套服装填写形象描述')
      return
    }
    materialCharacterOutfitsDraft.value.forEach(outfit => { outfit.appearanceDescriptionEnabled = true })
  }
  if (!preparationMaterialTargetIds.value && materialDialogKind.value === 'characters' && materialOutfitEditorRef.value?.hasIncompleteSingle) {
    materialDialogVisible.value = false
    return
  }
  if (commitMaterialDialog()) {
    if (desktop && materialDialogKind.value === 'scenes') {
      canvas.applyFile(canvasImage(sceneImageName.value), fileDrafts.value.scene)?.catch(canvasError)
      imageCreated?.(sceneImageName.value)
    } else if (desktop) {
      const name = materialCharacterDraft.value.trim()
      if (!materialCharacterIsEnsembleDraft.value) canvas.applyFile(canvasAudio(name), fileDrafts.value.voice)?.catch(canvasError)
      const outfits = materialCharacterOutfitsDraft.value.length > 1 ? materialCharacterOutfitsDraft.value
        : [{ id: materialOutfitEditorRef.value!.singleOutfitId, note: materialCharacterNoteDraft.value }]
      if(outfits.length)imageCreated?.(canvasOutfit(name,outfits[0].note))
      for (const outfit of outfits) canvas.applyFile(canvasImage(canvasOutfit(name, outfit.note)), fileDrafts.value[outfit.id])?.catch(canvasError)
    }
    materialDialogVisible.value = false
  }
}

let materialInitial = ''
function materialSignature() {
  return JSON.stringify([materialSceneDraft.value, materialSceneScopeSelection.value, materialCharacterDraft.value, materialCharacterNoteDraft.value,
    materialCharacterAppearanceDraft.value, materialCharacterVoiceDraft.value, materialCharacterNarratorDraft.value,
    materialCharacterTypeDraft.value, materialCharacterAvailableUnitsDraft.value, materialCharacterOutfitsDraft.value,
    materialOutfitEditorRef.value?.assignedUnits, fileDrafts.value])
}
watch(materialDialogVisible, visible => {
  if (visible) materialInitial = materialSignature()
}, { flush: 'post' })
function closeMaterialDraft(done: () => void) {
  closeDraft(materialSignature() !== materialInitial || !!materialOutfitEditorRef.value?.renameDirty, done)
}

function handleMaterialDialogClosed() {
  if (materialDialogVisible.value) return
  imageCreated=undefined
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

function resetMaterialDrafts() {
  scenePosition.value = undefined
  initialOutfitId.value = undefined
  fileDrafts.value = {}
  materialCharacterDraft.value = ''
  materialCharacterNoteDraft.value = ''
  materialCharacterAppearanceDraft.value = ''
  materialCharacterVoiceDraft.value = ''
  materialCharacterNarratorDraft.value = false
  materialCharacterAssignedUnitsDraft.value = undefined
  materialCharacterTypeDraft.value = 'ordinary'
  materialCharacterTypeManuallySelected.value = false
  materialCharacterAvailableUnitsDraft.value = materialEditingEpisode.value ? episodeCharacterUnits(materialEditingEpisode.value) : []
  materialCharacterOutfitsDraft.value = []
  materialSceneDraft.value = createMaterialSceneDraft()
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
  materialCharacterNarratorDraft.value = !!character.isNarrator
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
  materialSceneDraft.value = { name: scene.name, time: scene.time, space: scene.space }
  materialSceneScopeSelection.value = preparationBatch.value.episodes.filter(episode => episode.action !== 'skip').flatMap(episode => {
    const asset = preparedSceneAssets(episode).find(item => sceneAssetKey(item) === key)
    return (asset?.availableUnits ?? (asset ? episode.units.map(unit => unit.unitNumber) : [])).map<[string, number]>(unitNumber => [episode.episodeId, unitNumber])
  })
  materialDialogVisible.value = true
}

function saveNarrator(assets: CharacterAsset[], name: string, counterpart?: CharacterAsset[] | null) {
  const character = assets.find(asset => asset.name === name)!
  const enabled = character.isMain && materialCharacterNarratorDraft.value
  for (const list of [assets, counterpart ?? []]) {
    const target = list.find(asset => asset.id === character.id)
    if (!target) continue
    if (enabled && target.isMain) {
      const previous = list.find(asset => asset.isNarrator)
      if (previous && previous !== target) delete previous.isNarrator
      target.isNarrator = true
    } else delete target.isNarrator
  }
}

function commitPreparationMaterial() {
  const batch = preparationBatch.value
  const targets = batch.episodes.flatMap(episode => episode.units.filter(unit => preparationMaterialTargetIds.value!.includes(unit.id))
    .map(unit => ({ episode, unit })))
  const name = materialCharacterDraft.value.trim()
  const adding = materialDialogMode.value === 'add'
  const existing = adding ? undefined : batch.characters.find(asset => asset.name === editingMaterial.value!.value)!
  if (!name) { notify.warning('请填写角色名称'); return false }
  if (batch.characters.some(asset => asset.id !== existing?.id && asset.name === name)) { notify.warning('本次导入已有同名角色'); return false }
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
  const error = outfitNameError(asset)
  if (error) { notify.warning(error); return false }
  if (adding) {
    batch.characters.push(asset)
    batch.selectedCharacterId = asset.id
  } else Object.assign(existing!, asset)
  saveNarrator(batch.characters, name, preparationGroup.value!.characters)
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
  notify.success(adding ? '已添加角色' : '已保存角色')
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

function openMaterialEditDialog(kind: MaterialKind, value: string, owner = activeEpisode.value, outfitId?: string, position?: string) {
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
    initialOutfitId.value = outfitId
    loadCharacterDraft(character)
  } else {
    const scene = episode.scenes.find((item) => sceneAssetKey(item) === value)

    if (!scene) {
      return
    }

    materialDialogMode.value = 'edit'
    editingMaterial.value = { kind, value }
    resetMaterialDrafts()
    scenePosition.value = position
    materialSceneDraft.value = { name: scene.name, time: scene.time, space: scene.space }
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
    notify.warning('请填写角色名称')
    return false
  }

  if ((adding || nextName !== editing?.value) && assetsFor(state, episode).some((character) => character.name === nextName)) {
    notify.warning('本项目已有同名角色')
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
  const group = state.episodeGroups.find(item => item.id === episode.groupId)
  saveNarrator(assetsFor(state, episode), nextName, group?.preparation?.characters)
  return true
}

function commitSceneMaterial() {
  const draft = materialSceneDraft.value
  const name = draft.name.trim()
  if (!name) { notify.warning('请填写场景名称'); return false }
  const scene = createSceneAsset(name, draft.time, draft.space)
  const key = sceneAssetKey(scene)
  const previousKey = editingMaterial.value?.value
  const unitIds = preparationMaterialTargetIds.value
  const prepared = unitIds ? preparationBatch.value.episodes.filter(episode => episode.action !== 'skip') : null
  const catalog = prepared ? prepared.flatMap(preparedSceneAssets) : materialScopeEpisodes.value.flatMap(episode => episode.scenes)
  if (previousKey !== key && catalog.some(item => sceneAssetKey(item) === key)) {
    notify.warning('本项目已有同时段的同名场景')
    return false
  }
  const previous = catalog.find(item => sceneAssetKey(item) === previousKey)
  const previousName = previous && sceneReferenceName(previous)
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
  if (desktop && previousName) canvas.rename(canvasImage(previousName),canvasImage(sceneReferenceName(scene)))
  notify.success(previousKey ? '已保存场景' : '已添加场景')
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

  if (desktop) {
    canvas.rename(canvasAudio(oldName),canvasAudio(nextName))
    for (const previous of outfitOptions(characterAsset)) {
      if (materialCharacterOutfitsDraft.value.length < 2 && characterAsset.outfits.length > 1 && previous !== characterAsset.outfits[0]) continue
      const next = materialCharacterOutfitsDraft.value.length < 2
        ? { note: materialCharacterNoteDraft.value }
        : materialCharacterOutfitsDraft.value.find(o=>o.id===previous.id) ?? (previous.id === 'original' ? materialCharacterOutfitsDraft.value[0] : undefined)
      if (next) canvas.rename(canvasImage(canvasOutfit(oldName,previous.note)),canvasImage(canvasOutfit(nextName,next.note)))
    }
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
  scope.flatMap(item => item.shots).flatMap(shotDetails).forEach((detail) => {
    detail.characters.forEach((character) => {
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
  notify.success(`已将角色状态复用到 ${targets.length} 条分镜`)
}

function sceneStatusTargets(shot: Shot, expanded: boolean) {
  const targets = materialMenuShots(shot, expanded).map(({ episode, shot: target, index }) => {
    const preview = Array.from((target.scenes[0]?.statusText ?? '').trim()).slice(0, 10).join('').replace(/\s+/g, ' ')
    return { value: target.id, shot: target, label: `${formatShotNumber(episode, index)}${preview ? ` · ${preview}` : ''}`, current: target.id === shot.id, episodeId: episode.id }
  })
  return targets.map((target, index) => ({ ...target, divided: index > 0 && target.episodeId !== targets[index - 1].episodeId }))
}

function overwriteSceneStatus(shot: Shot, scene: SceneConfig, selectedIds: string[]) {
  const targets = sceneStatusTargets(shot, true).filter(option => selectedIds.includes(option.value))
  targets.forEach(option => option.shot.scenes.forEach(item => { item.statusText = scene.statusText ?? '' }))
  notify.success(`已将场景状态复用到 ${targets.length} 条分镜`)
}

async function deleteEpisodeById(id: string) {
  const episode = state.episodes.find((item) => item.id === id)

  if (!episode) {
    return
  }

  try {
    await ElMessageBox.confirm(`确认删除「${episode.title}」？`, '删除单集', {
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
const shotViewControls = ref<HTMLElement>()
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
  const selector = shotViewControls.value!.querySelector<HTMLElement>('.shot-view-segmented')
  const oldWidth = selector?.offsetWidth
  selector?.getAnimations().forEach(animation => animation.cancel())
  if (direction < 0) episode.showPreviousEpisodeUnit = !episode.showPreviousEpisodeUnit
  else episode.showNextEpisodeUnit = !episode.showNextEpisodeUnit
  await nextTick()
  const width = selector?.offsetWidth
  if (selector && width && oldWidth && width !== oldWidth && !matchMedia('(prefers-reduced-motion: reduce)').matches) {
    const timing = { duration: 300, easing: 'ease' }
    selector.animate([{ width: `${oldWidth}px` }, { width: `${width}px` }], timing)
    if (direction < 0) {
      // 从左侧展开时，抵消整组位移，保留选中圆点自身的滑动。
      const offset = oldWidth - width
      selector.querySelector('.el-segmented__group')!.animate({ translate: [`${offset}px`, '0px'] }, timing)
      selector.querySelector('.el-segmented__item-selected')!.animate({ translate: [`${-offset}px`, '0px'] }, timing)
    }
  }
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

function completionButton(shot: Shot, standalone: boolean) {
  const done = shot.status === 'complete'
  const title = done ? '标记为未完成' : '标记为完成'
  return {
    title, 'aria-label': title, 'aria-pressed': done,
    icon: standalone || done ? CheckCorrectIcon : SquareIcon,
    type: standalone && done ? 'success' as const : 'default' as const,
    onClick: () => { shot.status = done ? 'incomplete' : 'complete' },
  }
}
function completeShotViewBadge(shotId: string) {
  displayedShotCards.value.find(card => card.shot.id === shotId)!.shot.status = 'complete'
}

function isShotMounted(id: string) {
  return visibleShotIds.value.has(id) || focusedShotId.value === id
}

function rememberFocusedShot(event: FocusEvent) {
  const row = (event.target as HTMLElement).closest<HTMLElement>('[data-shot-id]')
  if (row) focusedShotId.value = row.dataset.shotId!
}

function deleteShot(id: string) {
  const episode = shotLocations.value.get(id)?.episode
  if (!episode) {
    return
  }

  if (episode.shots.length === 1) {
    notify.warning('请至少保留 1 条分镜')
    return
  }

  episode.shots = episode.shots.filter((shot) => shot.id !== id)
  const unitMap = episode.units.length ? new Map(episode.units.map(unit => [unit.unitNumber, unit.unitNumber])) : compactShotUnitNumbers(episode.shots)
  remapSceneUnitNumbers(episode.scenes, unitMap)
  for (const asset of assetsFor(state, episode)) mapCharacterUnitReferences(asset, units => units.filter(unit => unit.episodeId !== episode.id || unitMap.has(unit.unitNumber))
    .map(unit => unit.episodeId === episode.id ? { ...unit, unitNumber: unitMap.get(unit.unitNumber)! } : unit))
}

const editedDraftCharacter = computed(() => preparationBatch.value.characters.find(asset => asset.name === editingMaterial.value!.value)!)
const characterRemovalTitle = computed(() => {
  const name = editingMaterial.value!.value
  const preparing = preparationMaterialTargetIds.value !== null
  const count = preparing
    ? preparationBatch.value.episodes.flatMap(episode => episode.units).flatMap(unit => unit.shots)
      .filter(shot => shot.characters.some(character => character.characterId === editedDraftCharacter.value.id)).length
    : materialScopeEpisodes.value.flatMap(episode => episode.shots)
      .filter(shot => shotDetails(shot).some(detail => detail.characters.some(character => character.name === name))).length
  return '确认从' + (preparing ? '本次导入' : '本项目') + '删除角色「' + name + '」？将移除 ' + count + ' 条分镜中的角色配置，保留正文和素材文件。'
})

function deleteEditedCharacter() {
  const name = editingMaterial.value!.value
  if (preparationMaterialTargetIds.value) {
    preparationWorkspace.value!.deleteCharacter(editedDraftCharacter.value)
  } else {
    removeMaterial('characters', name, materialEditingEpisode.value)
  }
  materialDialogVisible.value = false
}

function removeMaterial(kind: MaterialKind, value: string, episode = activeEpisode.value) {
  if (!episode) {
    return
  }

  if (kind === 'characters') {
    const assets = assetsFor(state, episode)
    const index = assets.findIndex(asset => asset.name === value)
    if (index < 0) return
    const [removed] = assets.splice(index, 1)
    const scope = state.episodes.filter(item => episode.groupId ? item.groupId === episode.groupId : item.id === episode.id)
    for (const item of scope) {
      for (const unit of item.units) unit.characters = unit.characters.filter(usage => usage.characterId !== removed.id)
      for (const shot of item.shots) for (const detail of shotDetails(shot)) {
        detail.characters = detail.characters.filter(character => character.name !== value)
      }
    }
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
  const name = selected.name.trim()
  if (name && !episode.scenes.some(item => sceneAssetKey(item) === sceneAssetKey(selected))) {
    episode.scenes.push(createSceneAsset(name, selected.time, selected.space))
  }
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
  const referenced = referencedNames(episode)
  const selected = new Set(shot.characters.map(character => character.name))
  return assetsFor(state, episode).filter(asset => !selected.has(asset.name))
    .sort((a, b) => compareCharacterAssets(a, b, referenced))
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
  const sources = materialMenuShots(source, expanded)
  return sources.map((item, index) => ({ ...item, divided: index > 0 && item.episode.id !== sources[index - 1].episode.id }))
}

function shotReferenceOptions(shot: Shot) {
  const episode = episodeForShot(shot)
  const referenceIndex = shot.referenceShotNumber ? shot.referenceShotNumber - 1 : shotIndex(shot)
  const referenceEpisodeId = shot.referenceEpisodeId ?? episode.id
  const expanded = expandedReferenceShotIds.value.has(shot.id)
  const boundaryUnits = expanded ? [] : neighboringBoundaryUnits(state, episode, shot.unitNumber)
  const sources = continuousEpisodes(state.episodes, episode)
  const episodeIndex = sources.findIndex(source => source.id === episode.id)
  let canToggle = expanded
  let previousSourceIndex = -1
  const options = sources.flatMap((source, sourceIndex) => source.shots.flatMap((item, index) => {
    const uses = referencedShots.value.has(`${source.id}:${index + 1}`)
    if (!expanded && sourceIndex !== episodeIndex && !(uses && Math.abs(sourceIndex - episodeIndex) === 1)
      && !boundaryUnits.some(unit => unit.episode.id === source.id && unit.unitNumber === item.unitNumber)) {
      canToggle = true
      return []
    }
    const divided = previousSourceIndex !== -1 && previousSourceIndex !== sourceIndex
    previousSourceIndex = sourceIndex
    return [{ id: item.id, name: formatShotNumber(source, index), divided, selected: shot.usePositionReference && source.id === referenceEpisodeId && index === referenceIndex }]
  }))
  return { options, canToggle }
}

function selectShotReference(shot: Shot, sourceShotId: string) {
  const episode = episodeForShot(shot)
  const { episode: source, index } = shotLocations.value.get(sourceShotId)!
  shot.referenceEpisodeId = source.id === episode.id ? null : source.id
  shot.referenceShotNumber = index + 1
  shot.usePositionReference = true
}

async function overwriteShotMaterials(source: Shot, selectedIds: string[], includeScenes: boolean) {
  const sourceEpisode = episodeForShot(source)
  const sourceAssets = assetsFor(state, sourceEpisode)
  const selected = new Set(selectedIds)
  const targets = materialMenuShots(source, true).filter(item => selected.has(item.shot.id))
  const referenceEpisodeId = source.referenceEpisodeId ?? sourceEpisode.id
  const referenceShotNumber = source.referenceShotNumber ?? shotIndex(source) + 1
  const assetDrafts = new Map<string, { episode: Episode; assets: CharacterAsset[] }>()
  const episodeDrafts = new Map<string, Episode>()
  for (const { episode, shot: target, index } of targets) {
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
        if (!matched) { notify.warning(`请先在目标集为「${character.name}」添加服装「${outfit.note}」`); return }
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
    draft.shots[index] = nextShot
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
  for (const { episode, shot, index } of targets) {
    const draft = episodeDrafts.get(episode.id)!
    if (includeScenes) episode.scenes = draft.scenes
    Object.assign(shot, draft.shots[index])
  }
  notify.success(`已将${includeScenes ? '全部素材' : '角色配置'}复用到 ${targets.length} 条分镜`)
}

function characterAppearanceInfo(character: CharacterConfig, shot: Shot) {
  const episode = episodeForShot(shot)
  const asset = assetsFor(state, episode).find(asset => asset.name === character.name)
  const appearance = asset ? characterAppearance(asset, episode.id, shot, unitCharactersFor(episode, shot)) : null
  const ensemble = asset?.isEnsemble === true
  const outfitName = character.voiceOnly && !ensemble ? '' : appearance?.outfitName
  return { emoji: characterTypeEmoji(asset), ensemble, outfitId: appearance?.outfitId, outfitName, outfits: asset?.outfits ?? [], unitOutfitId: appearance?.unitOutfitId ?? null, appearanceEnabled: appearance?.appearanceEnabled ?? false, includeAppearance: appearance?.includeAppearance ?? false, description: appearance?.description ?? '', referenceName: appearance?.referenceName }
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

function hasConfiguredScenes(shot: Pick<ShotMaterials, 'scenes'>) {
  return shot.scenes.some((scene) => scene.name.trim() || scene.statusText?.trim())
}

function createShotDisplay(shot: Shot) {
  const timingNames = computed(() => {
    const episode = shotLocations.value.get(shot.id)?.episode
    const names = episode ? assetsFor(state, episode).map(character => character.name) : []
    return [...new Set([...names, ...shot.characters.map(character => character.name)].map(name => name.trim()).filter(Boolean))]
  })
  const view = computed(() => projectDocument(shot.content))
  const timing = computed(() => outputShotTiming(shot, view.value, translations.value))
  const sceneRows = computed(() => shot.scenes.map(scene => {
    const ep = episodeForShot(shot)
    const position = shot.usePositionReference ? formatShotReference(ep,shotIndex(shot),state.episodes) : undefined
    const name = position || sceneReferenceName(scene)
    return {scene, position, thumb:desktop && name ? sceneThumb(name,sceneAssetKey(scene),ep,position) : undefined}
  }))
  const characterRows = computed(() => shot.characters.map(character => {
    const appearance = characterAppearanceInfo(character, shot)
    const {name,includeVoice,voiceOnly} = character
    const voice = !appearance.ensemble && name ? canvasAudio(name) : undefined
    const voiceEnabled = !!voice && includeVoice
    const voiceType = !voiceEnabled ? undefined
      : desktop && canvas.unavailable(voice) ? 'danger' as const
      : shot.durationLimitSeconds === 15 && isVoiceOverflow(shot) ? 'warning' as const
      : 'primary' as const
    let thumb:CanvasMaterial | undefined
    if (desktop && name) {
      const ep = episodeForShot(shot)
      thumb = voiceOnly && !appearance.ensemble
        ? {...canvasAudio(name),edit:()=>openMaterialEditDialog('characters',name,ep)}
        : outfitThumb(appearance.referenceName || name,name,ep,appearance.outfitId ?? undefined)
    }
    return {character,appearance,thumb,voice,voiceEnabled,voiceType}
  }))
  const propReferences = computed(() => {
    const { text, inlineBlocks } = view.value
    const { ranges } = parseShotComments(text)
    const groups = new Map<string, ReturnType<typeof shotReferenceRanges>>()
    for (const ref of shotReferenceRanges(text, inlineBlocks)) {
      if (ranges.some(({ start, end }) => ref.from < end && ref.to > start)) continue
      const name = formatPromptReferenceName(prepareManualReferenceName(ref.label, text.slice(0, ref.from)))
      const group = groups.get(name)
      if (group) group.push(ref)
      else groups.set(name, [ref])
    }
    return Array.from(groups, ([name, tokens]) => ({
      name, tokens, label: tokens[0].label, thumb: desktop && /\.(png|jpe?g)$/i.test(name) ? canvasImage(basename(name)) : undefined,
    }))
  })
  return {
    timingNames,
    view,
    availableCharacters: computed(() => availableCharacterAssets(shot)),
    references: computed(() => shotReferenceOptions(shot)),
    sceneRows,
    characterRows,
    propReferences,
    characters: computed(() => shotTextCharacters(shot, episodeForShot(shot))),
    voices: computed(() => assetsFor(state, episodeForShot(shot)).filter(asset => !asset.isEnsemble).sort((a, b) => compareCharacterAssets(a, b))),
    timing,
    unmarkedDialogue: computed(() => translations.value ? timing.value.rows.filter(row => row.hidden)
      .flatMap(row => row.segments.flatMap(({ config }) => config.kind === 'dialogue' && config.translationId
        ? [{ id: config.translationId, text: config.sourceText }] : [])) : []),
    previewStatus: computed(() => buildShotPreviewStatus(shot)),
    full: computed(() => buildShotPrompt(shot, timing.value)),
    referenceChoices: () => {
      const choices = shotReferenceChoices(episodeForShot(shot))
      const current = new Set(propReferences.value.map(ref => ref.label))
      return choices.sort((a, b) => Number(current.has(b)) - Number(current.has(a)))
    },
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

function shotDetailSuffix(shot: Shot) {
  if (shot.detailVersions.length === 1) return ''
  return shotVersionLetter(shot.detailVersions.indexOf(activeShotVersion(shot)))
}

const generators=new Map<string,InstanceType<typeof VideoRail>>()
function setGenerator(id:string,el:unknown) {
  if(el) generators.set(id,el as InstanceType<typeof VideoRail>)
  else generators.delete(id)
}
async function locateVideo(episode:Episode,shot:Shot,version:ShotDetailVersion,retry:boolean){
  const host=activeGroupEpisodes.value.find(ep=>linkedShotsByEpisode.value.get(ep.id)?.includes(shot))
  selectEpisode(host??episode)
  switchShotVersion(shot,version)
  await nextTick()
  focusedShotId.value=shot.id
  state.singleExpandedShotId=shot.id
  await scrollShotListTo(shot.id,'instant')
  if(retry) generators.get(shot.id)?.prepare()
}

function switchShotVersion(shot: Shot, version: ShotDetailVersion) {
  if (version.detail === null) return
  selectShotVersion(shot, version)
  shot.pendingDetection = null
  shot.autoSyncNotice = null
  shot.undoCharacters = null
}

async function addShotVersion(shot: Shot, event: MouseEvent) {
  const row = (event.currentTarget as HTMLElement).closest('.shot-row')
  const version: ShotDetailVersion = {
    id: createId('shot-detail'),
    detail: JSON.parse(JSON.stringify(shotDetailFields(shot))),
  }
  shot.detailVersions.push(version)
  switchShotVersion(shot, shot.detailVersions.at(-1)!)
  await nextTick()
  const versions = row?.querySelector('.shot-version-switch')
  if (versions) versions.scrollLeft = versions.scrollWidth
  row?.querySelector<HTMLElement>('.script-cell .cm-content')?.focus({ preventScroll: true })
}

function requestShotDeletion(shot: Shot, versionId = '') {
  if (!versionId) {
    const anchor = document.getElementById(shotRowElementId(shot.id))!.querySelector<HTMLElement>('.shot-delete-trigger')!
    pendingShotDeletion.value = { shotId: shot.id, anchor }
    return
  }
  pendingShotDeletion.value = null
  const versions = shot.detailVersions
  const index = versions.findIndex(version => version.id === versionId)
  const active = versions[index].detail === null
  if (active) switchShotVersion(shot, versions[index + 1] ?? versions[index - 1])
  const [removed] = versions.splice(index, 1)
  notifyUndo('已删除分镜版本', () => {
    versions.splice(index, 0, removed)
    if (active) switchShotVersion(shot, removed)
  })
}

function updateShotContent(shot: Shot, document: ShotDocument) {
  deferInputSave()
  if (translations.value) {
    const used = new Set<string>()
    for (const node of dialogueNodes(document)) {
      if (!node.translationId || used.has(node.translationId)) node.translationId = createId('line')
      used.add(node.translationId)
    }
  }
  shot.content = document
}

function missingEnglish(shot: Shot) {
  return translations.value ? spokenLines(shot.content, translations.value).filter(line => !line.english).length : 0
}

function promptPreviewWarnings(shot: Shot) {
  const warnings: string[] = []
  const missing = missingEnglish(shot)
  if (missing) warnings.push(`还有 ${missing} 行译文未填写`)
  const configuredCharacters = shot.characters.filter((character) => character.name.trim())
  const text = shotText(shot).trim()

  if (!configuredCharacters.length) {
    warnings.push('未设置角色')
  }

  if (!hasConfiguredScenes(shot)) {
    warnings.push('未设置场景')
  }

  if (shot.durationLimitSeconds === 15 && isVoiceOverflow(shot)) {
    warnings.push('启用音色的角色超过 3 个')
  }

  const seconds = shotDisplay(shot).timing.value.totalTenths / 10
  if (text && seconds < 4) {
    warnings.push(`分镜时长仅 ${seconds.toFixed(1)} 秒，建议至少 4 秒`)
  }
  return warnings
}

function formatPromptPreviewWarnings(warnings: string[]) {
  return warnings.map((warning, index) => `${index + 1}. ${warning}`)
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
    for (const shot of item.shots) for (const detail of shotDetails(shot)) {
      const { text, inlineBlocks } = projectDocument(detail.content)
      for (const reference of shotReferenceRanges(text, inlineBlocks)) {
        const name = prepareManualReferenceName(reference.label, text.slice(0, reference.from))
        if (/\.mp3$/i.test(formatPromptReferenceName(name)) || configuredAssets.has(name.replace(/\.[a-z\d]+$/i, ''))) continue
        choices.add(reference.label)
      }
    }
  }
  return [...choices]
}

function escapeHtml(value: string) {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;')
}

async function detectShotCharacters(shot: Shot, options: { silent?: boolean; showConflict?: boolean } = {}) {
  const episode = episodeForShot(shot)
  const showConflict = options.showConflict ?? true

  if (!episode) {
    return false
  }

  const detected = detectCharacters(shotText(shot), assetsFor(state, episode).map((character) => character.name))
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
      notify.success('已添加识别到的角色配置')
    }
    return true
  }

  const mergeNames = Array.from(new Set([...currentNames, ...detected.map((character) => character.name)]))
  const replaceNames = detected.map((character) => character.name)

  if (sameNames(currentNames, replaceNames) && !voiceSuggestions.length) {
    if (!options.silent) {
      notify.success('角色配置无变化')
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

const detectionChoices = computed(() => {
  const shot = detectionConflictShot.value
  if (!shot?.pendingDetection) return
  const { detected } = shot.pendingDetection
  const current = characterConfigSignature(shot.characters)
  const merge = mergeDetectedCharacters(shot.characters, detected, true)
  const replace = buildDetectedCharacters(detected)
  return {
    merge: characterConfigSignature(merge) !== current ? merge : null,
    replace: characterConfigSignature(replace) !== current ? replace : null,
  }
})

async function applyDetection(mode: 'merge' | 'replace') {
  const shot = detectionConflictShot.value
  const characters = detectionChoices.value?.[mode]
  if (!shot || !characters || !await applyShotCharacters(shot, characters)) return
  notify.success(mode === 'merge' ? '已合并角色配置' : '已替换角色配置')
  cancelActiveDetection()
}

function cancelActiveDetection() {
  const shot = detectionConflictShot.value

  if (shot?.pendingDetection) {
    shot.pendingDetection = null
  }

  detectionConflictShotId.value = null
  detectionDialogVisible.value = false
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
    notify.warning('请填写抽卡次数')
    return
  }

  reviewDraft.value.drawCount = drawCount
  updateAutomaticReviewRating()
  const normalizedReview = normalizePromptReview(reviewDraft.value)

  if (isReviewDefault(normalizedReview)) {
    notify.warning('请至少填写 1 项评分内容')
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
  resetReviewDraft()
}

function updateGroupResultTier(value: number | undefined | '') {
  const group = activeGroupSummary.value
  if (!group) return
  const tier = groupResultTiers.find((tier) => tier.playCount === value)
  group.results.playCount = tier?.playCount ?? 0
  group.results.commission = tier?.commission ?? 0
}

const episodeEnglish = computed(() => {
  const table = translations.value
  if (!table || !dialogueEpisode.value) return
  const lines = dialogueEpisode.value.shots.flatMap(shot => spokenLines(shot.content, table))
  return { source: lines.map(line => line.text).join('\n'), missing: lines.filter(line => !line.english).length }
})

function replacedLines(text: string) {
  const rules = state.globalConfig.dialogueExtraction.replacementRules
  if (!episodeEnglish.value) return replaceDialogueText(text, rules)
  return englishLines(applyDialogueReplacementRules(text, rules))
    .replace(/^[^\p{L}\r\n]*\p{Ll}/gmu, start => start.toUpperCase())
}

function openDialogueDialog(episode: Episode) {
  dialogueEpisodeId.value = episode.id
  const saved = episode.englishDialogueOutput
  const savedDialogue = episodeEnglish.value
    ? saved?.source === episodeEnglish.value.source ? saved.text : null
    : episode.extractedDialogueText
  dialogueView.value = 'original'
  if (savedDialogue == null) resetDialogueExtraction()
  else {
    dialogueOriginalDraft.value = savedDialogue
    dialogueReplacedDraft.value = replacedLines(savedDialogue)
  }
  dialogueDialogVisible.value = true
}

function resetDialogueExtraction() {
  if (episodeEnglish.value) {
    dialogueOriginalDraft.value = englishLines(episodeEnglish.value.source)
    dialogueReplacedDraft.value = replacedLines(episodeEnglish.value.source)
    return
  }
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

  dialogueReplacedDraft.value = replacedLines(dialogueOriginalDraft.value)
  dialogueView.value = 'replaced'
}

async function copyExtractedDialogue() {
  const episode = dialogueEpisode.value
  if (!episode || dialogueSaving.value) return
  if (episodeEnglish.value?.missing) return notify.warning(`还有 ${episodeEnglish.value.missing} 行译文未填写`)

  if (!dialogueOutputDraft.value.trim()) {
    notify.warning('暂无可复制的台词')
    return
  }

  dialogueSaving.value = true
  try {
    const copied = await copyText(dialogueOutputDraft.value)
    if (!copied) {
      notify.error('复制失败，请重试')
      return
    }
    if (episodeEnglish.value) episode.englishDialogueOutput = { source: episodeEnglish.value.source, text: dialogueOutputDraft.value }
    else episode.extractedDialogueText = dialogueOutputDraft.value
    if (!await saveNow()) return
    notify.success(episodeEnglish.value ? '已保存并复制译文' : '已保存并复制台词')
    dialogueDialogVisible.value = false
  } finally {
    dialogueSaving.value = false
  }
}

function promptFor(shot: Shot) {
  return shotDisplay(shot).full.value
}

function buildShotPrompt(shot: Shot, timing: ShotTiming, canvasMode = false) {
  const group = state.episodeGroups.find((item) => item.id === episodeForShot(shot).groupId)
  const outputSeconds = group?.dreamina?.videos?.[activeShotVersion(shot).id]?.duration
    ?? (!canvasMode && desktop && canvas.connected.value ? canvas.plan(shot).duration : undefined)
  if (outputSeconds) timing = {...timing,outputSeconds}
  const profileId = group?.promptProfileId ?? state.globalConfig.prompt.activeProfileId
  const args = [
    state.globalConfig,
    shot,
    profileId,
    undefined,
  ] as const
  const characters = assetsFor(state, episodeForShot(shot))
  const referenceName = formatShotReference(episodeForShot(shot), shotIndex(shot), state.episodes)
  const referenceMode = canvasMode ? 'detailed' : group?.referenceMode ?? state.globalConfig.prompt.referenceMode
  const appearanceReferencePrefix = `${parseEpisodeNumber(episodeForShot(shot).title)}-${normalizeShotUnitNumber(shot.unitNumber)}`
  const text = composePrompt(...args, characters, referenceName, referenceMode, appearanceReferencePrefix, episodeForShot(shot).id, unitCharactersFor(episodeForShot(shot), shot), timing, canvasMode)
  return outputReplacer.value?.(text) ?? text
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
  return imagesOpen.value || workspaceView.value !== 'editor' || episodeSwitchVisible.value || outfitAssignmentVisible.value || materialDialogVisible.value
    || globalDialogVisible.value
    || projectSettingsVisible.value
    || webDavDialogVisible.value
    || webDavAuthVisible.value
    || pointLedgerVisible.value
    || detectionDialogVisible.value
    || dataDialogVisible.value
    || reviewDialogVisible.value
    || dialogueDialogVisible.value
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
  const location = shotLocations.value.get(shot.id)
  return location ? formatShotNumber(location.episode, location.index) + shotDetailSuffix(shot) : '当前'
}

async function copyPrompt(shot: Shot) {
  const missing = missingEnglish(shot)
  if (missing) return notify.warning(`还有 ${missing} 行译文未填写`)
  const copied = await copyText(promptFor(shot))

  if (copied) {
    const status = promptPreviewStatus(shot)
    const message = `已复制分镜 ${shotCopyLabel(shot)} 的提示词`

    if (status.type === 'warning') {
      notify.warning(`${message}\n\n${status.message}`)
    } else {
      flash('prompt:' + shot.id)
      notify.success(message)
    }

    return
  }

  notify.error('复制失败，请重试')
}

const shotEditorRefs = shallowReactive(new Map<string, InstanceType<typeof ShotTextEditor>>())
function setShotEditorRef(shotId: string, editor: unknown) {
  if (editor) shotEditorRefs.set(shotId, editor as InstanceType<typeof ShotTextEditor>)
  else shotEditorRefs.delete(shotId)
}

function shotCopyButtonLabel(shot: Shot) {
  return shotEditorRefs.get(shot.id)?.hasSelection ? '复制所选纯文本' : '复制整段源码'
}

async function copyShotDetail(shot: Shot, plain = false) {
  const source = shotEditorRefs.get(shot.id)?.copySource(plain)
  if (!source) return notify.error('复制失败，请重试')
  await copyWithFeedback(source.text, 'detail:' + shot.id)
}

async function copyCharacterSettings(shot: Shot) {
  const episode = episodeForShot(shot)
  const group = state.episodeGroups.find(group => group.id === episode.groupId)
  const detailed = (group?.referenceMode ?? state.globalConfig.prompt.referenceMode) === 'detailed'
  const text = formatPromptReferences(composeCharacterSettings(shot, assetsFor(state, episode), detailed, `${parseEpisodeNumber(episode.title)}-${shot.unitNumber}`, episode.id, unitCharactersFor(episode, shot)))
  await copyWithFeedback(text, 'materials:' + shot.id)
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

const maximized=ref(false)
const maximizeLabel=computed(()=>maximized.value?'向下还原':'最大化')
const stopWindowListener=desktop?.onMaximized?.(value=>maximized.value=value)
onMounted(() => {
  refreshHistoryDate()
  window.addEventListener('focus', refreshHistoryDate)
  document.addEventListener('visibilitychange', handleHistoryVisibilityChange)
  window.addEventListener('keydown', handleContactDropdownEscape, true)
  window.addEventListener('keydown', handleShotNumberShortcut)
  document.addEventListener('contextmenu', preventBrowserContextMenu)
  document.addEventListener('click', handleDrawerOutsideClick)
})

onUnmounted(() => {
  stopWindowListener?.()
  cancelAnimationFrame(shotScrollAnimation)
  groupSummaryTableObserver?.disconnect()
  window.clearTimeout(historyDateTimer)
  window.removeEventListener('focus', refreshHistoryDate)
  document.removeEventListener('visibilitychange', handleHistoryVisibilityChange)
  window.removeEventListener('keydown', handleContactDropdownEscape, true)
  window.removeEventListener('keydown', handleShotNumberShortcut)
  document.removeEventListener('contextmenu', preventBrowserContextMenu)
  document.removeEventListener('click', handleDrawerOutsideClick)
  if (materialSceneTransitionFrame !== null) {
    cancelAnimationFrame(materialSceneTransitionFrame)
  }
})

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
      notify.warning('无法选择保存位置，已使用浏览器默认下载')
    }
  } catch {
    notify.error('备份导出失败，请重试')
  }
}

function exportPayload() {
  return {
    version: state.version,
    exportedAt: new Date().toISOString(),
    episodeGroups: state.episodeGroups.map((group) => ({
      ...JSON.parse(JSON.stringify(group)),
      starred: isGroupAutoStarred(group.id),
    })) as EpisodeGroup[],
    episodes: state.episodes.map((episode) => ({
      ...episode,
      starred: isEpisodeAutoStarred(episode),
      characters: JSON.parse(JSON.stringify(assetsFor(state, episode))),
      confirmedMaterialReferences: [...(state.episodeGroups.find(group => group.id === episode.groupId)?.confirmedMaterialReferences ?? episode.confirmedMaterialReferences)],
    })),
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
    notify.error(`「${file.name}」不是有效的剧本备份文件`)
    return
  }

  const importMode = await selectImportMode()
  if (!importMode) return

  try {
    const incoming = normalizeAppState({
      version: state.version, shotViewMode: state.shotViewMode,
      globalConfig: batch.globalConfig ?? state.globalConfig,
      episodeGroups: batch.groups, episodes: batch.episodes, pointInvoices: batch.pointInvoices,
    }, state.globalConfig, { settings: false, oldShots: new Set(batch.rebuildShots ? batch.episodes.map(ep => ep.id) : []) })
    const candidate: AppState = importMode === 'replace' ? incoming : JSON.parse(JSON.stringify(state))
    if (importMode === 'merge') {
      if (batch.globalConfig) candidate.globalConfig = mergeGlobalConfigs(candidate.globalConfig, incoming.globalConfig)
      for (const group of incoming.episodeGroups)
        group.promptProfileId = mapPromptProfileId(group.promptProfileId, incoming.globalConfig, candidate.globalConfig)
      if (!await reconcileProjects(candidate, new Map(), resolveProject, incoming)) return
      candidate.pointInvoices = mergePointInvoices(candidate.pointInvoices,
        remapPointInvoices(incoming.pointInvoices, new Map(candidate.episodes.map(ep => [ep.id, ep.id]))),
        new Set(candidate.episodes.map(ep => ep.id)))
    } else {
      const sources = new Map(candidate.episodeGroups.map(group => [group.id, '备份']))
      if (!await reconcileProjects(candidate, sources, resolveProject)) return
    }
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
    notify.success('已导入备份')
  } catch (error) {
    notify.error(`备份导入失败：${error instanceof Error ? error.message : '无法保存备份数据'}`)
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

  const groups = payload.episodeGroups ?? []
  if (!Array.isArray(groups) || groups.some(group => !group?.id || typeof group.title !== 'string')
    || new Set(groups.map(group => group.id)).size !== groups.length
    || new Set(episodes.map(ep => ep.id)).size !== episodes.length) throw new Error('项目或单集标识无效')

  return {
    groups,
    episodes,
    globalConfig,
    pointInvoices: payload.pointInvoices ?? [],
    rebuildShots: storedVersion < SHOT_DOCUMENT_VERSION,
  }
}

const hasDuplicateProjects = computed(() => new Set(state.episodeGroups.map(group => group.title.trim())).size < state.episodeGroups.length)

async function resolveProject(first: ProjectCopy, second: ProjectCopy) {
  const choice = ref<ProjectChoice>('both')
  const describe = ({ group, episodes, source }: ProjectCopy) =>
    `${source}《${group.title}》${episodes.length} 集 · ${episodes.reduce((n, ep) => n + ep.shots.length, 0)} 条分镜 · ID …${group.id.slice(-6)}`
  try {
    await ElMessageBox({
      title: '项目内容不同', showCancelButton: true, cancelButtonText: '取消操作', confirmButtonText: '确认',
      message: () => h('div', [
        h('p', '① ' + describe(first)), h('p', '② ' + describe(second)),
        h('p', choice.value === 'both' ? '两个项目将分别保留。' : '将舍弃项目' + (choice.value === 'first' ? '②' : '①') + '的全部内容。'),
        h(ElRadioGroup, { modelValue: choice.value, 'onUpdate:modelValue': value => { choice.value = value as ProjectChoice } },
          () => ['保留①', '保留②', '两份都保留'].map((label, i) =>
            h(ElRadioButton, { value: ['first','second','both'][i], label }))),
      ]),
    })
    return choice.value
  } catch { return null }
}

async function deduplicateProjects() {
  const next: AppState = JSON.parse(JSON.stringify(state))
  if (!await reconcileProjects(next, new Map(), resolveProject)) return
  const removed = state.episodeGroups.length - next.episodeGroups.length
  if (!removed) return notify.info('已保留所有项目')
  try {
    await replaceState(next)
    notify.success(`已去除 ${removed} 个重复项目`)
  } catch (error) { notify.error((error as Error).message) }
}

const importVisible = ref(false)
let resolveImport: (mode: ImportMode | null) => void
function selectImportMode() {
  importVisible.value = true
  return new Promise<ImportMode | null>(resolve => { resolveImport = resolve })
}
function finishImport(mode: ImportMode | null) {
  resolveImport(mode)
  importVisible.value = false
}

</script>
