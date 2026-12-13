import { copyFile, lstat, mkdir, readdir, readFile, writeFile } from 'node:fs/promises'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const root = fileURLToPath(new URL('../', import.meta.url))
const output = path.join(root, 'www')
await mkdir(output, { recursive: true })

// Package only the static client. Never copy the repo, release APKs or local settings.
const allowed = { assets: /\.(woff2|webp|txt)$/, css: /\.css$/, data: /\.json$/, icons: /\.(png|svg|txt)$/, js: /\.js$/ }
if ((await lstat(output)).isSymbolicLink()) throw new Error('www must be a local directory')
const expected = new Set(['index.html', ...Object.keys(allowed)])
for (const [dir, filter] of Object.entries(allowed)) {
  for (const entry of await readdir(path.join(root, dir), {withFileTypes:true})) {
    if (entry.isFile() && filter.test(entry.name)) {
      expected.add(path.join(dir, entry.name))
    }
  }
}
// Stop before Capacitor can include stale files or follow links in the build directory.
for (const entry of await readdir(output, { recursive: true, withFileTypes: true })) {
  const name = path.relative(output, path.join(entry.parentPath, entry.name))
  if (!expected.has(name) || entry.isSymbolicLink()) throw new Error('Unexpected file in www: ' + name)
}
for (const name of expected) {
  if (name in allowed) await mkdir(path.join(output, name), { recursive: true })
  else if (name !== 'index.html') await copyFile(path.join(root, name), path.join(output, name))
}
// Native SystemBars reserves the status bar and navigation area outside the WebView.
const html = await readFile(path.join(root,'index.html'),'utf8')
await writeFile(path.join(output,'index.html'),html.replace(', viewport-fit=cover','').replace(/\s*<link rel="manifest"[^>]*>/,'').replace('<html lang="ru">','<html lang="ru" data-android>'))
