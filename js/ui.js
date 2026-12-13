import { markets, priceLabel, comparison, shortDate, commonBasket, stores } from './prices.js'
import { paths } from './icons.js'
import { tools, allergens, instructions, storageInfo, keysFor, portions, times } from './recipes.js'
import { groups, lineKey, money, priceOf, quantity } from './shopping-list.js'
import { shiftDay } from './storage.js'

Object.assign(paths, {
  pan: '<path d="M2 12h14v1a6 6 0 0 1-6 6H8a6 6 0 0 1-6-6zM16 13l6-5M6 8V5m4 3V4"/>',
  oven: '<rect x="3" y="2" width="18" height="20" rx="3"/><rect x="6.5" y="10" width="11" height="8" rx="1"/><path d="M7 6h.1M11 6h.1M16 6h1"/>',
  multi:
    '<rect x="3" y="7" width="18" height="14" rx="5"/><path d="M4 9h16M8 6V4a1 1 0 0 1 1-1h6a1 1 0 0 1 1 1v2"/><rect x="9" y="12" width="6" height="4" rx="1"/>',
  chili:
    '<path fill="currentColor" stroke="none" d="M2 19q8-2 10-10c2 2 4 3 8 3Q16 22 2 21q-2-1 0-2m11-12q2-3 5-2 0-3 4-4l1 2q-3 1-3 4l1 3q-6 0-8-3"/>',
  pot: paths['cooking-pot'],
})
export const icon = (name, size = 20) =>
  `<svg width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.85" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${paths[name]}</svg>`
const button = (action, symbol, label, cls = '', aria = '') =>
  `<button type="button" class="btn ${cls}" data-action="${action}" ${aria ? `title="${aria}" aria-label="${aria}"` : ''}>${icon(symbol, 18)}<span>${label}</span></button>`
const mini = (action, symbol, label, extra = '') =>
  `<button type="button" class="mini" data-action="${action}" title="${label}" aria-label="${label}" ${extra}>${icon(symbol)}</button>`
const date = (iso) => new Date(iso + 'T12:00:00')
const fmt = (iso, opts) => date(iso).toLocaleDateString('ru-RU', opts)
const cap = (str) => str[0].toUpperCase() + str.slice(1)
const duration = (n) =>
  [n >= 60 && Math.floor(n / 60) + ' ч', n % 60 && (n % 60) + ' мин'].filter(Boolean).join(' ')
const labels = { b: 'Завтрак', m: 'Основное блюдо', s: 'Перекус' }
const assets = ['main', 'morning', 'snack']
function photo(index) {
  const x = index % 4,
    y = Math.floor((index % 16) / 4)
  return `<span aria-hidden="true" class="photo" style="--x:${x};--y:${y};--src:url('../assets/${assets[Math.floor(index / 16)]}.webp')"></span>`
}
function heat(n) {
  return `<span class="heat" title="Острота — ${n} из 3" aria-label="Острота — ${n} из 3">${[1, 2, 3].map((i) => `<i class="${i <= n ? 'hot' : ''}">${icon('chili', 17)}</i>`).join('')}</span>`
}

const nav = {
  menu: ['calendar-days', 'Меню недели'],
  shop: ['shopping-cart', 'Список покупок'],
  products: ['carrot', 'Продукты'],
}
export function header(page, dark) {
  return `<a class="brand" href="#menu"><img src="./icons/mark.svg" alt="" width="40" height="40">Food Forge</a>
    <nav>${Object.entries(nav)
      .map(
        ([id, [symbol, label]]) =>
          `<a href="#${id}" ${page === id ? 'aria-current="page"' : ''}>${icon(symbol, 19)}${label}</a>`,
      )
      .join('')}</nav>
    <div class="controls">${mini('theme', dark ? 'sun' : 'moon', dark ? 'Светлая тема' : 'Тёмная тема')}
      ${button('settings', 'settings', 'Настройки', 'settings')}</div>`
}
function range(week) {
  const end = shiftDay(week, 6)
  const start =
    week.slice(0, 7) === end.slice(0, 7) ? date(week).getDate() : fmt(week, { day: 'numeric', month: 'long' })
  return `<div class="range">${mini('prev', 'chevron-left', 'Предыдущая неделя')}
    <span>${start} – ${fmt(end, { day: 'numeric', month: 'long' })} ${end.slice(0, 4)}</span>
    ${mini('next', 'chevron-right', 'Следующая неделя')}</div>`
}

function stats(plan, cfg) {
  const { cost, trips } = plan.shopping
  const cells = [
    ['wallet', 'Стоимость недели', '≈ ' + money(cost)],
    ['clock', 'Время готовки', duration(plan.total)],
    ['shopping-basket', 'Походы в магазин', trips + ' ' + ['закупок', 'закупка', 'закупки'][trips]],
  ]
  return `<section class="summary" aria-label="Итого за неделю">${cells
    .map(
      ([symbol, label, value]) => `
    <div class="metric"><span>${icon(symbol, 24)}</span><div><small>${label}</small><strong>${value}</strong></div></div>`,
    )
    .join('')}
    <img alt="" src="./assets/produce.webp"></section><div class="menuMarket"><a href="#shop">${icon('store', 16)}Тюмень · ${cfg.market === 'city' ? 'по городу' : markets[cfg.market]} ${icon('chevron-right', 15)}</a>${attribution()}</div>`
}
function card(plan, week, i) {
  const { mins, meals, equipment, reheat } = plan.days[i]
  const iso = shiftDay(week, i)
  const badge = reheat ? icon('waves', 15) + 'Разогреть' : icon('chef-hat', 16) + 'Готовить'
  return `<article data-day="${i}" class="day">
    <div class="daytop"><h2>${cap(fmt(iso, { weekday: 'long' }))}</h2><time datetime="${iso}">${fmt(iso, { day: 'numeric', month: 'short' }).replace('.', '')}</time>
      <span class="badge ${reheat ? 'warm' : ''}">${badge}</span></div>
    ${keysFor(i)
      .map(
        (k, j) => `<button class="meal" data-recipe="${k}">${photo(meals[j].photo)}
      <span class="desc"><small>${labels[k[0]]}${plan.slots[k].pinned ? icon('pin', 14) : ''}</small>
      <b>${meals[j].name}</b></span>${icon('chevron-right', 17)}</button>`,
      )
      .join('')}
    <footer><span>${icon('clock', 17)}${mins} мин</span><span class="equipment">
      ${equipment.map((e) => `<span title="${tools[e]}" aria-label="${tools[e]}">${icon(e, 19)}</span>`).join('')}</span>${heat(meals[1].heat)}</footer>
  </article>`
}

export function workspace(page, state, plan, cfg) {
  const shop = page === 'shop'
  const copy = button(
    'copy',
    'copy',
    'Скопировать список',
    shop ? 'primary' : '',
    'Скопировать список покупок',
  )
  return `<div class="titlebar"><div><h1>${shop ? 'Список покупок' : 'Меню на неделю'}</h1>${range(state.week)}</div>
    <div class="actions">${plan.error ? '' : copy}${shop && !plan.error ? '' : button('generate', 'shuffle', 'Сгенерировать неделю', 'primary')}</div></div>
    ${
      plan.error
        ? `<section class="panel blank">${icon('info', 36)}<h2>Неделя без меню</h2><p>${plan.error}</p>${button('settings', 'settings', 'Настройки')}</section>`
        : shop
          ? shopping(plan.shopping, state.weeks[state.week].checked, cfg)
          : stats(plan, cfg) +
            '<div class="days">' +
            plan.days.map((_, i) => card(plan, state.week, i)).join('') +
            '</div>'
    }
  `
}

function shopping(list, checked, cfg) {
  return `<div class="shopTotal panel"><div><small>Стоимость закупки</small><h2>≈ ${money(list.cost)}</h2></div>
    <span>Куплено ${checked.length} из ${list.lines.length}</span>
    ${button('clear', 'rotate-ccw', 'Снять отметки')}</div>
    ${marketCards(cfg, list)}
    <div class="shops">${
      groups(list)
        .map(
          (
            group,
          ) => `<section class="panel"><div class="spread"><h2>${group.title}</h2><b>${money(group.total)}</b></div>
      ${[...group.categories]
        .map(
          ([cat, lines]) => `<h3>${cat}</h3>
        ${lines
          .map(
            (
              l,
            ) => `<label class="line"><input type="checkbox" data-buy="${lineKey(l)}" ${checked.includes(lineKey(l)) ? 'checked' : ''}>
        <span>${l.item.name}<small>${l.count} × ${quantity(l.item, l.item.packageSize)} · нужно ${quantity(l.item, l.needed)}</small><small class="origin">${priceLabel(l.quote)}</small></span>
        <b>${money(l.cost)}</b></label>`,
          )
          .join('')}`,
        )
        .join('')}</section>`,
        )
        .join('') || '<h2>Всё есть дома</h2>'
    }</div>
    <p class="note">Цены примерные. Для консервов указан вес без заливки. Сроки и условия хранения уточняйте на упаковке. Загрузка холодильника — до ${(list.peak / 1000).toFixed(1).replace('.', ',')} л.</p>
    ${
      list.remaining.length
        ? `<details class="panel"><summary>Остатки упаковок</summary><p class="note">Указано, сколько останется после планового использования каждой упаковки. Часть продуктов может потребоваться использовать до конца недели.</p>
      ${list.remaining.map(({ item, amount, until }) => `<div class="spread"><span>${item.name} · ${quantity(item, amount)}</span><small>${until <= 7 ? 'До ' + ['вс', 'пн', 'вт', 'ср', 'чт', 'пт', 'сб', 'вс'][until] + ' включительно' : 'Сверьте срок'}</small></div>`).join('')}</details>`
        : ''
    }`
}

export const dialogHead = (title) =>
  `<div class="dialogHead"><h2 id="dialog-title">${title}</h2>${mini('close', 'x', 'Закрыть')}</div>`

export function recipeView(key, db, plan, day) {
  const slot = plan.slots[key],
    r = db.recipes[slot.id],
    n = portions(key, slot)
  const batch = times(key) > 1
  const equipment = r.equipment.map((e) => tools[e]).join(', ') || 'Без техники'
  return `${dialogHead(labels[key[0]])}
    <div class="recipeIntro">${photo(r.photo)}<div><h2>${r.name}</h2>
      <small>${r.flavor || r.category || 'Без готовки'}</small>${heat(r.heat)}</div></div>
    ${key[0] === 'm' && day % 2 ? '<p class="notice">Сегодня разогрейте вчерашнюю порцию. ' + (r.storage === 'rice' ? 'Рис используйте в течение 24 часов. ' : '') + 'Прогрейте до 74 °C по всей толщине.</p>' : ''}
    <div class="details"><span>${icon('clock', 18)}${r.active} мин активно · ${r.total} мин всего</span>
      <span>${icon(r.equipment[0] || 'utensils', 18)}${equipment} · посуда — ${r.dishes} шт.</span></div>
    <div class="spread portions"><div><b>Порций ${batch ? 'на день' : ''}</b>
      <small>${batch ? 'На два дня — ' + n + ' порц.' : 'Количество в рецепте'}</small></div>
      <div class="controls">${mini('less', 'minus', 'Уменьшить', slot.count === 1 ? 'disabled' : '')}<b>${slot.count}</b>${mini('more', 'plus', 'Увеличить')}</div></div>
    <h3>Ингредиенты</h3>${r.parts.map(([p, q]) => `<div class="spread ingredient"><span>${p.name}</span><b>${quantity(p, q * n)}</b></div>`).join('')}
    <h3>Приготовление</h3><p class="note">Вымойте овощи и фрукты.</p><ol>${instructions(r, n)
      .map((step) => `<li>${step}</li>`)
      .join('')}</ol>
    <h3>Хранение${batch ? ' и разогрев' : ''}</h3><p class="note">${storageInfo(r, batch)}</p>
    <p class="note">Иллюстрация примерная. Ориентируйтесь на состав рецепта. При увеличении порций проверьте вместимость посуды и готовность блюда.</p>
    <div class="actions sticky">${button('pin', slot.pinned ? 'pin-off' : 'pin', slot.pinned ? 'Открепить' : 'Закрепить')}
      ${slot.pinned ? '' : button('replace', 'refresh-cw', 'Заменить блюдо', 'primary')}</div>`
}
function checks(name, values, selected) {
  return `<div class="checks">${Object.entries(values)
    .map(
      ([v, label]) =>
        `<label><input type="checkbox" name="${name}" value="${v}" ${selected.includes(v) ? 'checked' : ''}>${label}</label>`,
    )
    .join('')}</div>`
}
const number = (name, title, value, min, max) =>
  `<label>${title}<input type="number" name="${name}" value="${value}" min="${min}" max="${max}" required></label>`
function select(name, title, list, value) {
  return `<label>${title}<select name="${name}">${Object.entries(list)
    .map(([v, l]) => `<option value="${v}" ${+v === value ? 'selected' : ''}>${l}</option>`)
    .join('')}</select></label>`
}
export function settings(cfg, db) {
  const names = Object.fromEntries(db.items.map((p) => [p.id, p.name]))
  return (
    dialogHead('Настройки') +
    `<form id="settings">
    <div class="fields">
    ${number('minutes', 'Минут в день', cfg.minutes, 1, 1440)}
    ${number('budget', 'Бюджет на неделю, ₽', cfg.budget, 1, 1000000)}
    ${select('heat', 'Острота', { 0: 'Без острого', 1: 'Мягкая', 2: 'Средняя', 3: 'Острая' }, cfg.heat)}
    ${select('repeat', 'Повторы рецепта', { 1: 'Без повторов', 2: 'До двух раз', 3: 'До трёх раз' }, cfg.repeat)}
    ${select('trips', 'Закупки', { 1: 'Воскресенье', 2: 'Вс и ср' }, cfg.trips)}
    ${number('fridge', 'Холодильник, л', cfg.fridge, 1, 500)}</div>
    ${checks('hearty', { yes: 'Сытное меню · две порции основного блюда в день' }, cfg.hearty ? ['yes'] : [])}
    <p class="note">Укажите свободный объём холодильника. В среду докупим только продукты, которые не сохранятся с воскресенья.</p>
    <h3>Техника</h3>${checks('equipment', tools, cfg.equipment)}
    <h3>Исключить аллергены</h3>${checks('allergens', allergens, cfg.allergens)}
    <p class="note">Фильтр учитывает состав из базы. Проверяйте этикетки, включая следы аллергенов. Бюджет и острота — предпочтения. Режим «Без острого» исключает все острые блюда.</p>
    ${[
      ['excluded', 'Исключённые продукты'],
      ['favorites', 'Любимые продукты'],
    ]
      .map(
        ([key, title]) =>
          `<details><summary>${title} (${cfg[key].length})</summary>${checks(key, names, cfg[key])}</details>`,
      )
      .join('')}
    <a class="textLink" href="#products" data-action="products">Цены и запасы продуктов ${icon('chevron-right', 17)}</a>
    <p class="note">Сохранение пересоберёт эту неделю с учётом закреплений. Остальные недели будут проверены при открытии.</p>
    <div class="sticky"><button class="btn primary">Сохранить настройки</button></div></form>`
  )
}

export function attribution() {
  return '<a class="source" href="https://tumen.shopoclick.ru/" target="_blank" rel="noopener noreferrer">Цены: Шопоклик</a>'
}
function marketCards(cfg, list) {
  if (!list.lines.length) return ''
  const shared = commonBasket(list, cfg)
  return `<section class="market"><div class="spread"><h2>Где покупать в Тюмени</h2>
  <a class="textLink" href="#products">Цены ${icon('chevron-right', 17)}</a></div>
  <div class="networks">${comparison(list, cfg)
    .map(
      (o) => `<button data-market="${o.id}" aria-pressed="${cfg.market === o.id}">
  <span>${o.id === 'city' ? 'По городу' : o.name} ${icon(cfg.market === o.id ? 'check' : 'store', 18)}</span>
  <b>≈ ${money(o.total)}</b><small>${o.known} из ${o.count} цен</small></button>`,
    )
    .join('')}</div>
  <p class="note">Сравниваем одни и те же упаковки. Под суммой указано, сколько цен известно. Пробелы заполняем ценами по городу и оценками. ${attribution()}</p>
  ${
    shared.items.length
      ? `<details class="panel common"><summary>Без оценок · есть цены во всех сетях на ${shared.items.length} из ${new Set(list.lines.map((l) => l.item.id)).size} поз.</summary>
  <p class="note">Только товары с ценой в каждой из четырёх сетей. Даты и марки могут отличаться.</p>
  <p>${shared.items.join(', ')}</p>
  ${shared.sums.map((s) => `<div class="spread"><span>${stores[s.id]}</span><b>${money(s.total)}</b></div>`).join('')}</details>`
      : ''
  }</section>`
}
export function products(cfg, db) {
  return `<div class="titlebar"><h1>Продукты</h1><div class="actions">${button('import', 'list-checks', 'Загрузить чек', 'primary')}${button('feed', 'refresh-cw', 'Обновить цены')}</div></div>
    <div class="priceHero panel"><div><h2>Цены в Тюмени</h2>
      <p>Закупка ${shortDate(cfg.dates[0])} · ${cfg.market === 'city' ? 'по городу' : 'по сети'} ${Object.values(cfg.tables[0]).filter((r) => (cfg.market === 'city' ? r.selected.source !== 'base' : r.direct[cfg.market])).length} из ${db.items.length} цен</p>
      ${attribution()}</div>
      <label>Для расчёта меню<select id="market">${Object.entries(markets)
        .map(
          ([id, name]) =>
            `<option value="${id}" ${cfg.market === id ? 'selected' : ''}>${id === 'city' ? 'По городу' : name}</option>`,
        )
        .join('')}</select></label></div>
    <small>Нажмите на источник под товаром, чтобы посмотреть цены в магазинах или добавить акцию.</small>
    <details><summary>Как считаются цены и запасы</summary><p class="note">По городу берём вашу цену, затем медиану наблюдений по сетям или оценку из базы. В режиме сети её цена имеет приоритет. Если её нет, берём значение по городу. Цены приведены к нашей фасовке, размер реальной упаковки может отличаться. Встроенные наблюдения собраны вручную в ноябре и декабре 2026 года. Вносите только свежие запасы, пригодные с воскресенья. Для вскрытых упаковок сверяйте срок по маркировке. Запасы вычитаются из расчёта каждой недели, обновляйте их после использования.</p></details>
    <form id="products"><div class="productTools">
    <label class="search">${icon('search')}<input type="search" placeholder="Найти продукт" aria-label="Найти продукт"></label>
    <button class="btn primary">${icon('check')}Сохранить</button></div>
    <div class="panel"><div class="product head"><b>Продукт</b><b>Цена, ₽</b><b>Дома</b></div>
    ${db.items
      .map(
        (p) => `<div class="product" data-name="${p.name.toLowerCase()}">
      <div><b>${p.name}</b><small>${quantity(p, p.packageSize)} · ${{ pantry: 'шкаф', fridge: 'холодильник', freezer: 'морозилка' }[p.storageType]}</small><button type="button" class="origin" data-history="${p.id}">${priceLabel(cfg.tables[0][p.id].selected)} ${icon('chevron-right', 14)}</button></div>
      <input type="number" min="0" max="1000000" step="0.01" value="${priceOf(p, cfg)}" data-initial="${priceOf(p, cfg)}" name="p-${p.id}" ${cfg.tables[0][p.id].selected.source === 'promo' ? 'readonly' : ''} required aria-label="Цена — ${p.name}">
      <label><input type="number" min="0" max="1000000" value="${cfg.stock[p.id] || ''}" placeholder="0" name="s-${p.id}" aria-label="Дома — ${p.name}">${p.unit}</label>
    </div>`,
      )
      .join('')}<p class="note" id="nothing" hidden>Продукты не найдены</p></div></form>`
}
