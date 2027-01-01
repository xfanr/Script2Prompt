import { contactEditableEpisodeIds, episodeNumber } from './episodeContacts'
import type { Episode } from './types'

export function normalizeSplitEpisodeNumber(value: unknown): number | null {
  return typeof value === 'number' && Number.isSafeInteger(value) && value > 0 ? value : null
}

export function clearInteriorSplitEpisodeNumbers(episodes: Episode[]) {
  const editable = contactEditableEpisodeIds(episodes)
  episodes.forEach((episode) => {
    if (!editable.has(episode.id)) episode.splitEpisodeNumber = null
  })
}

export function consecutiveEpisodeGroups<T extends {title:string;groupId?:string|null}>(episodes: T[]) {
  const ranges: T[][] = []
  episodes.forEach((episode) => {
    const previousRange = ranges[ranges.length - 1]
    const previous = previousRange?.[previousRange.length - 1]
    const number = episodeNumber(episode.title)
    const previousNumber = previous ? episodeNumber(previous.title) : 0
    if (previous && previous.groupId === episode.groupId && number && previousNumber && number >= previousNumber && number <= previousNumber + 1) {
      previousRange.push(episode)
    } else {
      ranges.push([episode])
    }
  })
  return ranges
}

export function episodeMenuOptions<T extends {label:string}>(options:T[]) {
  const episodes = options.map(option=>({title:option.label, option})).sort((a,b)=>episodeNumber(a.title)-episodeNumber(b.title))
  return consecutiveEpisodeGroups(episodes).reverse().flatMap((group,column)=>
    group.map(({option},row)=>({...option, episodeCell: (row+1)+' / '+(column+1)})))
}

// Element Plus renders the option slot inside the grid item.
export function vEpisodeCell(el:HTMLElement, {value}:{value?:string}) {
  const item = el.closest<HTMLElement>('.el-cascader-node')
  if (item) item.style.gridArea = value ?? ''
}

export function episodePreviewRanges(episodes: Episode[]) {
  return consecutiveEpisodeGroups(episodes).map((originals) => {
    const start = normalizeSplitEpisodeNumber(originals[0].splitEpisodeNumber)
    const end = normalizeSplitEpisodeNumber(originals[originals.length - 1].splitEpisodeNumber)
    const splitNumbers = start !== null && end !== null && end >= start
      ? Array.from({ length: end - start + 1 }, (_, index) => start + index)
      : [...new Set([start, end].filter((number): number is number => number !== null))]
    return { originals, splitNumbers }
  })
}
