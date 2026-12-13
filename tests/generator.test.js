import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { buildDatabase, files, keys, portions, instructions, storageInfo } from '../js/recipes.js'
import { defaults, inspect, allowed } from '../js/constraints.js'
import { generate } from '../js/generator.js'
import { copyText, purchaseDay, shoppingList } from '../js/shopping-list.js'
import { shiftDay } from '../js/storage.js'

const data = files.map((file) =>
  JSON.parse(readFileSync(new URL('../data/' + file + '.json', import.meta.url))),
)
const db = buildDatabase(data)
const rng = (seed) => () => (seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 2 ** 32
const make = (cfg = {}, previous = {}, key = null, seed = 811) =>
  generate(db, { ...defaults, ...cfg }, previous, key, rng(seed))

test('База полна, ссылки и совместимость всех комбинаций проверены', () => {
  const [products, profiles, templates, breakfasts] = data
  assert.ok(
    products.length >= 50 && profiles.length >= 12 && templates.length >= 12 && breakfasts.length >= 20,
  )
  assert.ok(new Set(db.pools.m.map((r) => r.name)).size >= 100)
  assert.equal(new Set(db.pools.m.map((r) => r.template)).size, templates.length)
  assert.equal(Object.keys(db.recipes).length, Object.values(db.pools).flat().length)
  assert.equal(products.length, Object.keys(db.products).length)
  for (const recipe of Object.values(db.recipes)) {
    assert.ok(recipe.active <= recipe.total && recipe.active > 0)
    assert.ok(recipe.steps.length && !instructions(recipe, 2).join('').includes('{'))
    assert.ok(!recipe.name.includes('{'))
    for (const [p, q] of recipe.parts) {
      assert.ok(p && q > 0 && p.packageSize > 0 && p.storageVolume > 0 && p.packagePrice >= 0)
      if (!recipe.template) continue
      const flavor = profiles.find((f) => f.name === recipe.flavor)
      assert.ok(p.compatibleProfiles.includes('*') || p.compatibleProfiles.includes(flavor.id))
      assert.ok(p.compatibleMethods.includes('*') || p.compatibleMethods.includes(recipe.method))
    }
    if (recipe.baseId === 'rice') assert.match(storageInfo(recipe), /24 час/)
  }
})

test('Минимум 200 оценённых планов, 7 дней, 4 партии, нормализация и ограничения', () => {
  for (let seed = 1; seed <= 6; seed++) {
    const plan = make({}, {}, null, seed)
    assert.ok(plan.evaluated >= 200)
    assert.equal(plan.days.length, 7)
    assert.equal(Object.keys(plan.slots).length, 18)
    assert.ok(plan.shopping.peak <= defaults.fridge * 1000)
    assert.ok(plan.variety.proteins >= 3 && plan.variety.vegetables >= 3 && plan.variety.fruits >= 2)
    assert.ok(Object.values(plan.criteria).every((n) => n >= 0 && n <= 1))
    assert.ok(plan.score > 0 && plan.score <= 1)
    for (const [i, day] of plan.days.entries()) {
      assert.equal(day.reheat, Boolean(i % 2))
      assert.ok(day.mins <= 60 && day.mins >= day.effort)
      if (day.reheat) assert.equal(day.meals[1], plan.days[i - 1].meals[1])
      else assert.equal(portions('m' + i, plan.slots['m' + i]), i === 6 ? 1 : 2)
      assert.equal(day.meals.length, 3)
    }
    const cost = plan.shopping.lines.reduce((n, l) => n + l.count * l.item.packagePrice, 0)
    assert.equal(plan.shopping.cost, cost)
  }
})

test('Закрепление, новая неделя и точечная замена с пересчётом списка', () => {
  const first = make()
  first.slots.b0.pinned = true
  const next = make({}, first.slots)
  assert.notDeepEqual(next.slots, first.slots)
  assert.deepEqual(next.slots.b0, first.slots.b0)
  assert.match(make({}, next.slots, 'b0').error, /закрепление/)
  const swap = make({}, next.slots, 'm0')
  assert.ok(!swap.error, swap.error)
  assert.notEqual(swap.slots.m0.id, next.slots.m0.id)
  for (const k of keys.filter((k) => k !== 'm0')) assert.deepEqual(swap.slots[k], next.slots[k])
  assert.notDeepEqual(swap.shopping.lines, next.shopping.lines)
  assert.equal(swap.days[0].meals[1], swap.days[1].meals[1])
  const modified = structuredClone(swap.slots)
  modified.m0.count++
  assert.notDeepEqual(inspect(modified, db, defaults).shopping.lines, swap.shopping.lines)
})

test('Одна закупка, без острого и исключённых продуктов', () => {
  const cfg = { trips: 1, heat: 0, excluded: ['banana', 'carrot'], allergens: ['dairy', 'gluten'] }
  const plan = make(cfg)
  assert.ok(!plan.error, plan.error)
  assert.equal(plan.shopping.trips, 1)
  for (const [key, slot] of Object.entries(plan.slots)) {
    const r = db.recipes[slot.id]
    assert.equal(r.heat, 0)
    for (const [p] of r.parts) {
      assert.ok(!cfg.excluded.includes(p.id) && !p.tags.some((t) => cfg.allergens.includes(t)))
      assert.ok(p.shelfLifeUnopened >= Number(key[1]) + 1)
      assert.notEqual(p.storageType, 'freezer')
    }
  }
})

test('Срок сырого мяса и вторая закупка', () => {
  const chicken = db.products.chicken
  assert.equal(purchaseDay(chicken, 1, 1), 0)
  assert.equal(purchaseDay(chicken, 3, 1), -1)
  assert.equal(purchaseDay(chicken, 3, 2), 3)
  assert.equal(purchaseDay(chicken, 5, 2), -1)
  const r = db.pools.m.find((m) => m.protein === 'chicken')
  assert.equal(allowed(r, 4, defaults), false)
})

test('Работа с одной единицей техники, сытные порции', () => {
  for (const tool of defaults.equipment) {
    const plan = make({ equipment: [tool], hearty: true })
    assert.ok(!plan.error, plan.error)
    assert.ok(plan.days.every((d) => d.equipment.every((e) => e === tool)))
    assert.equal(plan.slots.m0.count, 2)
  }
})

test('Невыполнимые ограничения не обходятся', () => {
  assert.match(make({ fridge: 1 }).error, /холодильнике/)
  assert.match(make({ equipment: [] }).error, /технику/)
  assert.ok(make({ minutes: 10 }).error)
  const plan = make()
  plan.slots.m0.pinned = true
  const excluded = [db.recipes[plan.slots.m0.id].protein]
  assert.match(make({ excluded }, plan.slots).error, /Закреплённое/)
})

function simulate(days, cfg = {}) {
  const item = db.products.milk
  const recipes = {},
    slots = {}
  for (const key of keys) {
    const amount = key[0] === 'b' && days[Number(key[1]) + 1]
    recipes[key] = { parts: amount ? [[item, amount]] : [] }
    slots[key] = { id: key, count: 1 }
  }
  return shoppingList(slots, { recipes }, { ...defaults, ...cfg }, {})
}

test('Вскрытие, использование остатков, округление, цена, запас и копирование', () => {
  const shared = simulate({ 1: 250, 2: 200 })
  assert.equal(shared.lines[0].count, 1)
  assert.equal(shared.remaining[0].amount, 50)
  assert.equal(shared.peak, 550)
  assert.ok(shared.reuse > 0)
  const expired = simulate({ 1: 250, 5: 200 })
  assert.equal(expired.lines[0].count, 2)
  assert.equal(expired.peak, 1100)
  const stocked = simulate({ 1: 300, 2: 400 }, { stock: { milk: 200 }, prices: { milk: 42 } })
  assert.equal(stocked.cost, 42)
  assert.equal(stocked.lines[0].needed, 500)
  assert.match(copyText(stocked), /☐ Молоко — 1 × 500 мл/)
  assert.match(copyText(stocked, ['0-milk']), /☑ Молоко/)
  assert.equal(simulate({ 1: 250 }, { stock: { milk: 250 } }).lines.length, 0)
})

test('Недели корректно переходят через границу года', () => {
  assert.equal(shiftDay('2026-12-28', 7), '2027-01-04')
  assert.equal(shiftDay('2027-01-04', -7), '2026-12-28')
})
