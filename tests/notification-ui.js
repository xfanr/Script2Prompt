// Run on tests/episode-script-ui.html.
async page => {
  const check = (ok, reason) => { if (!ok) throw Error(reason) }
  await page.waitForFunction(() => window.episodeScriptTest)
  await page.evaluate(async () => {
    const { notify } = await import('/src/notification.ts')
    for (const type of ['error', 'warning', 'info', 'success']) notify[type](type)
  })
  const notes = page.locator('.app-notification')
  await notes.last().waitFor()
  check(await notes.locator('.el-notification__closeBtn').count() === 4, 'missing close button')
  check(await notes.locator('.el-notification__progress .el-progress').count() === 4, 'missing countdown')
  const success = notes.filter({ hasText: 'success' })
  await success.hover()
  const bar = success.locator('.el-progress')
  const percent = await bar.getAttribute('aria-valuenow')
  await page.waitForTimeout(350)
  check(await bar.getAttribute('aria-valuenow') === percent, 'hover should pause progress')
  await success.locator('.el-notification__closeBtn').click()
  await success.waitFor({ state: 'detached' })
  await page.evaluate(async () => {
    Object.defineProperty(navigator, 'clipboard', { configurable: true, value: { writeText: async () => {} } })
  })
  await page.locator('article.project-card').first().click()
  const shot = page.locator('.shot-row').first()
  const number = shot.locator('.shot-number')
  await number.dblclick()
  await shot.locator('.shot-number.action-success').waitFor()
  await page.waitForTimeout(800)
  await number.dblclick()
  await page.waitForTimeout(850)
  check(await number.evaluate(el => el.classList.contains('action-success')), 'second click should restart timer')
  await shot.locator('.shot-number.action-success').waitFor({ state: 'detached' })
  check(!await notes.filter({ hasText: '已复制分镜编号' }).count(), 'duplicate notification')
  await shot.locator('.preview-cell').hover()
  await shot.getByRole('button', { name: '复制完整提示词' }).click()
  await notes.filter({ hasText: '未设置角色' }).waitFor()
  await page.evaluate(() => {
    navigator.clipboard.writeText = async () => { throw Error('denied') }
    document.execCommand = () => false
  })
  await number.dblclick()
  await notes.filter({ hasText: '复制失败，请重试' }).waitFor()
  check(!await number.evaluate(el => el.classList.contains('action-success')), 'failure shown as success')
  return 'Notification and local feedback checks passed'
}
