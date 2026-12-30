// 移除 electron-builder 在 --win --x64 --arm64 同一次调用中额外生成的
// 通用安装包（NovaStudio-<version>-win.exe，x64 + arm64 合体），并同步清理
// latest.yml 里的对应条目：电子更新按文件名里的架构匹配 -win-x64.exe /
// -win-arm64.exe，不再需要通用包。
import fs from 'node:fs'
import path from 'node:path'

const releaseDir = process.argv[2] ?? 'release'

const files = fs.readdirSync(releaseDir)
const universal = files.filter((name) => /-win\.exe(\.blockmap)?$/.test(name))
for (const name of universal) {
  fs.rmSync(path.join(releaseDir, name))
  console.log(`已移除通用安装包产物：${name}`)
}

const latestYml = path.join(releaseDir, 'latest.yml')
if (!fs.existsSync(latestYml)) {
  console.error('未找到 release/latest.yml，无法清理更新元数据')
  process.exit(1)
}

let text = fs.readFileSync(latestYml, 'utf8')

// 删掉 url 指向通用包的 files 条目
const entryPattern = /^  - url: ([^\n]+)\n(?:    [^\n]+\n|      [^\n]+\n)*/gm
let x64 = null
text = text.replace(entryPattern, (block, url) => {
  if (url.trim().endsWith('-win.exe')) return ''
  if (url.includes('win-x64.exe')) {
    const sha512 = /^    sha512: (.+)$/m.exec(block)?.[1]
    const size = /^    size: (\d+)$/m.exec(block)?.[1]
    x64 = { url: url.trim(), sha512, size }
  }
  return block
})

if (x64 == null) {
  console.error('latest.yml 中未找到 win-x64.exe 条目')
  process.exit(1)
}

if (/^path: /m.test(text)) {
  text = text
    .replace(/^path: [^\n]+$/m, `path: ${x64.url}`)
    .replace(/^sha512: [^\n]+$/m, `sha512: ${x64.sha512}`)
} else {
  text = text.replace(/^version: [^\n]+$/m, (line) => `${line}\npath: ${x64.url}`)
  if (!/^sha512: /m.test(text)) {
    text += `sha512: ${x64.sha512}\n`
  }
}

fs.writeFileSync(latestYml, text)
console.log(`latest.yml 已清理通用包条目，path -> ${x64.url}`)
