import { dayInTyumen, storeId, validDate, median, rubles } from './prices.js'

const normalize = (str) =>
  String(str || '')
    .toLowerCase()
    .replaceAll('ё', 'е')
    .replace(/[^а-яa-z0-9]+/g, ' ')
    .trim()
const number = (v) => Number(String(v).replace(',', '.').replace(/\s/g, ''))
const matches = {
  buck: /греч(к|нев)/,
  rice: /^рис( |$)/,
  pasta: /макарон|спагетти|пенне|вермишель/,
  oats: /геркулес|овсян.*хлоп|хлоп.*овсян/,
  flour: /мука пшен/,
  milk: /^молоко( |$)/,
  egg: /^яйц[ао] /,
  cheese: /^сыр (российск|гауда|тильзит|полутверд|голланд|тверд)/,
  curd: /^творог /,
  kefir: /^кефир /,
  yogurt: /йогурт.*(натурал|без добавок)/,
  potato: /картофел/,
  carrot: /^морков/,
  onion: /лук репч|лук репка/,
  garlic: /^чеснок/,
  tomato: /^томат[ы ]|^помидор/,
  bell: /перец (сладк|болгар)/,
  cabbage: /капуст.*белокочан/,
  cucumber: /^огур/,
  banana: /^банан/,
  orange: /^мандарин/,
  apple: /^яблок/,
  pear: /^груш/,
  bread: /^хлеб /,
  crisp: /^хлебцы/,
  wrap: /лаваш/,
  oil: /масло подсолн|подсолнечн.*масло/,
  sugar: /^сахар /,
  paste: /томатн.*паст/,
  lentil: /чечевиц.*красн|красн.*чечевиц/,
  chicken: /филе.*грудк|грудк.*филе|филе курин/,
  thigh: /филе.*бедр|бедр.*филе/,
  drum: /голен.*курин/,
  mince: /фарш.*говяж/,
  walnut: /орех.*грецк|грецк.*орех/,
  spread: /арахис.*паст/,
  soy: /соус соев|соев.*соус/,
  mushroom: /шампиньон/,
}
export function identify(label, db) {
  const name = normalize(label)
  const exact = db.items.find((item) => normalize(item.name) === name)
  if (exact) return exact.id
  if (
    /конфет|пюре|напиток|сок |чипсы|пельмен|салат|пирог|морожен|печенье|маринов|шоколад|консерв|сгущен/.test(
      name,
    )
  )
    return ''
  const guesses = Object.keys(matches).filter((id) => matches[id].test(name))
  return guesses.length === 1 ? guesses[0] : ''
}

const units = {
  г: 'г',
  гр: 'г',
  g: 'г',
  кг: 'г',
  kg: 'г',
  мл: 'мл',
  ml: 'мл',
  л: 'мл',
  l: 'мл',
  шт: 'шт.',
  pcs: 'шт.',
  pc: 'шт.',
}
function measure(value, unit) {
  const code = normalize(unit)
  if (!units[code] || !(number(value) > 0)) return null
  return { size: number(value) * (['кг', 'kg', 'л', 'l'].includes(code) ? 1000 : 1), unit: units[code] }
}
function pack(label) {
  const m = String(label)
    .toLowerCase()
    .match(/(\d+(?:[.,]\d+)?)\s*(кг|гр|г|мл|л|шт|kg|ml|pcs|g|l)(?![а-яa-z])/)
  return m && measure(m[1], m[2])
}
export function normalized(item, paid, size, unit) {
  if (!item || !Number.isFinite(paid) || !Number.isFinite(size) || size <= 0 || paid <= 0) return null
  const factor = item.unit === unit ? 1 : unit === 'г' && item.unit === 'шт.' ? item.gramsEach : 0
  if (!factor) return null
  const price = rubles((paid * item.packageSize * factor) / size)
  return price > 0 && price <= 1000000 ? price : null
}
function dateIn(value) {
  if (typeof value === 'number')
    return new Intl.DateTimeFormat('sv-SE', { timeZone: 'Asia/Yekaterinburg' }).format(
      new Date(value < 1e12 ? value * 1000 : value),
    )
  return String(value || '').slice(0, 10)
}

function receipt(data, db) {
  const r = data?.ticket?.document?.receipt ?? data?.document?.receipt ?? data?.receipt ?? data
  if (!Array.isArray(r?.items) || r.items.length > 300 || (r.operationType != null && +r.operationType !== 1))
    throw new Error('Нужен один чек покупки с массивом items.')
  const rows = []
  for (const item of r.items) {
    if (typeof item?.name !== 'string') continue
    const name = item.name.slice(0, 180),
      qty = number(item.quantity ?? 1)
    if (!(qty > 0)) continue
    const paid = rubles((item.sum != null ? number(item.sum) / qty : number(item.price)) / 100)
    if (!Number.isFinite(paid) || paid <= 0) continue
    const id = identify(name, db)
    const code = String(item.measureType ?? item.measurementUnit ?? '')
    const weight = { 10: 'г', 11: 'кг', 40: 'мл', 41: 'л' }[code] || code
    let amount = measure(1, weight)
    if (!amount && !Number.isInteger(qty) && !code) amount = measure(1, 'кг')
    if (!amount || amount.unit === 'шт.') amount = pack(name) || amount
    rows.push({ name, id, paid, size: amount?.size || 0, unit: amount?.unit || db.products[id]?.unit || 'г' })
  }
  const date = dateIn(r.dateTime)
  return {
    rows,
    store: storeId([r.user, r.retailPlace].join(' ')),
    date: validDate(date) ? date : dayInTyumen(),
    source: 'receipt',
  }
}

function written(text, db) {
  const rows = []
  for (const line of text.trim().split(/\r?\n/)) {
    const parts = line
      .replace(/[₽\s]+$/, '')
      .split(/[;\t]/)
      .map((s) => s.trim())
    const m =
      parts.length === 4
        ? parts
        : line
            .match(
              /^(.+?)\s+(\d+(?:[.,]\d+)?)\s*(кг|гр|г|мл|л|шт\.?)\s*(?:[-=:—–]\s*|\s+)(\d+(?:[.,]\d+)?)\s*(?:₽|руб\.?)?\s*$/i,
            )
            ?.slice(1)
    if (!m) continue
    const [name, value, unit, price] = m,
      amount = measure(value, unit)
    if (name && amount && number(price) > 0 && Number.isFinite(number(price)))
      rows.push({ name: name.slice(0, 180), id: identify(name, db), paid: number(price), ...amount })
  }
  if (rows.length > 300) throw new Error('Импортируйте до 300 строк за один раз.')
  return { rows, date: dayInTyumen(), store: 'other', source: 'entry' }
}

export function parseInput(text, db) {
  text = text.trim()
  if (!text) throw new Error('Добавьте файл или вставьте текст.')
  let parsed
  if (/^[{\[]/.test(text)) {
    let json
    try {
      json = JSON.parse(text)
    } catch {
      throw new Error('Некорректный JSON. Проверьте файл.')
    }
    if (Array.isArray(json) && json.length === 1) json = json[0]
    if (json?.products && json?.prices) return catalog(json, db)
    parsed = receipt(json, db)
  } else parsed = written(text, db)
  if (!parsed.rows.length) throw new Error('Нет подходящих строк. Проверьте формат и сумму покупки.')
  return parsed
}

function catalog(data, db) {
  if (!['тюмень', 'tyumen', 'tumen'].includes(normalize(data.city)))
    throw new Error('Нужна выгрузка именно для Тюмени.')
  if (data.currency && !['RUB', 'RUR', '₽'].includes(data.currency)) throw new Error('Нужны цены в рублях.')
  if (!Array.isArray(data.prices) || !Array.isArray(data.products))
    throw new Error('Неизвестный формат выгрузки.')
  const shops = new Map((data.stores || []).map((s) => [String(s.id), storeId(s.chain)]))
  const products = new Map()
  for (const p of data.products) {
    const id = identify(p.name, db)
    if (!id) continue
    const amount = measure(p.pack_value, p.pack_unit) || pack(p.name)
    if (amount) products.set(String(p.id), { id, ...amount })
  }
  const latest = new Map()
  const today = dayInTyumen()
  for (const q of data.prices) {
    const p = products.get(String(q.product_id))
    if (!p) continue
    const city = q.median ?? q.price_median ?? q.median_price
    const store = city != null || q.store_id == null ? 'city' : shops.get(String(q.store_id))
    if (!store || store === 'other') continue
    const date = dateIn(q.date || data.generated_at)
    if (!validDate(date) || date > today) continue
    const price = normalized(db.products[p.id], number(city ?? q.price), p.size, p.unit)
    if (!price) continue
    const key = p.id + '-' + store
    if (!latest.has(key) || latest.get(key).date < date)
      latest.set(key, { id: p.id, store, date, values: [] })
    if (latest.get(key).date === date) latest.get(key).values.push(price)
  }
  const rows = [...latest.values()].map(({ values, ...row }) => ({
    ...row,
    price: median(values),
    source: 'feed',
  }))
  if (!rows.length) throw new Error('В выгрузке нет распознанных товаров с подходящей фасовкой.')
  return { source: 'feed', rows }
}

export async function readImport(file) {
  if (file.size > 24 * 1024 * 1024) throw new Error('Файл больше 24 МБ.')
  const header = new Uint8Array(await file.slice(0, 2).arrayBuffer())
  if (header[0] !== 31 || header[1] !== 139) return file.text()
  if (!globalThis.DecompressionStream) throw new Error('Распакуйте архив и выберите JSON.')
  const reader = file.stream().pipeThrough(new DecompressionStream('gzip')).getReader()
  const chunks = []
  let total = 0
  for (;;) {
    const { value, done } = await reader.read()
    if (done) break
    total += value.length
    if (total > 80 * 1024 * 1024) {
      await reader.cancel()
      throw new Error('Слишком большая выгрузка.')
    }
    chunks.push(value)
  }
  return new Blob(chunks).text()
}
