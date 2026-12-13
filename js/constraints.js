import { keys, keysFor, times, tools } from './recipes.js'
import { purchaseDay, shoppingList } from './shopping-list.js'

export const defaults = {
  minutes: 60,
  budget: 3000,
  heat: 2,
  repeat: 1,
  trips: 2,
  fridge: 12,
  hearty: false,
  equipment: Object.keys(tools),
  excluded: [],
  allergens: [],
  favorites: [],
  prices: {},
  stock: {},
}

export function allowed(r, day, cfg) {
  return (
    r.total <= cfg.minutes &&
    (cfg.heat !== 0 || !r.heat) &&
    r.equipment.every((tool) => cfg.equipment.includes(tool)) &&
    !cfg.allergens.some((tag) => r.tags.has(tag)) &&
    r.parts.every(
      ([item]) =>
        item.storageType !== 'freezer' &&
        !cfg.excluded.includes(item.id) &&
        purchaseDay(item, day + 1, cfg.trips) >= 0,
    )
  )
}

export function heatingMinutes(cfg) {
  return cfg.equipment.some((e) => e !== 'oven') ? 8 : 20
}

export function inspect(slots, db, cfg) {
  const bases = new Set(),
    proteins = new Set(),
    fruits = new Set(),
    veg = new Set()
  const counts = new Map(),
    categories = new Set(),
    names = new Map(),
    flavors = new Set()
  const cooked = {},
    days = []
  let active = 0,
    total = 0,
    dishes = 0
  for (const key of keys) {
    const slot = slots[key],
      recipe = db.recipes[slot?.id]
    if (
      !recipe ||
      !db.pools[key[0]].includes(recipe) ||
      !Number.isSafeInteger(slot.count) ||
      slot.count < 1 ||
      !allowed(recipe, Number(key[1]), cfg)
    ) {
      return {
        error: 'Одно из блюд несовместимо с настройками. Проверьте технику, исключения и закрепления.',
      }
    }
    const kind = recipe.template || recipe.id
    counts.set(kind, (counts.get(kind) || 0) + 1)
    if (counts.get(kind) > cfg.repeat) return { error: 'Превышено допустимое число повторов.' }
    if (key[0] === 'm') {
      names.set(recipe.name, (names.get(recipe.name) || 0) + 1)
      if (names.get(recipe.name) > cfg.repeat) return { error: 'Слишком часто повторяется одно блюдо.' }
      flavors.add(recipe.flavor)
      proteins.add(recipe.family)
      bases.add(recipe.baseId)
      // Only the following day's servings occupy a container overnight.
      if (times(key) === 2) {
        const mass = recipe.parts.reduce((sum, [p, n]) => sum + (p.unit === 'шт.' ? 60 : 1) * n, 0)
        cooked[Number(key[1]) + 1] = Math.max(650, mass * 1.4 + (recipe.water || 0)) * slot.count
      }
    }
    if (key[0] === 'b') categories.add(recipe.category)
    for (const [p] of recipe.parts) {
      if (p.tags.includes('fruit')) fruits.add(p.id)
      if (p.tags.includes('vegetable') && !['garlic', 'onion', 'paste'].includes(p.id)) veg.add(p.id)
    }
  }
  if (
    flavors.size < 2 ||
    proteins.size < 3 ||
    bases.size < 3 ||
    veg.size < 3 ||
    fruits.size < 2 ||
    categories.size < 2
  ) {
    return { error: 'Недостаточно разнообразия. Разрешите больше источников белка, круп, овощей и фруктов.' }
  }
  for (let day = 0; day < 7; day++) {
    const meals = keysFor(day).map((k) => db.recipes[slots[k].id])
    const [b, m, s] = meals,
      reheat = !!(day % 2)
    if (b.photo === s.photo) return { error: 'Выберите другой перекус, чтобы он отличался от завтрака.' }
    const mins = b.total + (reheat ? heatingMinutes(cfg) : m.total) + s.total
    if (mins > cfg.minutes) return { error: 'Не хватает времени на кухне. Увеличьте лимит минут в день.' }
    const effort = b.active + (reheat ? 4 : m.active) + s.active
    const heater = cfg.equipment.find((e) => e !== 'oven') || 'oven'
    const equipment = [...new Set([...b.equipment, ...(reheat ? [heater] : m.equipment), ...s.equipment])]
    days.push({ meals, equipment, reheat, mins, effort })
    total += mins
    active += effort
    dishes += b.dishes + s.dishes + (reheat ? 1 : m.dishes)
  }
  const shopping = shoppingList(slots, db, cfg, cooked)
  if (shopping.error) return shopping
  return {
    slots,
    days,
    shopping,
    active,
    total,
    dishes,
    variety: {
      bases: bases.size,
      proteins: proteins.size,
      fruits: fruits.size,
      vegetables: veg.size,
      breakfasts: categories.size,
      recipes: counts.size,
    },
  }
}
