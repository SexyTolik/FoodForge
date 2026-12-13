import { files, buildDatabase } from './recipes.js'
import { generate } from './generator.js'
import { inspect } from './constraints.js'
import { copyText } from './shopping-list.js'
import { restore, save, shiftDay } from './storage.js'
import * as ui from './ui.js'

import { priceContext, localPrices, dayInTyumen, markets, record } from './prices.js'
import { priceTools } from './price-ui.js'

const state = restore()
let pricing
const context = (cfg = state.settings) => priceContext(cfg, db, state.week)
const main = document.querySelector('#main')
const bar = document.querySelector('#bar')
const dialog = document.querySelector('#dialog')
const toast = document.querySelector('#toast')
let plan, db, current, timer, page, day
const android = document.documentElement.hasAttribute('data-android')
const native = android && window.Capacitor?.Plugins

function applyTheme() {
  document.documentElement.dataset.theme = state.theme
  native?.SystemBars?.setStyle({style: state.theme.toUpperCase()})
}
applyTheme()

function notify(message) {
  clearTimeout(timer)
  const parent = dialog.open ? dialog : document.body
  parent.append(toast)
  toast.textContent = message
  toast.classList.add('visible')
  timer = setTimeout(() => toast.classList.remove('visible'), 3200)
}
function persist() {
  if (!save(state)) notify('Браузер не смог сохранить изменения. Проверьте доступ к локальному хранилищу.')
}
function render() {
  page = ['#shop', '#products'].includes(location.hash) ? location.hash.slice(1) : 'menu'
  bar.innerHTML = ui.header(page, state.theme === 'dark')
  main.innerHTML =
    page === 'products' ? ui.products(context(), db) : ui.workspace(page, state, plan, context())
}
function show(html, keep = false) {
  const pos = keep ? dialog.scrollTop : 0
  document.body.append(toast)
  dialog.innerHTML = html
  if (!dialog.open) dialog.showModal()
  dialog.scrollTop = pos
}
function recipe(keep) {
  show(ui.recipeView(current, db, plan, day), keep)
}
function commit(result, preserveChecks = false) {
  plan = result
  const checked = preserveChecks ? state.weeks[state.week]?.checked || [] : []
  state.weeks[state.week] = { slots: plan.slots, checked }
  render()
  persist()
}
function openWeek() {
  const old = state.weeks[state.week]
  const restored = old && inspect(old.slots, db, context())
  if (restored && !restored.error) {
    plan = restored
    render()
    persist()
    return
  }
  const created = generate(db, context(), old?.slots)
  if (created.error) {
    plan = created
    render()
  } else commit(created)
}
function refresh(cfg = state.settings, single = null) {
  const old = structuredClone(plan?.slots || {})
  if (state.settings.hearty !== cfg.hearty) {
    for (const [k, v] of Object.entries(old)) if (k[0] === 'm') v.count = cfg.hearty ? 2 : 1
  }
  const result = generate(db, context(cfg), old, single)
  if (result.error) {
    notify(result.error)
    return
  }
  state.settings = cfg
  commit(result)
  if (single) {
    recipe()
    notify('Блюдо заменено, покупки пересчитаны')
  } else {
    dialog.close()
    notify('Меню на неделю готово')
  }
}
function editSlot(change, preserveChecks = false) {
  const slots = structuredClone(plan.slots)
  change(slots[current])
  const result = inspect(slots, db, context())
  if (result.error) {
    notify(result.error)
    return
  }
  commit(result, preserveChecks)
  recipe(true)
}
async function copy() {
  const text = copyText(
    plan.shopping,
    state.weeks[state.week].checked,
    'Тюмень · ' +
      (state.settings.market && state.settings.market !== 'city'
        ? markets[state.settings.market]
        : 'по городу'),
  )
  try {
    await navigator.clipboard.writeText(text)
    notify('Список покупок скопирован')
  } catch {
    show(
      ui.dialogHead('Скопируйте список вручную') +
        '<textarea aria-label="Список покупок" readonly></textarea>',
    )
    const area = dialog.querySelector('textarea')
    area.value = text
    area.focus()
    area.select()
  }
}
function savePrices(cfg, message) {
  const keepChecks = Object.keys(db.products).every(
    (id) => (cfg.stock[id] || 0) === (state.settings.stock[id] || 0),
  )
  const prepared = context(cfg)
  const result = plan.error ? generate(db, prepared) : inspect(plan.slots, db, prepared)
  if (result.error) {
    notify(result.error)
    return
  }
  state.settings = cfg
  const filter = main.querySelector('input[type=search]')?.value
  if (!keepChecks) for (const week of Object.values(state.weeks)) week.checked = []
  dialog.close()
  commit(result, keepChecks)
  const search = main.querySelector('input[type=search]')
  if (filter && search) {
    search.value = filter
    search.dispatchEvent(new Event('input', { bubbles: true }))
  }
  notify(message)
}

function changeStore(id) {
  if (!Object.hasOwn(markets, id)) return
  const cfg = { ...state.settings, market: id }
  savePrices(cfg, 'Расчёт обновлён · ' + markets[id])
}

const actions = {
  theme() {
    state.theme = state.theme === 'dark' ? 'light' : 'dark'
    applyTheme()
    bar.innerHTML = ui.header(page, state.theme === 'dark')
    persist()
  },
  settings: () => show(ui.settings(state.settings, db)),
  close: () => dialog.close(),
  products: () => dialog.close(),
  generate: () => refresh(),
  next: () => {
    state.week = shiftDay(state.week, 7)
    openWeek()
  },
  prev: () => {
    state.week = shiftDay(state.week, -7)
    openWeek()
  },
  more: () => editSlot((slot) => slot.count++),
  less: () => editSlot((slot) => slot.count--),
  pin: () => editSlot((slot) => (slot.pinned = !slot.pinned), true),
  replace: () => refresh(state.settings, current),
  clear: () => commit(plan),
  copy,
}
function unsaved() {
  const dirty = Array.from(main.querySelectorAll('#products input[type=number]')).some(
    (el) => el.value !== el.defaultValue,
  )
  if (dirty) notify('Сначала сохраните изменения цен и запасов.')
  return dirty
}
document.addEventListener('click', (event) => {
  if (
    page === 'products' &&
    event.target.closest(
      '[data-history], [data-action=feed], [data-action=import], [data-action=settings], nav a, .brand',
    ) &&
    unsaved()
  ) {
    event.preventDefault()
    return
  }
  const store = event.target.closest('[data-market]')
  if (store) {
    changeStore(store.dataset.market)
    return
  }
  const history = event.target.closest('[data-history]')
  if (history) {
    pricing.history(history.dataset.history)
    return
  }
  const button = event.target.closest('[data-action]')
  if (button) {
    actions[button.dataset.action]()
    return
  }
  const card = event.target.closest('[data-day]')
  if (card) {
    day = Number(card.dataset.day)
    current = event.target.closest('[data-recipe]')?.dataset.recipe || 'm' + (day - (day % 2))
    recipe()
  }
  if (event.target === dialog) {
    const rect = dialog.getBoundingClientRect()
    if (
      event.clientX < rect.left ||
      event.clientX > rect.right ||
      event.clientY < rect.top ||
      event.clientY > rect.bottom
    )
      dialog.close()
  }
})
main.addEventListener('change', ({ target }) => {
  if (target.id === 'market') {
    if (unsaved()) {
      target.value = state.settings.market || 'city'
      return
    }
    changeStore(target.value)
    return
  }
  if (!target.dataset.buy) return
  const week = state.weeks[state.week]
  week.checked = [...main.querySelectorAll('[data-buy]:checked')].map((el) => el.dataset.buy)
  main.querySelector('.shopTotal > span').textContent =
    'Куплено ' + week.checked.length + ' из ' + plan.shopping.lines.length
  persist()
})
main.addEventListener('input', ({ target }) => {
  if (target.type !== 'search') return
  let found = false
  for (const row of main.querySelectorAll('[data-name]')) {
    row.hidden = !row.dataset.name.includes(target.value.trim().toLowerCase())
    if (!row.hidden) found = true
  }
  main.querySelector('#nothing').hidden = found
})
document.addEventListener('submit', (event) => {
  event.preventDefault()
  const data = new FormData(event.target)
  if (!['settings', 'products'].includes(event.target.id)) {
    pricing.submit(event.target, data)
    return
  }
  const cfg = structuredClone(state.settings)
  if (event.target.id === 'settings') {
    for (const k of ['minutes', 'budget', 'heat', 'repeat', 'trips', 'fridge']) cfg[k] = Number(data.get(k))
    for (const k of ['equipment', 'allergens', 'excluded', 'favorites']) cfg[k] = data.getAll(k)
    cfg.hearty = data.has('hearty')
    if (cfg.excluded.some((id) => cfg.favorites.includes(id))) {
      notify('Уберите один и тот же продукт из любимых или исключённых.')
      return
    }
    refresh(cfg)
  } else {
    for (const p of db.items) {
      const price = Number(data.get('p-' + p.id))
      if (price !== Number(event.target.elements.namedItem('p-' + p.id).dataset.initial)) {
        if (!cfg.market || cfg.market === 'city') cfg.prices[p.id] = price
        else {
          if (price <= 0) {
            notify('Укажите цену магазина больше нуля')
            return
          }
          record(cfg, [{ id: p.id, price, date: dayInTyumen(), store: cfg.market, source: 'entry' }])
        }
      }
      cfg.stock[p.id] = Number(data.get('s-' + p.id))
    }
    savePrices(cfg, 'Цены и запасы сохранены. Список обновлён')
  }
})
window.addEventListener('hashchange', () => {
  if (!db) return
  dialog.close()
  render()
  window.scrollTo(0, 0)
})

try {
  db = buildDatabase(
    await Promise.all(
      files.map(async (file) => {
        const res = await fetch('./data/' + file + '.json')
        if (!res.ok) throw new Error(file)
        return res.json()
      }),
    ),
  )
  const snapshot = await fetch('./data/tyumen.json')
  db.local = localPrices(await snapshot.json(), db)
  // Older versions saved every default value when editing even one row.
  if (!state.settings.priceVersion) {
    if (Object.keys(state.settings.prices).length === db.items.length) {
      for (const p of db.items)
        if (state.settings.prices[p.id] === p.packagePrice) delete state.settings.prices[p.id]
    }
    state.settings.priceVersion = 1
  }
  pricing = priceTools({ db, dialog, show, notify, context, savePrices, settings: () => state.settings })
  Object.assign(actions, pricing.actions)
  openWeek()
  pricing.update()
  if (android) {
    native?.App?.addListener('backButton', () => {
      if (dialog.open) dialog.close()
      else if (page !== 'menu') {
        if (!unsaved()) location.hash = 'menu'
      } else native.App.minimizeApp()
    })
  } else if ('serviceWorker' in navigator) {
    navigator.serviceWorker.register('./sw.js').catch(() => notify('Не удалось включить офлайн-режим'))
  }
} catch (error) {
  console.error(error)
  main.innerHTML = '<p>Не удалось открыть базу рецептов. Проверьте подключение и перезагрузите страницу.</p>'
}
