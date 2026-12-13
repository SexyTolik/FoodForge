export const files = ['ingredients', 'flavor-profiles', 'cooking-templates', 'breakfasts', 'snacks']
export const tools = { pan: 'Сковорода', pot: 'Кастрюля', oven: 'Духовка', multi: 'Мультиварка' }
export const allergens = {
  dairy: 'Молочные продукты',
  gluten: 'Глютен',
  eggs: 'Яйца',
  fish: 'Рыба',
  nuts: 'Орехи',
  peanuts: 'Арахис',
  soy: 'Соя',
  sesame: 'Кунжут',
  mustard: 'Горчица',
  legume: 'Бобовые',
}
const allows = (list, value) => list.includes('*') || list.includes(value)

function combine(...parts) {
  const sums = {}
  for (const part of parts) {
    for (const [id, amount] of Object.entries(part)) sums[id] = (sums[id] || 0) + amount
  }
  return sums
}

export function buildDatabase([items, profiles, templates, breakfasts, snacks]) {
  const products = Object.fromEntries(items.map((item) => [item.id, item]))
  const mains = []
  for (const t of templates) {
    for (const [protein, grams] of Object.entries(t.proteins)) {
      for (const [v, veg] of t.vegetables.entries()) {
        for (const profile of profiles.filter((p) => t.profiles.includes(p.id))) {
          const ingredients = combine(t.base, { [protein]: grams }, veg, t.extras, profile.ingredients)
          if (
            !Object.keys(ingredients).every((id) => {
              const item = products[id]
              return allows(item.compatibleProfiles, profile.id) && allows(item.compatibleMethods, t.method)
            })
          )
            continue
          const title = t.names?.[profile.id] || t.title + ' ' + profile.suffix
          const sauce = Object.keys(profile.ingredients)
            .map((id) => products[id].name.toLowerCase())
            .join(', ')
          const family = products[protein].tags.find((tag) =>
            ['fish', 'poultry', 'meat', 'eggs', 'dairy'].includes(tag),
          )
          mains.push({
            ...t,
            id: [t.id, protein, v, profile.id].join('-'),
            template: t.id,
            name: title.replace('{with}', products[protein].with),
            ingredients,
            protein,
            family: family || protein,
            baseId: Object.keys(t.base)[0],
            heat: profile.heat,
            flavor: profile.name,
            steps: t.steps.map((step) => step.replace('{sauce}', sauce)),
          })
        }
      }
    }
  }
  breakfasts = structuredClone(breakfasts)
  snacks = structuredClone(snacks)
  const meals = [...mains, ...breakfasts, ...snacks]
  for (const recipe of meals) {
    recipe.parts = Object.entries(recipe.ingredients).map(([id, amount]) => [products[id], amount])
    recipe.dishes ??= recipe.equipment.length
    recipe.tags = new Set(recipe.parts.flatMap(([p]) => p.tags))
    if (recipe.tags.has('poultry') || recipe.tags.has('meat')) {
      recipe.steps.unshift('Для сырого мяса используйте отдельную доску.')
      recipe.steps.push(
        'Проверьте термометром температуру в центре — ' +
          (recipe.tags.has('poultry') ? 'не ниже 74 °C.' : 'не ниже 71 °C.'),
      )
    }
    if (recipe.tags.has('eggs'))
      recipe.steps.push('Полностью приготовьте белок и желток. Яичные смеси прогрейте в центре до 71 °C.')
  }
  return {
    products,
    items,
    pools: { m: mains, b: breakfasts, s: snacks },
    recipes: Object.fromEntries(meals.map((r) => [r.id, r])),
  }
}

export const times = (key) => (key[0] === 'm' && key !== 'm6' ? 2 : 1)
export const portions = (key, slot) => times(key) * slot.count
export const keysFor = (day) => ['b' + day, 'm' + (day - (day % 2)), 's' + day]
export const keys = [...new Set(Array.from({ length: 7 }, (_, i) => keysFor(i)).flat())]

export function instructions(recipe, n) {
  return recipe.steps.map((line) => line.replace('{water}', recipe.water * n))
}

export function storageInfo(recipe, batch = true) {
  if (!recipe.template)
    return 'Приготовьте перед подачей. Свежие овощи и фрукты вымойте, условия хранения продуктов сверяйте с упаковкой.'
  const rice = recipe.storage === 'rice'
  return (
    (batch
      ? 'Сразу отделите порцию на завтра в неглубокий контейнер. '
      : 'Рецепт на один день. Если осталась еда, разделите её по неглубоким контейнерам. ') +
    (rice
      ? 'Рис охладите и уберите в холодильник в течение часа. Используйте в течение 24 часов после приготовления. Если не успеваете, приготовьте свежую порцию вместо хранения.'
      : 'Охладите и уберите в холодильник в течение двух часов, в жару — за час. Съешьте на следующий день, максимум за 48 часов.') +
    ' Храните при 0–4 °C. Разогрейте только один раз до 74 °C по всей толщине, перемешивая. Время нагрева ориентировочное.'
  )
}
