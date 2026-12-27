import { createDialogueReplacementRule } from './defaults'
import type { DialogueReplacementRule } from './types'

export function normalizeDialogueReplacementRules(rules: unknown): DialogueReplacementRule[] {
  if (!Array.isArray(rules)) {
    return []
  }

  const byForbidden = new Map<string, DialogueReplacementRule>()

  rules
    .filter((rule): rule is Partial<DialogueReplacementRule> => Boolean(rule) && typeof rule === 'object')
    .forEach((rule) => {
      const forbidden = typeof rule.forbidden === 'string' ? rule.forbidden.trim() : ''

      if (!forbidden) {
        return
      }

      const normalized = createDialogueReplacementRule(
        forbidden,
        typeof rule.replacement === 'string' ? rule.replacement : '',
      )
      normalized.id = typeof rule.id === 'string' && rule.id.trim() ? rule.id : normalized.id
      byForbidden.set(forbidden, normalized)
    })

  return Array.from(byForbidden.values())
}

export function expandDialogueRules(rules: DialogueReplacementRule[]) {
  return rules.flatMap(rule => rule.forbidden.split('、').map(term => ({ ...rule, forbidden: term.trim() })))
}

export function replacementRuleError(rules: DialogueReplacementRule[]) {
  const terms = rules.map(rule => rule.forbidden.trim())
  if (terms.includes('')) return '请填写原词'
  if (new Set(terms).size !== terms.length) return '原词不能重复'
}

function createTextReplacer(rules: DialogueReplacementRule[]) {
  const sortedRules = rules
    .filter((rule) => rule.forbidden)
    .map((rule, index) => ({ rule, index }))
    .sort((a, b) => Array.from(b.rule.forbidden).length - Array.from(a.rule.forbidden).length || a.index - b.index)

  if (!sortedRules.length) {
    return
  }

  const replacements = new Map(sortedRules.map(({ rule }) => [rule.forbidden, rule.replacement]))
  const pattern = new RegExp(sortedRules.map(({ rule }) => escapeRegExp(rule.forbidden)).join('|'), 'g')
  return (text: string) => text.replace(pattern, match => replacements.get(match)!)
}

export function applyDialogueReplacementRules(text: string, rules: DialogueReplacementRule[]) {
  return createTextReplacer(expandDialogueRules(rules))?.(text) ?? text
}

export function createOutputReplacer(rules: DialogueReplacementRule[]) {
  const replace = createTextReplacer(rules)
  if (!replace) return
  // Keep bracketed material names intact, even when a rule includes punctuation.
  return (text: string) => text.split(/(\[[^\[\]\r\n]+\])/g)
    .map((part, index) => index % 2 ? part : replace(part)).join('')
}

function escapeRegExp(value: string) {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
}

export function extractDialogueText(script: string, rules: DialogueReplacementRule[] = []) {
  const extracted = script
    .replace(/\r\n/g, '\n')
    .split('\n')
    .map((line) => {
      const chineseColon = line.indexOf('：')
      const asciiColon = line.indexOf(':')
      const colonIndexes = [chineseColon, asciiColon].filter((index) => index >= 0)

      if (!colonIndexes.length) {
        return ''
      }

      return removeRoundBracketContent(line.slice(Math.min(...colonIndexes) + 1))
    })
    .filter(Boolean)
    .join('\n')

  return replaceDialogueText(extracted, rules)
}

export function replaceDialogueText(text: string, rules: DialogueReplacementRule[]) {
  return normalizeDialogueLines(applyDialogueReplacementRules(text, rules))
}

function removeRoundBracketContent(text: string) {
  let result = text
  let previous = ''

  while (result !== previous) {
    previous = result
    result = result.replace(/[（(][^（）()]*[）)]/g, '')
  }

  return result
}

function normalizeDialogueLines(text: string) {
  return text
    .replace(/[\p{P}\p{S}]+/gu, '\n')
    .split(/\n/g)
    .map((line) => line.trim())
    .filter(Boolean)
    .join('\n')
}
