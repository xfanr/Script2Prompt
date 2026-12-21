import { DIALOGUE_SPEECH_RATES, type DialogueSpeechRate } from './types'

const exceptions: Record<string, number> = {
  i: 1, "i'm": 1, "i've": 1, please: 1, are: 1, were: 1, one: 1, once: 1, love: 1, have: 1,
  people: 2, every: 2, beautiful: 3, business: 2, family: 3, really: 2, "couldn't": 2,
  hello: 2, world: 1, translation: 3, different: 3, fire: 1, camera: 3, english: 2,
  "don't": 1, "can't": 1, "won't": 1, "isn't": 2, "aren't": 1, "weren't": 1, "didn't": 2,
  mr: 2, mrs: 2, ms: 1, dr: 2, ok: 2, okay: 2, minute: 2, quiet: 2, hour: 1,
}

function numberSyllables(n: number): number {
  if (n < 20) return [2,1,1,1,1,1,1,2,1,1,1,3,1,2,2,2,2,3,2,2][n]
  for (const [base, count] of [[1000000,2],[1000,2],[100,2],[10,0]]) {
    if (n < base) continue
    const high = Math.floor(n / base)
    return (base === 10 ? (high === 7 ? 3 : 2) : numberSyllables(high) + count)
      + (n % base ? numberSyllables(n % base) : 0)
  }
  return 0
}

function syllables(token: string): number {
  if (/^\d/.test(token)) {
    const [whole, fraction] = token.replaceAll(',', '').split('.')
    const digits = (s: string) => [...s].reduce((n, digit) => n + numberSyllables(Number(digit)), 0)
    return (whole.length > 9 || whole.startsWith('0') ? digits(whole) : numberSyllables(Number(whole)))
      + (fraction ? 1 + digits(fraction) : 0)
  }
  const word = token.toLowerCase().replaceAll('’', "'")
  if (Object.hasOwn(exceptions, word)) return exceptions[word]
  if (/^(?:[A-Za-z]\.){2,}$|^(?:[B-DF-HJ-NP-TV-Z]{2,5}|USA?|UK|AI|ITV|VIP|CEO|ID|TV|EU|VO|OS|ASAP|FBI|CIA)$/.test(token))
    return token.replaceAll('.', '').length + (token.match(/W/g)?.length ?? 0) * 2
  const base = word.replace(/n't$/, '').replace(/'(?:d|ll|ve|re|s|m)$/, '')
    .replace(/([^td])ed$/, '$1').replace(/([^sxzch])es$/, '$1').replace(/([^aeiouy])le$/, '$1al').replace(/e$/, '')
  return Math.max(1, base.match(/[aeiouy]+/g)?.length ?? 0) + Number(/[^aeiouy]n't$/.test(word))
}

export function englishTiming(text: string, rate: DialogueSpeechRate = 'medium') {
  let count = 0, words = 0, pause = 0
  const tokens = text.match(/(?:[A-Za-z]\.){2,}|(?:Mr|Mrs|Dr|Ms)\.(?=\s+[A-Z])|\d+(?:,\d{3})*(?:\.\d+)?|[A-Za-z]+(?:['’-][A-Za-z]+)*|[,;:.?!…—]+/g) ?? []
  for (const token of tokens) {
    if (/^[a-z\d]/i.test(token)) {
      words++
      for (const part of token.split('-')) count += syllables(part.replace(/^(Mr|Mrs|Dr|Ms)\.$/, '$1'))
    } else {
      pause += /…|\.{3}/.test(token) ? 8 : /[?!—]/.test(token) ? 5 : token.includes('.') ? 4 : /[;:]/.test(token) ? 3 : 2
    }
  }
  const tenths = Math.round(count * 10 / (DIALOGUE_SPEECH_RATES[rate] - 1)) + pause
  return { words, tenths, pauseSeconds: pause / 10 }
}

export function englishLines(text: string) {
  text = text.replace(/\b(Mr|Mrs|Ms|Dr)\.[ \t]*(?=\p{L})/giu, '$1 ')
  return text.replace(/[\p{P}\p{S}]/gu, (char, index) =>
    /['’-]/.test(char) && /[\p{L}\d]/u.test(text[index - 1] ?? '') && /[\p{L}\d]/u.test(text[index + 1] ?? '') ? char : '\n')
    .split('\n').map(s => s.trim()).filter(Boolean).join('\n')
}
