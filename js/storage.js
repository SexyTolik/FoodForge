import { defaults } from './constraints.js'

const key = 'food-forge-v1'
export function restore() {
  let data
  try {
    data = JSON.parse(localStorage.getItem(key))
  } catch {
    /* use defaults */
  }
  return {
    theme: data?.theme || 'light',
    settings: { ...defaults, ...data?.settings },
    weeks: data?.weeks || {},
    week: data?.week || nextMonday(),
  }
}
export function save(state) {
  try {
    localStorage.setItem(key, JSON.stringify(state))
    return true
  } catch {
    return false
  }
}

export function shiftDay(iso, n) {
  const d = new Date(iso + 'T12:00:00Z')
  d.setUTCDate(d.getUTCDate() + n)
  return d.toISOString().slice(0, 10)
}

function nextMonday() {
  const d = new Date()
  const date = [
    d.getFullYear(),
    String(d.getMonth() + 1).padStart(2, '0'),
    String(d.getDate()).padStart(2, '0'),
  ].join('-')
  return shiftDay(date, 1 - d.getDay())
}
