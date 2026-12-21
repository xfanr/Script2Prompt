// Run on the isolated episode-script-ui.html fixture.
async page => {
  const check = (value, reason) => { if (!value) throw Error(reason) }
  const button = name => page.getByRole('button', { name, exact: true }).first()
  await page.waitForFunction(() => window.episodeScriptTest)
  await page.evaluate(async () => {
    const { state } = window.episodeScriptTest
    const group = state.episodeGroups[0]
    group.dialogueLanguage = 'en'
    const { analyzeScript } = await import('/src/scriptPreparation.ts')
    const source = [2, 3, 4, 5, 8].map(n => '第' + n + '集\n' + n + '-1 日 外 门口\n林晚：别动！\n陈远：对不起。'
      + (n === 2 ? '\n2-2 日 内 大堂\n他推门。\n2-3 日 内 客厅\n林晚：回来！' : '')).join('\n')
    group.preparation = analyzeScript(source, state, group.id, [])
    group.preparation.episodes[2].action = 'skip'
  })
  await page.locator('article.project-card').first().click()
  await button('剧本').click()
  await button('下一步').click()
  const list = page.locator('.english-list')
  const fields = list.locator('textarea')
  check(await fields.count() === 5 && await list.locator('h3').count() === 3, 'continuous episodes')
  check(await button('查看单元2-2').isDisabled() && await button('查看单元4-1').isDisabled(), 'empty / skipped')
  await button('查看单元3-1').click()
  await page.waitForFunction(() => {
    const list = document.querySelector('.english-list')
    return Math.abs(list.lastElementChild.offsetTop - list.scrollTop) < 1
  })
  await list.evaluate(el => { el.scrollTop = 0 })
  await page.locator('[aria-current="page"][aria-label="查看单元2-1"]').waitFor()
  await fields.nth(1).focus()
  await fields.nth(1).evaluate(el => {
    const clipboardData = new DataTransfer()
    clipboardData.setData('text/plain', 'Sorry.\nCome back!\nStop!')
    el.dispatchEvent(new ClipboardEvent('paste', { clipboardData, bubbles: true, cancelable: true }))
  })
  check(await fields.nth(3).inputValue() === 'Stop!', 'paste across units and episodes')
  await fields.nth(1).fill('')
  await fields.nth(1).press('Backspace')
  check(await fields.nth(1).inputValue() === 'Come back!' && await fields.nth(2).inputValue() === 'Stop!', 'shift up across episodes')
  await fields.nth(1).press('Home')
  await page.keyboard.press('Enter')
  check(await fields.count() === 5 && await fields.nth(3).inputValue() === 'Stop!', 'shift down into trailing blank')
  check(await button('查看单元2-3').getAttribute('aria-current') === 'page', 'focus follows Enter')
  await fields.nth(2).press('Tab')
  check(await button('查看单元3-1').getAttribute('aria-current') === 'page', 'focus follows Tab')
  await page.keyboard.press('Shift+Tab')
  check(await button('查看单元2-3').getAttribute('aria-current') === 'page', 'focus follows Shift+Tab')
  for (let i = 0; i < 3; i++) await page.keyboard.press('Control+z')
  check(await fields.nth(1).inputValue() === 'Sorry.', 'undo across episodes')
  await page.keyboard.press('Control+z')
  check(!await fields.nth(1).inputValue(), 'undo paste')
  await page.keyboard.press('Control+y')
  check(await fields.nth(1).inputValue() === 'Sorry.', 'redo paste')
  await button('查看单元5-1').click()
  check(await fields.count() === 2 && (await list.locator('h3').innerText()).startsWith('5-1'), 'group boundary')
  await button('查看单元2-3').click()
  check(await fields.nth(2).inputValue() === 'Come back!', 'translations retained')
  return 'Dialogue navigation passed'
}
