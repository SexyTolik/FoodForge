import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { gzipSync } from 'node:zlib'
import { files, buildDatabase, keys } from '../js/recipes.js'
import { defaults } from '../js/constraints.js'
import { generate } from '../js/generator.js'
import { shoppingList, copyText } from '../js/shopping-list.js'
import {
  record,
  priceContext,
  comparison,
  commonBasket,
  localPrices,
  dayInTyumen,
  storeId,
  priceLabel,
} from '../js/prices.js'
import { normalized, parseInput, readImport } from '../js/imports.js'

const data = (name) => JSON.parse(readFileSync(new URL('../data/' + name + '.json', import.meta.url)))
const db = buildDatabase(files.map(data))
const region = data('tyumen')
db.local = localPrices(region, db)
const monday = '2026-12-14'
const cfg = () => structuredClone(defaults)

test('Все встроенные цены имеют источник, дату и верный пересчёт фасовки', () => {
  let count = 0
  for (const [id, row] of Object.entries(region)) {
    assert.ok(row.url.startsWith('https://tumen.shopoclick.ru/items/produkty/'))
    assert.ok(Number.isFinite(Date.parse(row.date)))
    for (const [key, price] of Object.entries(row.rates)) {
      count++
      assert.equal(
        db.local[key][id].price,
        normalized(
          db.products[id],
          price,
          row.per,
          id === 'egg' ? 'шт.' : id === 'milk' || id === 'kefir' || id === 'oil' ? 'мл' : 'г',
        ),
      )
    }
  }
  assert.equal(count, 62)
  assert.equal(db.local.magnit.banana.price, 19.72)
  const c = priceContext(cfg(), db, monday)
  assert.equal(c.tables[0].buck.selected.price, 97.5)
  assert.match(priceLabel(c.tables[0].rice.selected), /медиана/)
  assert.equal(c.tables[0].ginger.selected.source, 'base')
})

test('Одна и та же корзина по сетям, купленные дома продукты, акция только в воскресенье', () => {
  // A fresh milk with a shorter unopened shelf life needs both shops.
  const milk = { ...db.products.milk, shelfLifeUnopened: 2 }
  const recipes = {},
    slots = {}
  for (const key of keys) {
    recipes[key] = { parts: ['b0', 'b3'].includes(key) ? [[milk, 500]] : [] }
    slots[key] = { id: key, count: 1 }
  }
  const settings = cfg()
  settings.market = 'five'
  settings.stock.milk = 100
  record(settings, [
    { id: 'milk', price: 50, date: '2026-12-13', store: 'five', source: 'receipt' },
    { id: 'milk', price: 30, date: '2026-12-10', until: '2026-12-13', store: 'five', source: 'promo' },
  ])
  const one = priceContext(settings, db, monday)
  const shopDB = { recipes }
  const before = shoppingList(slots, shopDB, one, {})
  assert.deepEqual(one.dates, ['2026-12-13', '2026-12-16'])
  assert.deepEqual(
    before.lines.map((l) => l.needed),
    [400, 500],
  )
  assert.deepEqual(
    before.lines.map((l) => l.cost),
    [30, 50],
  )
  assert.equal(before.cost, 80)
  assert.match(copyText(before), /акция до 13.12.2026/)
  const totals = comparison(before, one)
  for (const entry of totals) {
    const c = priceContext({ ...settings, market: entry.id }, db, monday)
    assert.equal(entry.total, shoppingList(slots, shopDB, c, {}).cost)
  }
  assert.equal(totals.find((t) => t.id === 'chizhik').known, 0)
  assert.equal(priceContext(settings, db, '2026-12-21').tables[0].milk.selected.price, 50)
  assert.equal(one.tables[0].milk.options.city.price, one.tables[1].milk.options.city.price)
})

test('Ввод чека ФНС в копейках, несколько упаковок, вес, проверка даты, без сохранения реквизитов', () => {
  const input = {
    ticket: {
      document: {
        receipt: {
          user: 'АО Тандер',
          retailPlaceAddress: 'Секрет',
          dateTime: '2026-12-09T12:00:00',
          items: [
            { name: 'Молоко питьевое 900 мл', sum: 16200, quantity: 2 },
            { name: 'Картофель', measureType: 11, sum: 5000, quantity: 1.25 },
            { name: 'Яйцо куриное С1 10шт', sum: 12000, quantity: 1 },
            { name: 'Салат из картофеля', sum: 9000, quantity: 1 },
          ],
        },
      },
    },
  }
  const parsed = parseInput(JSON.stringify(input), db)
  assert.equal(parsed.store, 'magnit')
  assert.equal(parsed.date, '2026-12-09')
  assert.ok(!JSON.stringify(parsed).includes('Секрет'))
  assert.deepEqual(
    parsed.rows.map((r) => r.id),
    ['milk', 'potato', 'egg', ''],
  )
  assert.deepEqual(
    parsed.rows.slice(0, 3).map((r) => normalized(db.products[r.id], r.paid, r.size, r.unit)),
    [45, 20, 120],
  )
  assert.equal(storeId('Пятёрочка'), 'five')
  assert.equal(storeId('Монетка'), 'monetka')
  assert.equal(storeId('Чижик'), 'chizhik')
  assert.throws(() => parseInput('{"items":[],"operationType":2}', db))
})

test('Текст и CSV, локальные десятичные дроби и неподходящие единицы', () => {
  const { rows } = parseInput('Молоко 930 мл — 85,90\nРис;0,8;кг;130\nЯйца 10 шт — 115', db)
  assert.deepEqual(
    rows.map((r) => normalized(db.products[r.id], r.paid, r.size, r.unit)),
    [46.18, 130, 115],
  )
  assert.equal(normalized(db.products.egg, 300, 1000, 'г'), null)
  assert.throws(() => parseInput('сломанный файл', db))
})

test('Файл поставщика по городу, медиана по сети, отклонение другого города и обработка gzip', async () => {
  const data = {
    city: 'Тюмень',
    currency: 'RUB',
    generated_at: dayInTyumen(),
    stores: [{ id: 101, chain: 'Магнит' }],
    products: [
      { id: 1, name: 'Молоко питьевое', pack_unit: 'ml', pack_value: 1000 },
      { id: 2, name: 'Рис', pack_unit: 'g', pack_value: 800 },
    ],
    prices: [
      { product_id: 1, store_id: 101, price: 100 },
      { product_id: 1, store_id: 101, price: 120 },
      { product_id: 2, median: 130 },
    ],
  }
  const parsed = parseInput(await readImport(new Blob([gzipSync(JSON.stringify(data))])), db)
  assert.deepEqual(
    parsed.rows.map((r) => [r.store, r.id, r.price]),
    [
      ['magnit', 'milk', 55],
      ['city', 'rice', 130],
    ],
  )
  data.city = 'Новосибирск'
  assert.throws(() => parseInput(JSON.stringify(data), db), /Тюмени/)
})

test('Более старые цены и импорт в день покупки не перезаписывают чек', () => {
  const settings = cfg()
  const row = { store: 'five', id: 'rice', date: '2026-12-10', price: 117, source: 'receipt' }
  assert.equal(record(settings, [row]), 1)
  assert.equal(
    record(settings, [
      { ...row, date: '2026-12-09', price: 200 },
      { ...row, price: 120, source: 'feed' },
    ]),
    0,
  )
  assert.equal(settings.observations.five.rice.price, 117)
  settings.prices.rice = 111
  const table = priceContext(settings, db, monday).tables[0]
  assert.equal(table.rice.selected.price, 111)
  assert.equal(table.rice.options.five.price, 117)
})

test('При генерации используется та же цена, что и при сравнении сетей', () => {
  const c = priceContext({ ...defaults, market: 'monetka' }, db, monday)
  const plan = generate(db, c)
  assert.ok(plan.evaluated >= 200)
  assert.equal(comparison(plan.shopping, c).find((x) => x.id === 'monetka').total, plan.shopping.cost)
  for (const l of plan.shopping.lines) assert.equal(l.quote, c.tables[l.trip][l.item.id].selected)
})

test('Сравнение без оценок включает только позиции с полными данными', () => {
  const c = priceContext(cfg(), db, monday)
  const list = {
    lines: ['ginger', 'potato', 'milk'].map((id) => ({ item: db.products[id], trip: 0, count: 2 })),
  }
  const result = commonBasket(list, c)
  assert.deepEqual(result.items, ['Картофель'])
  assert.deepEqual(
    result.sums.map((s) => s.total),
    [47, 48, 49, 50],
  )
})
