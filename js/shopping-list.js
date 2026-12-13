import { keys, portions } from './recipes.js'

export const priceOf = (item, settings, trip = 0) =>
  settings.tables?.[trip]?.[item.id]?.selected.price ?? settings.prices[item.id] ?? item.packagePrice
export const round = (n) => Math.round(n * 100) / 100
export const money = (n) => round(n).toLocaleString('ru-RU') + ' ₽'
export const quantity = (item, n) => round(n).toLocaleString('ru-RU') + ' ' + item.unit

// Day 0 is the preceding Sunday. The second shop is before Wednesday's meals.
export function purchaseDay(item, day, trips) {
  if (day <= item.shelfLifeUnopened) return 0
  if (trips === 2 && day >= 3 && day - 3 <= item.shelfLifeUnopened) return 3
  return -1
}

export function shoppingList(slots, db, settings, cooked) {
  const needs = new Map()
  for (const key of keys) {
    const slot = slots[key]
    for (const [item, amount] of db.recipes[slot.id].parts) {
      if (!needs.has(item)) needs.set(item, new Float64Array(8))
      needs.get(item)[Number(key[1]) + 1] += amount * portions(key, slot)
    }
  }

  let cost = 0,
    waste = 0,
    reused = 0,
    uses = 0,
    leftovers = 0
  const lines = [],
    remaining = []
  // Two snapshots per day: before cooking (including new groceries) and after.
  const fridge = new Float64Array(16)
  for (let day = 1; day <= 7; day++) {
    fridge[day * 2] += cooked[day - 1] || 0
    fridge[day * 2 + 1] += cooked[day] || 0
  }

  for (const [item, amounts] of needs) {
    const size = item.packageSize,
      price = priceOf(item, settings)
    const stock = settings.stock[item.id] || 0
    const packs = [0, 0],
      used = [0, 0]
    let home = stock,
      open = 0,
      until = -1,
      bought = -1,
      fromHome = false
    const fresh = Math.min(item.shelfLifeUnopened, item.shelfLifeOpened) <= 7
    function remainder() {
      if (open <= 0.00001 || fromHome) return
      leftovers += open / size
      if (fresh) waste += open / size
      remaining.push({ item, amount: round(open), until })
    }
    for (let day = 1; day <= 7; day++) {
      let required = amounts[day]
      if (!required) continue
      uses++
      if (day > until) {
        remainder()
        open = 0
      }
      if (open > 0) reused++
      while (required > 0.00001) {
        if (open <= 0.00001) {
          fromHome = home > 0 && day <= item.shelfLifeUnopened
          if (fromHome) {
            open = Math.min(home, size)
            home -= open
            bought = 0
          } else {
            bought = purchaseDay(item, day, settings.trips)
            if (bought < 0)
              return {
                error: 'Не хватает срока хранения продукта «' + item.name + '». Разрешите вторую закупку.',
              }
            open = size
            packs[+!!bought]++
            cost += priceOf(item, settings, +!!bought)
          }
          until = Math.min(day + item.shelfLifeOpened, bought + item.shelfLifeUnopened)
          if (item.storageType === 'fridge') {
            for (let i = bought * 2; i <= day * 2; i++) fridge[i] += item.storageVolume
          }
        }
        const take = Math.min(required, open)
        if (!fromHome) used[+!!bought] += take
        required -= take
        open -= take
        if (open > 0.00001 && item.openedStorage === 'fridge') {
          // Keep the entire container through the next use, or until expiry.
          let end = Math.min(until, 7) * 2 + 1
          for (let next = day + 1; next <= until && next <= 7; next++) {
            if (amounts[next]) {
              end = next * 2
              break
            }
          }
          for (let i = day * 2 + 1; i <= end; i++) fridge[i] += item.storageVolume
        }
      }
    }
    remainder()
    packs.forEach((count, trip) => {
      if (count)
        lines.push({
          item,
          trip,
          count,
          needed: round(used[trip]),
          cost: round(count * priceOf(item, settings, trip)),
          quote: settings.tables?.[trip]?.[item.id]?.selected,
        })
    })
  }
  const peak = Math.max(...fridge)
  if (peak > settings.fridge * 1000)
    return { error: 'Недостаточно места в холодильнике. Увеличьте доступный объём или уменьшите порции.' }
  return {
    cost: round(cost),
    lines,
    peak,
    trips: new Set(lines.map((l) => l.trip)).size,
    unique: needs.size,
    reuse: reused / uses,
    waste,
    leftovers,
    remaining,
  }
}

export const tripNames = ['Воскресенье · основная закупка', 'Среда · дополнительная закупка']
export const lineKey = (line) => line.trip + '-' + line.item.id
export function groups(list) {
  return [0, 1]
    .map((trip) => {
      const categories = new Map()
      let total = 0
      for (const line of list.lines.filter((l) => l.trip === trip)) {
        if (!categories.has(line.item.category)) categories.set(line.item.category, [])
        categories.get(line.item.category).push(line)
        total += line.cost
      }
      for (const category of categories.values())
        category.sort((a, b) => a.item.name.localeCompare(b.item.name, 'ru'))
      return { title: tripNames[trip], categories, total }
    })
    .filter((g) => g.categories.size)
}

export function copyText(list, checked = [], location = '') {
  const rows = ['ЗАКУПКА НА НЕДЕЛЮ · ' + money(list.cost)]
  if (location) rows.push(location)
  for (const group of groups(list)) {
    rows.push('', group.title + ' · ' + money(group.total))
    for (const [category, lines] of group.categories) {
      rows.push('', category)
      for (const line of lines) {
        rows.push(
          (checked.includes(lineKey(line)) ? '☑ ' : '☐ ') +
            line.item.name +
            ' — ' +
            line.count +
            ' × ' +
            quantity(line.item, line.item.packageSize) +
            ' · ' +
            money(line.cost) +
            (line.quote?.source === 'promo'
              ? ' · акция до ' + line.quote.until.split('-').reverse().join('.')
              : ''),
        )
      }
    }
  }
  if (!list.lines.length) rows.push('Всё есть дома')
  return rows.join('\n')
}
