import assert from 'node:assert/strict'
import { chromium } from 'playwright-core'
import { createServer } from 'vite'

const server = await createServer({ server: { host: '127.0.0.1', port: 0, watch: null, hmr: false } })
const browser = await chromium.launch({ channel: 'msedge' })
try {
  await server.listen()
  const page = await browser.newPage({ viewport: { width: 1750, height: 940 } })
  page.setDefaultTimeout(5500)
  const errors = []
  page.on('pageerror', e => errors.push(e.message))
  const button = name => page.getByRole('button', { name, exact: true })
  async function undo(message) {
    await page.locator('.notification-action').filter({ hasText: message }).last().getByText('撤销').click()
    console.log(message)
  }
  async function open() {
    await page.goto(server.resolvedUrls.local[0] + 'tests/episode-script-ui.html')
    await page.locator('article.project-card').first().click()
    await page.locator('.shot-row').first().waitFor()
    await page.evaluate(() => { window.ui = document.querySelector('#app').__vue_app__._instance.setupState })
  }
  await open()
  await page.evaluate(() => { window.ui.activeEpisode.shots[0].content = ['分镜原文'] })
  await button('添加版本').click()
  await page.evaluate(() => { window.ui.activeEpisode.shots[0].content = ['新版内容'] })
  const versions = () => page.evaluate(() => window.ui.activeEpisode.shots[0].detailVersions)
  const original = await versions()
  assert.equal(original.length, 2)
  await button('删除选项').click()
  await page.locator('.el-dropdown-menu:visible').getByText('B', { exact: true }).click()
  assert.equal((await versions()).length, 1)
  await undo('已删除分镜版本')
  assert.deepEqual(await versions(), original)
  assert.deepEqual(await page.evaluate(() => window.ui.activeEpisode.shots[0].content), ['新版内容'])
  await button('删除选项').click()
  await page.locator('.el-dropdown-menu:visible').getByText('A', { exact: true }).click()
  assert.equal((await versions())[0].id, original[1].id)
  await undo('已删除分镜版本')
  assert.deepEqual(await versions(), original)
  await button('删除选项').click()
  await page.locator('.el-dropdown-menu:visible').getByText('整体').click()
  await page.getByText('确认删除这条分镜？').waitFor()

  await open()
  await button('积分记录').click()
  await button('添加发票').click()
  await button('添加使用记录').click()
  await button('删除使用记录').click()
  assert.equal(await button('删除使用记录').count(), 0)
  await undo('已删除使用记录')
  await button('删除使用记录').waitFor()

  await open()
  await page.evaluate(() => window.ui.openGlobalDialog())
  const prefix = page.locator('.global-config-dialog textarea:visible').first()
  await prefix.fill('未保存的前缀')
  await button('恢复初始配置').click()
  await page.getByText('已恢复初始配置', { exact: false }).first().waitFor()
  assert.notEqual(await prefix.inputValue(), '未保存的前缀')
  await undo('已恢复初始配置')
  assert.equal(await prefix.inputValue(), '未保存的前缀')

  await open()
  await page.evaluate(async () => {
    const { createCharacterAsset } = await import('/src/defaults.ts')
    const ep = window.ui.activeEpisode
    const asset = createCharacterAsset('小明')
    asset.outfits = ['常服', '西装'].map((note, i) => ({
      id: 'outfit'+i, note, appearanceDescription: note+'说明', appearanceDescriptionEnabled: true,
      units: [{ episodeId: ep.id, unitNumber: i+1 }]
    }))
    window.ui.state.episodeGroups[0].characters = [asset]
    ep.units = [1,2].map(unitNumber => ({ unitNumber, characters: [{ characterId: asset.id }] }))
    window.ui.openMaterialEditDialog('characters', '小明')
  })
  const outfits = () => page.evaluate(() => window.ui.materialCharacterOutfitsDraft)
  const before = await outfits()
  await button('删除服装').click()
  assert.equal((await outfits()).length, 0)
  await undo('已删除服装「常服」')
  assert.deepEqual(await outfits(), before)
  await button('修改服装名称').click()
  await page.keyboard.press('Enter')
  await page.keyboard.press('Escape')
  await page.locator('.material-dialog').waitFor({state:'hidden'})
  await page.evaluate(() => window.ui.openMaterialEditDialog('characters', '小明'))
  await button('修改服装名称').click()
  await page.getByRole('textbox', {name:'服装名称'}).fill('便服')
  await page.keyboard.press('Enter')
  await page.keyboard.press('Escape')
  await button('继续编辑').click()
  assert.equal((await outfits())[0].note, '便服')
  await page.locator('.el-message-box').waitFor({state:'hidden'})
  await page.keyboard.press('Escape')
  await button('放弃修改').click()
  await page.locator('.material-dialog').waitFor({state:'hidden'})

  await open()
  await page.evaluate(async () => {
    const { analyzeScript, setPreparedUnitScript } = await import('/src/scriptPreparation.ts')
    const group = window.ui.state.episodeGroups[0]
    const prep = analyzeScript('第1集\n1-1 日 内 客厅\n小明：你好。',window.ui.state,group.id,[])
    const unit = prep.episodes[0].units[0]
    setPreparedUnitScript(unit,'小明：你好。\n--- #备注#\n小明：再见。')
    unit.shots[1].durationLimitSeconds = 10
    group.preparation = prep
    window.ui.openPreparation()
    group.preparation.materialView = 'shots'
  })
  const unit = () => page.evaluate(() => window.ui.preparationBatch.episodes[0].units[0])
  const saved = await unit()
  assert.equal(saved.shots.length,2)
  await page.locator('.preparation-shot-preview-number').nth(1).click()
  await page.locator('.preparation-shot-preview').getByText('重置').click()
  assert.equal((await unit()).shots.length,1)
  await undo('已重置分镜')
  assert.deepEqual(await unit(),saved)
  assert.match(await page.locator('.preparation-shot-preview-card.selected .preparation-shot-preview-number').innerText(),/-2$/)
  assert.deepEqual(errors,[])
} finally {
  await browser.close()
  await server.close()
}
