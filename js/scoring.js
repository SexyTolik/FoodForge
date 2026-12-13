const clamp = (x) => Math.max(0, Math.min(1, x))

export function score(plan, cfg) {
  const { shopping: s, variety: v } = plan
  const cost = s.cost / cfg.budget
  const main = plan.days.filter((day) => !day.reheat).map((day) => day.meals[1])
  const heat = main.reduce((sum, r) => sum + Math.abs(r.heat - cfg.heat), 0)
  const favorites = new Set(plan.days.flatMap((d) => d.meals.flatMap((r) => Object.keys(r.ingredients))))
  const liked = cfg.favorites.filter((id) => favorites.has(id)).length
  const taste = 1 - heat / 12
  const criteria = {
    price: 1 / (1 + cost + 2 * Math.max(cost - 1, 0)),
    reuse: 0.6 * s.reuse + 0.4 * clamp(1 - s.unique / 50),
    time: 0.8 * clamp(1 - plan.active / (7 * cfg.minutes)) + 0.2 * clamp(1 - plan.dishes / 25),
    waste: 1 / (1 + s.waste / 4),
    variety:
      (v.bases / 4 +
        v.proteins / 4 +
        clamp(v.fruits / 4) +
        clamp(v.vegetables / 7) +
        clamp(v.breakfasts / 5) +
        v.recipes / 18) /
      6,
    preferences: cfg.favorites.length ? (taste + liked / cfg.favorites.length) / 2 : taste,
  }
  plan.criteria = criteria
  return (
    0.3 * criteria.price +
    0.2 * criteria.reuse +
    0.15 * criteria.time +
    0.15 * criteria.waste +
    0.1 * criteria.variety +
    0.1 * criteria.preferences
  )
}
