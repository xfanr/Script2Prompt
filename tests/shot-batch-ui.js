// Run with playwright-cli run-code --filename tests/shot-batch-ui.js on tests/episode-script-ui.html.
async page => {
  const check = (value, message) => { if (!value) throw Error(message) }
  const button = name => page.getByRole('button', { name, exact: true }).first()
  await page.reload()
  await page.locator('article.project-card').first().click()
  await button('剧本').click()
  await button('导入剧本').click()
  await page.getByRole('textbox', { name: '批量剧本' }).fill([
    '第2集', '2-1 日 外 门口', '开门。', '第24集', '24-1 夜 内 客厅',
    '门开了。', '林晚：谁在外面？', '--- #备注#', '走廊里空无一人。', '一把钥匙落在门垫上。',
    '第25集', '25-1 日 内 客厅', '起身。', '第26集', '26-1 日 内 客厅', '移步。',
  ].join('\n'))
  await button('识别分集').click()
  await button('查看单元25-1').click()
  await button('下一步').click()
  await button('应用文件').click()
  const dialog = page.getByRole('dialog', { name: '应用文件' })
  const copy = dialog.getByRole('button', { name: '复制分镜' })
  await copy.hover()
  await page.getByText('3 集，4 条分镜', { exact: true }).first().waitFor()
  await page.evaluate(() => Object.defineProperty(navigator, 'clipboard', {
    configurable: true, value: { writeText: async text => { window.copied = text } },
  }))
  await copy.click()
  const text = await page.evaluate(() => window.copied)
  check(text === '--- 24-1-1\n门开了。\n林晚：谁在外面？\n\n--- 24-1-2\n走廊里空无一人。\n一把钥匙落在门垫上。\n\n--- 25-1-1\n起身。\n\n--- 26-1-1\n移步。', text)
  const drop = page.locator('.exchange-drop')
  const apply = dialog.getByRole('button', { name: '确认', exact: true })
  const shot = line => [{ type: 'shot', camera: { scale: '近景' }, content: [line] }]
  const a = { '24-1-1': [{ type: 'shot', content: ['门开了。', { type: 'dialogue', speaker: '林晚', content: ['谁在外面？'] }] }] }
  const b = { '24-1-2': [...shot('走廊里空无一人。'), ...shot('一把钥匙落在门垫上。')] }
  const c = { '25-1-1': shot('起身。') }
  const paste = data => drop.evaluate((el, data) => {
    const clipboardData = new DataTransfer()
    clipboardData.setData('text/plain', JSON.stringify(data))
    el.dispatchEvent(new ClipboardEvent('paste', { bubbles: true, cancelable: true, clipboardData }))
  }, data)
  await paste(a)
  await paste(a)
  check(await apply.isDisabled() && (await page.locator('.file-error').innerText()).includes('24-1-1'), '重复未阻止')
  await button('移除粘贴内容 1').click()
  check(await apply.isEnabled(), '移除重复后仍无法提交')
  await dialog.getByRole('button', { name: '清空' }).click()
  check(await apply.isDisabled(), '清空失败')
  await page.locator('.el-dialog input[type=file]').setInputFiles([a, b].map((item, i) => ({
    name: i + '.json', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify(item)),
  })))
  await page.locator('.exchange-files .exchange-row').nth(1).waitFor()
  await drop.evaluate((el, data) => {
    const dataTransfer = new DataTransfer()
    dataTransfer.items.add(new File([JSON.stringify(data)], '25.json'))
    el.dispatchEvent(new DragEvent('drop', { dataTransfer, bubbles: true }))
  }, c)
  await page.locator('.exchange-files .exchange-row').nth(2).waitFor()
  await paste({ '26-1-1': shot('错字。') })
  check(await apply.isDisabled(), '正文不匹配未阻止')
  await button('移除粘贴内容 3').click()
  const summary = await page.locator('.exchange-summary').innerText()
  check(summary.includes('已匹配 3 条分镜 · 4 个镜头 · 未匹配 2 条使用原文'), summary)
  await apply.click()
  await page.locator('.shot-row').first().waitFor()
  const stored = await page.evaluate(async () => {
    const test = window.episodeScriptTest
    const saved = await test.repository.load(test.config)
    return saved.episodes.find(ep => ep.title.includes('24')).shots
  })
  check(stored[0].content[0].content[1].speaker === '林晚' && stored[1].content.length === 2
    && stored[1].content[1].camera.scale === '近景' && stored[1].remark === '备注', '导入内容或备注未保存')
  return summary
}
