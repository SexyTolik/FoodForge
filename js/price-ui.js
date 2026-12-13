import { dialogHead, icon, attribution } from './ui.js'
import { money, quantity } from './shopping-list.js'
import { dayInTyumen, priceLabel, shortDate, markets, stores, record, median } from './prices.js'
import { parseInput, readImport, normalized } from './imports.js'

const esc = (v) =>
  String(v).replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;').replaceAll('"', '&quot;')
const options = (values, value) =>
  Object.entries(values)
    .map(([v, name]) => `<option value="${v}" ${v === value ? 'selected' : ''}>${name}</option>`)
    .join('')
const done = (label, extra = '') =>
  `<div class="sticky actions">${extra}<button class="btn primary" type="submit">${label}</button></div>`
const storeOptions = { ...stores, other: 'Другой магазин' }
function history(p, context) {
  const { market, tables, dates } = context
  const basis = quantity(p, p.packageSize) + (p.gramsEach ? ' ≈ ' + p.gramsEach + ' г' : '')
  const rows = Object.entries(markets)
    .map(([key, title]) => {
      const base = context.observations?.[key]?.[p.id],
        promo = context.promos?.[key]?.[p.id]
      const q = tables[0][p.id].regular[key]
      const link = q?.url
        ? `<a class="source" href="${q.url}" rel="noreferrer" target="_blank">Источник</a>`
        : ''
      if (!q && !promo && !base) return ''
      return `<div class="historyRow">
    ${q ? `<div class="spread"><b>${title}</b><b>${money(q.price)}</b></div><small>${priceLabel(q)} ${link}</small>` : ''}
    ${base ? `<button class="remove" data-erase="observations" data-store="${key}" type="button">Убрать запись · ${title} · ${money(base.price)}</button>` : ''}
    ${promo ? `<small>${title} · акция ${money(promo.price)} · ${shortDate(promo.date)} – ${shortDate(promo.until)}</small><button class="remove" type="button" data-erase="promos" data-store="${key}">Убрать акцию</button>` : ''}
    </div>`
    })
    .join('')
  return (
    dialogHead(p.name) +
    `<form id="observation" data-id="${p.id}">
  <p class="note">Тюмень · за ${basis}. Расчёт на даты закупок.</p>
  <div class="notice">${dates.map((d, i) => `<div class="spread"><div><b>${shortDate(d)}</b><small>${priceLabel(tables[i][p.id].selected)}</small></div><b>${money(tables[i][p.id].selected.price)}</b></div>`).join('')}</div>
  ${context.prices[p.id] != null ? '<button type="button" class="remove" data-erase="prices">Убрать мою цену по городу</button>' : ''}
  ${rows || '<p class="note">Для этого продукта пока нет цен по сетям.</p>'}
  <h3>Добавить цену</h3>
  <div class="fields">
    <label>Магазин<select name="store">${options(storeOptions, market)}</select></label>
    <label>Стоимость, ₽<input type="number" step=".01" min=".01" max="1000000" name="paid" placeholder="0,00" required></label>
    <label>Количество, ${p.unit}<input name="size" type="number" min="1" max="100000" required value="${p.packageSize}"></label>
    <label>Дата цены<input type="date" name="date" value="${dayInTyumen()}" required></label>
    <label>Акция до включительно<input type="date" name="until"></label>
  </div>
  <p class="note">Для обычной цены оставьте конец акции пустым. Акция учитывается только в выбранной сети и только в дни её действия.</p>
  ${done('Добавить и выбрать магазин')}</form>`
  )
}

function startImport(feed, cfg) {
  return (
    dialogHead(feed ? 'Обновить цены' : 'Загрузить чек') +
    `<form id="price-file">
    ${
      feed
        ? `<h3>Шопоклик · Тюмень</h3><p class="note">Загрузите полученную по <a class="source" href="https://shopoclick.ru/dannye" target="_blank" rel="noreferrer">заявке на доступ</a> выгрузку JSON или JSON.GZ. Сведения из другого города не попадут в меню.</p>
    <label>Или персональная ссылка Шопоклика<input type="url" name="url" placeholder="https://…" autocomplete="off" value="${esc(cfg.feedUrl || '')}"></label>
    <div class="checks"><label><input type="checkbox" name="auto" ${cfg.feedUrl ? 'checked' : ''}>Проверять раз в неделю при открытии</label></div>
    <small>Только при доступе из браузера. Ссылка хранится на этом устройстве. ${cfg.lastFeed ? 'Последняя загрузка ' + shortDate(cfg.lastFeed) : ''}</small>
    ${cfg.feedUrl ? '<button type="button" class="remove" data-action="disconnect">Отключить и забыть ссылку</button>' : ''}`
        : `<p class="note">Выберите электронный чек JSON с позициями ФНС или вставьте покупки текстом. Чек останется на устройстве. Сохранятся только цены продуктов, дата и магазин.</p>`
    }
    <label class="picker">${icon('package-open', 24)}<span>Выбрать файл</span><input type="file" name="file" accept=".json,.gz,.csv,.txt,application/json"></label>
    ${
      feed
        ? ''
        : `<label>Или вставьте строки покупок<textarea name="text" placeholder="Молоко 930 мл — 85,90&#10;Рис 800 г — 99&#10;Яйца 10 шт — 115"></textarea></label>
    <small>Одна строка на товар. Также подходит CSV в виде «название;количество;единица;цена в рублях».</small>`
    }
    ${done('Проверить цены')}
    </form>`
  )
}

function review(parsed, db) {
  const { rows, source, store, date } = parsed
  if (source === 'feed')
    return (
      dialogHead('Проверить цены') +
      `<form id="price-review">
    <p class="note">Тюмень · ${rows.length} цен. Для одинаковых товаров взята медиана за последнюю дату. Снимите отметки с неподходящих строк. При автообновлении будут учитываться только выбранные позиции.</p>
    ${rows.map((r, i) => `<label class="line"><input type="checkbox" name="include" value="${i}" checked><span>${db.products[r.id].name}<small>${markets[r.store]} · ${shortDate(r.date)}</small></span><b>${money(r.price)}</b></label>`).join('')}
    ${done('Применить цены')}</form>`
    )
  return (
    dialogHead('Проверить покупки') +
    `<form id="price-review">
    <div class="fields"><label>Магазин<select name="store">${options(storeOptions, store)}</select></label>
    <label>Дата покупки<input type="date" name="date" required max="${dayInTyumen()}" value="${date}"></label></div>
    <p class="note">Проверьте соответствие и количество за указанную сумму. Для весового товара можно ввести цену за 1000 г. Лишнее оставьте без выбора.</p>
    ${rows
      .map(
        (r, i) => `<section class="receiptRow" data-index="${i}">
    <b>${esc(r.name)}</b>
    <select aria-label="Продукт" name="item"><option value="">Пропустить</option>${options(Object.fromEntries(db.items.map((p) => [p.id, p.name])), r.id)}</select>
    <div class="amounts"><label>Количество<input name="size" type="number" value="${r.size || ''}" placeholder="Вес" step="any"></label>
    <label>Ед.<select name="unit">${options({ г: 'г', мл: 'мл', 'шт.': 'шт.' }, r.unit)}</select></label>
    <label>Цена, ₽<input name="paid" type="number" step=".01" value="${r.paid}"></label></div>
    <small class="converted"></small></section>`,
      )
      .join('')}
    ${done('Применить цены', '<button class="btn" type="button" data-action="import">Назад</button>')}</form>`
  )
}

function recalculate(section, db) {
  const get = (name) => section.querySelector('[name="' + name + '"]').value
  const p = db.products[get('item')]
  const unit = get('unit')
  const price = normalized(p, +get('paid'), +get('size'), unit)
  const out = section.querySelector('.converted')
  out.textContent = !p
    ? 'Пропускаем'
    : price
      ? money(price) +
        ' за ' +
        quantity(p, p.packageSize) +
        (p.gramsEach && unit === 'г' ? ' (≈ ' + p.gramsEach + ' г)' : '')
      : 'Проверьте цену и количество в ' + p.unit
  out.classList.toggle('bad', !!p && !price)
  return p && { id: p.id, price }
}

async function download(url, db) {
  const u = new URL(url)
  if (
    u.protocol !== 'https:' ||
    !/(^|\.)shopoclick\.ru$/.test(u.hostname) ||
    u.username ||
    u.password ||
    u.port
  )
    throw new Error('Нужна HTTPS-ссылка от Шопоклика.')
  let response
  try {
    response = await fetch(u, {
      redirect: 'error',
      cache: 'no-store',
      credentials: 'omit',
      referrerPolicy: 'no-referrer',
      signal: AbortSignal.timeout(18000),
    })
  } catch {}
  if (!response?.ok) throw new Error('Не удалось получить выгрузку. Скачайте её и выберите файл.')
  const result = parseInput(await readImport(await response.blob()), db)
  if (result.source !== 'feed') throw new Error('По ссылке нет выгрузки Шопоклика.')
  return result
}

export function priceTools({ db, dialog, show, notify, context, savePrices, settings }) {
  let parsed = null,
    link = '',
    lastRequest = 0
  dialog.addEventListener('close', () => {
    if (!dialog.open) {
      parsed = null
      lastRequest++
      dialog.replaceChildren()
    }
  })
  dialog.addEventListener('input', (e) => {
    const row = e.target.closest('.receiptRow')
    if (row) recalculate(row, db)
    if (e.target.type === 'file')
      e.target.previousElementSibling.textContent = e.target.files[0]?.name || 'Выбрать файл'
  })
  dialog.addEventListener('click', (e) => {
    const remove = e.target.closest('[data-erase]')
    if (!remove) return
    const cfg = structuredClone(settings()),
      id = remove.form.dataset.id
    if (remove.dataset.erase === 'prices') delete cfg.prices[id]
    else delete cfg[remove.dataset.erase][remove.dataset.store][id]
    savePrices(cfg, 'Цена удалена')
  })

  async function submit(form, data) {
    try {
      const cfg = structuredClone(settings())
      if (form.id === 'price-file') {
        const file = data.get('file'),
          url = data.get('url')?.trim(),
          request = ++lastRequest
        form.querySelector('[type=submit]').disabled = true
        link = ''
        if (!file?.name && url) {
          const result = await download(url, db)
          if (request !== lastRequest || !form.isConnected) return
          parsed = { ...result, fromLink: true }
          if (data.has('auto')) link = url
        } else {
          const text = file?.name ? await readImport(file) : data.get('text') || ''
          if (request !== lastRequest || !form.isConnected) return
          parsed = parseInput(text, db)
        }
        show(review(parsed, db))
        for (const row of dialog.querySelectorAll('.receiptRow')) recalculate(row, db)
        return
      }
      let rows = []
      if (form.id === 'observation') {
        const id = form.dataset.id,
          p = db.products[id]
        const price = normalized(p, +data.get('paid'), +data.get('size'), p.unit)
        const until = data.get('until'),
          date = data.get('date')
        if (until && until < date) throw new Error('Акция должна заканчиваться не раньше её начала.')
        if (!until && date > dayInTyumen()) throw new Error('Обычная цена не может быть из будущего.')
        rows = [{ id, store: data.get('store'), date, until, price, source: until ? 'promo' : 'entry' }]
      } else if (parsed.source === 'feed') {
        rows = data.getAll('include').map((i) => parsed.rows[i])
        if (link) {
          cfg.feedUrl = link
          cfg.feedSelection = rows.map((r) => r.store + '/' + r.id)
        } else if (parsed.fromLink) {
          delete cfg.feedUrl
          delete cfg.feedSelection
        }
        cfg.lastFeed = dayInTyumen()
      } else {
        const grouped = new Map()
        for (const section of form.querySelectorAll('.receiptRow')) {
          const r = recalculate(section, db)
          if (!r) continue
          if (!r.price) {
            section.scrollIntoView({ block: 'center' })
            throw new Error('Введите количество и цену либо выберите «Пропустить».')
          }
          if (!grouped.has(r.id)) grouped.set(r.id, [])
          grouped.get(r.id).push(r.price)
        }
        rows = [...grouped].map(([id, values]) => ({
          id,
          store: data.get('store'),
          date: data.get('date'),
          price: median(values),
          source: parsed.source,
        }))
      }
      if (!rows.length) throw new Error('Выберите хотя бы один продукт.')
      if (data.has('store')) cfg.market = data.get('store')
      const count = record(
        cfg,
        rows.filter((r) => r.source === 'promo' || !(db.local?.[r.store]?.[r.id]?.date > r.date)),
      )
      if (!count)
        throw new Error('Нет новых цен. Проверьте сумму и дату, более свежие записи имеют приоритет.')
      savePrices(cfg, 'Обновлено цен — ' + count + ' из ' + rows.length + '. Корзина пересчитана')
    } catch (error) {
      if (form.isConnected) notify(error.message)
    } finally {
      const btn = form.querySelector('[type=submit]')
      if (btn) btn.disabled = false
    }
  }

  async function update() {
    const { feedUrl, lastFeed } = settings()
    if (!feedUrl || Date.parse(dayInTyumen()) - Date.parse(lastFeed) < 7 * 86400000 || !navigator.onLine)
      return
    try {
      const feed = await download(feedUrl, db)
      if (settings().feedUrl !== feedUrl || dialog.open || document.querySelector('#products')) return
      const cfg = structuredClone(settings())
      record(
        cfg,
        feed.rows.filter((r) => !cfg.feedSelection || cfg.feedSelection.includes(r.store + '/' + r.id)),
      )
      cfg.lastFeed = dayInTyumen()
      savePrices(cfg, 'Цены Шопоклика обновлены')
    } catch {
      if (!dialog.open) notify('Выгрузка недоступна. Используем сохранённые цены')
    }
  }
  return {
    submit,
    update,
    history: (id) => show(history(db.products[id], context())),
    actions: {
      import: () => show(startImport(false, settings())),
      feed: () => show(startImport(true, settings())),
      disconnect: () => {
        const cfg = structuredClone(settings())
        delete cfg.feedUrl
        delete cfg.feedSelection
        savePrices(cfg, 'Автообновление отключено')
      },
    },
  }
}
