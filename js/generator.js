import { keys, keysFor } from './recipes.js'
import { allowed, inspect, heatingMinutes } from './constraints.js'
import { score } from './scoring.js'

const mainKeys = ['m0', 'm2', 'm4', 'm6']
const order = [...mainKeys, ...keys.filter((k) => k[0] !== 'm')]
const kind = (r) => r.template || r.id
const identity = (slots) => keys.map((k) => slots[k]?.id).join('|')

function prepare(db, cfg, previous, replace) {
  const pools = {}
  for (const key of order) {
    const old = previous[key]
    const fixed = old && (replace ? key !== replace : old.pinned)
    const source = fixed ? [db.recipes[old.id]] : db.pools[key[0]]
    pools[key] = source.filter(
      (r) => r && allowed(r, Number(key[1]), cfg) && (key !== replace || r.name !== db.recipes[old.id].name),
    )
    if (!pools[key].length) {
      if (fixed)
        return {
          error:
            'Закреплённое блюдо «' +
            db.recipes[old.id]?.name +
            '» не подходит. Снимите закрепление или измените настройки.',
        }
      const meal = { m: 'основного блюда', b: 'завтрака', s: 'перекуса' }[key[0]]
      return { error: 'Нет подходящего ' + meal + '. Проверьте технику, время, исключения и число закупок.' }
    }
  }
  return pools
}

function sample(cfg, previous, pools, random) {
  const slots = {},
    counts = new Map(),
    photos = new Set(),
    recent = new Set(),
    families = new Set()
  const profiles = new Set()
  const reserved = order.filter((k) => pools[k].length === 1)
  for (const k of reserved) {
    const r = pools[k][0]
    counts.set(kind(r), (counts.get(kind(r)) || 0) + 1)
    photos.add(r.photo)
    if (r.family) families.add(r.family)
    if (r.flavor) profiles.add(r.flavor)
  }
  const time = Array(7).fill(cfg.minutes)
  for (let day = 0; day < 7; day++) {
    if (day % 2) time[day] -= heatingMinutes(cfg)
    for (const k of keysFor(day)) {
      if (k[0] !== 'm' || !(day % 2)) time[day] -= pools[k].min
    }
  }
  for (const k of order) {
    const day = Number(k[1]),
      pool = pools[k]
    const limit = time[day] + pool.min
    let best = null,
      high = -Infinity
    const trials = pool.length === 1 ? 1 : k[0] === 'm' ? 20 : 10
    for (let i = 0; i < trials; i++) {
      const r = pool[Math.floor(random() * pool.length)]
      if (r.total > limit || (pool.length > 1 && counts.get(kind(r)) >= cfg.repeat)) continue
      let appeal = random()
      if (photos.has(r.photo)) appeal -= 1
      if (r.family && families.has(r.family)) appeal -= 0.65
      if (r.flavor && profiles.has(r.flavor)) appeal -= 0.6
      if (r.family) appeal -= Math.abs(r.heat - cfg.heat) * 0.11
      for (const [item] of r.parts) {
        if (recent.has(item.id) && item.shelfLifeOpened <= 7) appeal += 0.13
        if (cfg.favorites.includes(item.id)) appeal += 0.32
        if (cfg.stock[item.id]) appeal += 0.09
      }
      if (appeal > high) {
        high = appeal
        best = r
      }
    }
    if (!best) return null
    if (pool.length !== 1) counts.set(kind(best), (counts.get(kind(best)) || 0) + 1)
    if (best.family) families.add(best.family)
    if (best.flavor) profiles.add(best.flavor)
    for (const [p] of best.parts) recent.add(p.id)
    photos.add(best.photo)
    time[day] = limit - best.total
    slots[k] = {
      id: best.id,
      pinned: !!previous[k]?.pinned,
      count: previous[k]?.count ?? (cfg.hearty && k[0] === 'm' ? 2 : 1),
    }
  }
  return slots
}

export function generate(db, cfg, previous = {}, replace = null, random = Math.random) {
  if (replace && previous[replace]?.pinned) return { error: 'Сначала снимите закрепление.' }
  if (!replace && order.every((k) => previous[k]?.pinned))
    return { error: 'Все блюда закреплены. Снимите хотя бы одно закрепление.' }
  const pools = prepare(db, cfg, previous, replace)
  if (pools.error) return pools
  for (const pool of Object.values(pools)) pool.min = Math.min(...pool.map((r) => r.total))
  for (let d = 0; d < 7; d++) {
    const [b, m, s] = keysFor(d)
    if (pools[b].min + (d % 2 ? heatingMinutes(cfg) : pools[m].min) + pools[s].min > cfg.minutes) {
      return {
        error: 'Недостаточно времени на кухне. Увеличьте лимит минут в день или разрешите другую технику.',
      }
    }
  }
  const seen = new Set([identity(previous)])
  const top = []
  let reason = 'Не удалось собрать неделю. Разрешите повторы, расширьте набор продуктов или увеличьте время.'
  let evaluated = 0
  const failures = new Map()
  function evaluate(slots) {
    const id = identity(slots)
    if (seen.has(id)) return
    seen.add(id)
    const plan = inspect(slots, db, cfg)
    if (plan.error) {
      const n = (failures.get(plan.error) || 0) + 1
      failures.set(plan.error, n)
      if (n > (failures.get(reason) || 0)) reason = plan.error
      return
    }
    evaluated++
    plan.score = score(plan, cfg)
    if (top.length < 6 || plan.score > top.at(-1).score) {
      top.push(plan)
      top.sort((a, b) => b.score - a.score)
      if (top.length > 6) top.pop()
    }
  }
  const variable = order.filter((k) => pools[k].length > 1)
  if (replace || (variable.length === 1 && keys.every((k) => previous[k]))) {
    const key = replace || variable[0]
    for (const r of pools[key]) evaluate({ ...previous, [key]: { ...previous[key], id: r.id } })
  } else {
    for (let attempt = 0; attempt < 1600 && evaluated < 220; attempt++) {
      const slots = sample(cfg, previous, pools, random)
      if (slots) evaluate(slots)
    }
  }
  if (!top.length) return { error: reason }
  return { ...top[Math.floor(random() * top.length)], evaluated }
}
