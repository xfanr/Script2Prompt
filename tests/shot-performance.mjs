import assert from 'node:assert/strict'
import { createServer } from 'vite'
import { reactive } from 'vue'

const server = await createServer({server: {middlewareMode: true, watch: null, hmr: false}})
try {
  const {formatShotNumber, reconcileShotReferences} = await server.ssrLoadModule('/src/shotNumber.ts')
  const make = (count, shots) => Array.from({length: count}, (_, i) => ({
    id: String(i), groupId: 'g', title: '第' + (i + 1) + '集',
    shots: Array.from({length: shots}, (_, j) => ({
      unitNumber: 1 + Math.floor(j / 6), detailVersions: [{detail: null}],
      referenceEpisodeId: i && j === 1 ? String(i - 1) : null, referenceShotNumber: 1,
    })),
  }))
  const ep = reactive(make(1, 3)[0])
  const labels = () => ep.shots.map((_, i) => formatShotNumber(ep, i))
  assert.deepEqual(labels(), ['1-1-1', '1-1-2', '1-1-3'])
  ep.shots[1].unitNumber = 2
  assert.deepEqual(labels(), ['1-1-1', '1-2-1', '1-1-2'])
  ep.title = '第 08 集'
  ep.shots.splice(0, 1)
  assert.deepEqual(labels(), ['8-2-1', '8-1-1'])
  ep.shots = ep.shots.slice().reverse()
  assert.deepEqual(labels(), ['8-1-1', '8-2-1'])
  assert.equal(formatShotNumber(ep, 2), '')

  const [one, two, other, four] = make(4, 2)
  other.groupId = 'other'
  two.shots[1].detailVersions.push({detail: {referenceEpisodeId: four.id, referenceShotNumber: 1}})
  const mixed = [two, four, other, one]
  reconcileShotReferences(mixed)
  assert.deepEqual(mixed.map(e => e.id), ['1', '3', '2', '0'])
  assert.equal(two.shots[1].referenceEpisodeId, one.id)
  assert.equal(two.shots[1].detailVersions[1].detail.referenceShotNumber, null)
  assert.equal(four.shots[1].referenceEpisodeId, null)
  assert.equal(other.shots[1].referenceShotNumber, null)

  function run(name, task) {
    task()
    const samples = []
    for (let i = 0; i < 7; i++) {
      let n = 0
      const t = performance.now()
      do { task(); n++ } while (performance.now() - t < 35)
      samples.push((performance.now() - t) / n)
    }
    console.log(name, samples.sort((a, b) => a - b)[3].toFixed(4), 'ms')
  }
  let sum = 0
  for (const count of [40, 120, 500]) {
    const episode = reactive(make(1, count)[0])
    const number = () => {
      for (let i = 0; i < count; i++) sum += formatShotNumber(episode, i).length
    }
    run('number-warm-' + count, number)
    run('number-edit-' + count, () => {
      episode.shots[0].unitNumber = 3 - episode.shots[0].unitNumber
      number()
    })
  }
  assert.ok(sum > 0)
  for (const count of [100, 500, 1000]) {
    const episodes = make(count, 12)
    run('reconcile-' + count, () => reconcileShotReferences(episodes))
    if (count === 100) run('reactive-' + count, () => reconcileShotReferences(reactive(episodes)))
  }
} finally {
  await server.close()
}
