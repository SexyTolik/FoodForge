// All observations are normalized to the ingredient's reference package.
export const stores = { magnit: 'Магнит', five: 'Пятёрочка', monetka: 'Монетка', chizhik: 'Чижик' }
export const markets = { city: 'Тюмень', ...stores, other: 'Другой магазин' }
export const dayInTyumen = () =>
  new Intl.DateTimeFormat('sv-SE', { timeZone: 'Asia/Yekaterinburg' }).format(new Date())
export const shortDate = (iso) => iso.split('-').reverse().join('.')
export const rubles = (n) => Math.round(n * 100) / 100
export const validDate = (iso) =>
  /^\d{4}-\d{2}-\d{2}$/.test(iso) &&
  !Number.isNaN(Date.parse(iso)) &&
  new Date(iso).toISOString().startsWith(iso)
export function median(values) {
  const sorted = [...values].sort((a, b) => a - b)
  const i = Math.floor(sorted.length / 2)
  return sorted.length % 2 ? sorted[i] : rubles((sorted[i - 1] + sorted[i]) / 2)
}

export function storeId(name = '') {
  const s = String(name).toLowerCase().replaceAll('ё', 'е')
  if (/магнит|тандер|magnit/.test(s)) return 'magnit'
  if (/пятероч|агроторг|5ka/.test(s)) return 'five'
  if (/монетк|монеточ|рм-групп/.test(s)) return 'monetka'
  if (/чижик/.test(s)) return 'chizhik'
  return 'other'
}

export function localPrices(data, db) {
  const result = {}
  for (const [id, row] of Object.entries(data)) {
    const item = db.products[id]
    for (const [store, value] of Object.entries(row.rates)) {
      result[store] ??= {}
      result[store][id] = {
        source: 'snapshot',
        store,
        date: row.date,
        price: rubles((value * item.packageSize * (item.gramsEach || 1)) / row.per),
        url: row.url,
      }
    }
  }
  return result
}

export function priceLabel(q) {
  if (q.source === 'base') return 'Оценка из базы'
  if (q.source === 'manual') return 'Моя цена'
  if (q.source === 'promo') return markets[q.store] + ' · акция до ' + shortDate(q.until)
  const what = {
    snapshot: 'Шопоклик',
    feed: 'Шопоклик',
    receipt: 'чек',
    entry: 'моя запись',
    average: 'медиана',
  }[q.source]
  const dates =
    q.last && q.date !== q.last
      ? shortDate(q.date).slice(0, 5) + ' – ' + shortDate(q.last)
      : shortDate(q.date)
  return [markets[q.store], what, dates].join(' · ')
}

// Quote the two actual shopping dates independently, including time-limited offers.
export function priceContext(cfg, db, week) {
  const dates = [-1, 2].map((n) => new Date(Date.parse(week) + 86400000 * n).toISOString().slice(0, 10))
  const market = cfg.market || 'city'
  const tables = dates.map((date) => {
    const table = {}
    for (const p of db.items) {
      const id = p.id
      const direct = {},
        regular = {}
      for (const store of Object.keys(markets)) {
        const observed = cfg.observations?.[store]?.[id]
        const baseline = db.local?.[store]?.[id]
        let quote = !observed || (baseline && baseline.date > observed.date) ? baseline : observed
        if (quote) regular[store] = quote
        const promo = cfg.promos?.[store]?.[id]
        if (promo && promo.date <= date && date <= promo.until) quote = promo
        if (quote) direct[store] = quote
      }
      const manual = cfg.prices[id]
      const fallback = { price: manual ?? p.packagePrice, source: manual == null ? 'base' : 'manual' }
      const entries = Object.values(regular).filter((q) => q.store !== 'city')
      let city = direct.city
      if (entries.length && (!city || entries.some((q) => q.date > city.date))) {
        city =
          entries.length === 1
            ? entries[0]
            : {
                price: median(entries.map((q) => q.price)),
                source: 'average',
                store: 'city',
                date: entries.map((q) => q.date).sort()[0],
                last: entries
                  .map((q) => q.date)
                  .sort()
                  .at(-1),
              }
      }
      const standard = manual != null ? fallback : city || fallback
      const options = { city: standard }
      for (const store of [...Object.keys(stores), 'other']) options[store] = direct[store] || standard
      table[id] = { direct, regular, options, selected: options[market] || standard }
    }
    return table
  })
  return { ...cfg, market, tables, dates }
}

export function comparison(list, context) {
  const ids = new Set(list.lines.map((l) => l.item.id))
  const results = []
  for (const [id, name] of Object.entries(markets)) {
    let total = 0
    const known = new Set(ids)
    for (const line of list.lines) {
      const row = context.tables[line.trip][line.item.id]
      const q = row.options[id]
      if (id === 'city' ? q.source === 'base' : !row.direct[id]) known.delete(line.item.id)
      total += q.price * line.count
    }
    if (id !== 'other' || known.size || context.market === id)
      results.push({ id, name, total: rubles(total), known: known.size, count: ids.size })
  }
  return results
}

export function record(cfg, rows) {
  let changed = 0
  for (const row of rows) {
    const { id, store, source, date, price, until } = row
    const promo = source === 'promo'
    if (
      !Object.hasOwn(markets, store) ||
      !validDate(date) ||
      !Number.isFinite(price) ||
      price <= 0 ||
      price > 1000000 ||
      !['receipt', 'entry', 'promo', 'feed'].includes(source) ||
      (promo && (!validDate(until) || until < date))
    )
      continue
    const all = promo ? (cfg.promos ??= {}) : (cfg.observations ??= {})
    const book = (all[store] ??= {})
    if (book[id]?.date > date || (book[id]?.date === date && source === 'feed' && book[id].source !== 'feed'))
      continue
    book[id] = { store, source, date, price: rubles(price), ...(promo ? { until } : {}) }
    changed++
  }
  return changed
}

// Compare only products quoted in all four chains. No fallback values here.
export function commonBasket(list, context) {
  const sums = Object.keys(stores).map((id) => ({ id, total: 0 }))
  const items = new Map()
  const missing = new Set(
    list.lines
      .filter((l) => sums.some((s) => !context.tables[l.trip][l.item.id].direct[s.id]))
      .map((l) => l.item.id),
  )
  for (const l of list.lines) {
    const row = context.tables[l.trip][l.item.id]
    if (missing.has(l.item.id)) continue
    for (const s of sums) s.total += row.direct[s.id].price * l.count
    items.set(l.item.id, l.item.name)
  }
  for (const s of sums) s.total = rubles(s.total)
  return { items: [...items.values()], sums: sums.sort((a, b) => a.total - b.total) }
}
