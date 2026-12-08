import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync, readdirSync, mkdtempSync, writeFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

import { GENERIC_PURPOSE, GENERIC_STREAM, GenericCardError, generateBatch, instantiate, validateCard, validateInstance } from './lib/generic-content.mjs'
import { Stream, draw, hashText } from './lib/coordinate-random.mjs'
import { loadMarketProjectCards, loadOriginalProjectCards } from './lib/project-content.mjs'

const doc = JSON.parse(readFileSync('content/generic/project_cards.json', 'utf8'))
const cards = doc.cards

const asProjectCard = (instance) => ({
  id: instance.id, title: instance.name, source_type: instance.source_type,
  scale: instance.scale, tier: instance.tier, genre: instance.genre, logline: instance.logline,
  blueprint_id: instance.blueprint_id, blueprint_status: 'registered', episode_count: instance.episode_count,
})

test('通用卡声明式规则通过模型校验', () => {
  assert.equal(doc.schema_version, 1)
  assert.equal(cards.length, 2)
  for (const card of cards) assert.deepEqual(validateCard(card), [])
})

test('同坐标可复现，跨 seed 生成不同作品身份', () => {
  for (const card of cards) {
    const a = instantiate(20261208, 7, 3, card)
    const b = instantiate(20261208, 7, 3, card)
    assert.deepEqual(a, b)
    assert.deepEqual(validateInstance(a), [])
    const names = new Set([9001, 9002, 9003, 9004, 9005].map((seed) => instantiate(seed, 7, 3, card).name))
    assert.ok(names.size >= 2, `跨 seed 应有多样性：${card.card_id}`)
  }
})

test('固定值 / 候选集合 / 范围随机 / 蓝图推导四类表达均生效', () => {
  const card = cards[0]
  const seenQuality = new Set()
  const seenBlueprint = new Set()
  for (let i = 0; i < 40; i++) {
    const inst = instantiate(4242, i, 0, card)
    assert.equal(inst.source_type, 'original')
    assert.ok(card.candidates.blueprint_id.includes(inst.blueprint_id))
    assert.ok(inst.target_quality >= 55 && inst.target_quality <= 70)
    const spec = card.blueprint_specs[inst.blueprint_id]
    assert.equal(inst.scale, spec.scale)
    assert.equal(inst.tier, spec.tier)
    assert.equal(inst.episode_count, spec.episode_count)
    assert.equal(inst.name, inst.name_head + inst.name_tail)
    assert.equal(inst.logline, inst.logline_head + inst.logline_tail)
    seenQuality.add(inst.target_quality)
    seenBlueprint.add(inst.blueprint_id)
  }
  assert.ok(seenQuality.size > 1)
  assert.ok(seenBlueprint.size > 1)
})

test('条件依赖生效：指定蓝图下题材被约束在允许集合内', () => {
  const card = cards[0]
  for (const rule of card.depends) {
    const insts = Array.from({ length: 200 }, (_, i) => instantiate(7788 + i, 1, 0, card))
      .filter((inst) => rule.when_in.includes(inst[rule.when_field]))
    assert.ok(insts.length > 0)
    for (const inst of insts) {
      assert.ok(rule.allow.includes(inst[rule.target_field]), `${rule.when_field} 约束越界：${inst[rule.target_field]}`)
    }
  }
})

test('独立随机用途：generic_content 不占用市场坐标', () => {
  assert.equal(GENERIC_STREAM, Stream.misc)
  assert.equal(GENERIC_PURPOSE, hashText('generic_content'))
  assert.notEqual(GENERIC_PURPOSE, hashText('offer_gen'))
  const before = draw(1, 2, Stream.market, hashText('offer_gen'), 0)
  instantiate(1, 2, 0, cards[0])
  assert.equal(draw(1, 2, Stream.market, hashText('offer_gen'), 0), before)
})

test('空池与规则非法显式失败，不静默回退', () => {
  const bad = { ...cards[0], candidates: { ...cards[0].candidates, genre: [] } }
  assert.throws(() => instantiate(1, 2, 0, bad), (error) =>
    error instanceof GenericCardError && error.code === 'INVALID_CARD')
  const narrowed = { ...cards[0], depends: [{ when_field: 'blueprint_id', when_in: ['ova_small', 'short_small', 'tv_medium'], target_field: 'genre', allow: ['不存在的题材'] }] }
  assert.throws(() => instantiate(119, 7, 2, narrowed), (error) =>
    error instanceof GenericCardError && error.code === 'EMPTY_POOL')
})

test('批量生成通过实例校验与去重，且能经正式加载器校验', () => {
  const registered = new Set(readdirSync('docs/blueprints')
    .filter((name) => name.endsWith('.blueprint.json'))
    .map((name) => name.replace(/\.blueprint\.json$/, '')))
  const dir = mkdtempSync(join(tmpdir(), 'generic-content-'))
  try {
    for (const card of cards) {
      const batch = generateBatch(card, [101, 102], 3, 2)
      assert.equal(batch.length, 4)
      for (const inst of batch) {
        const file = join(dir, `${inst.id}.json`)
        writeFileSync(file, JSON.stringify(asProjectCard(inst)))
      }
      const result = card.kind === 'original'
        ? loadOriginalProjectCards(registered, dir)
        : loadMarketProjectCards(registered, dir)
      // 市场加载器要求目录覆盖全部 8 个正式矩阵格；本用例只生成 2 格，
      // 因此只断言「生成实例本身零问题」，其余是目录覆盖度提示而非实例缺陷。
      const instanceIssues = result.issues.filter((issue) => !issue.includes('缺少正式改编企划卡'))
      assert.deepEqual(instanceIssues, [])
      assert.equal(result.cards.length, 4)
      for (const file of readdirSync(dir)) rmSync(join(dir, file))
    }
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
})
