import fs from 'node:fs'
import path from 'node:path'

const ROOT = process.cwd()
const PUBLIC_DIR = path.join(ROOT, 'public')
const API_ENDPOINT = 'https://dontstarve.wiki.gg/api.php'
const USER_AGENT = 'DST-Cookbook-IconFetcher/1.0'

/** 从 TS 数据文件中提取 wikiFile 与本地 icon 目标路径 */
function extractIconJobs(tsFilePath) {
  const content = fs.readFileSync(tsFilePath, 'utf8')
  const jobs = []
  const regex =
    /wikiFile:\s*(['"])(.*?)\1,\s*\r?\n\s*icon:\s*(['"])(.*?)\3/g
  let match
  while ((match = regex.exec(content)) !== null) {
    jobs.push({
      wikiFile: match[2],
      destRel: match[4],
    })
  }
  return jobs
}

const UI_JOBS = [
  { wikiFile: 'Crock Pot.png', destRel: 'icons/ui/crock_pot.png' },
  {
    wikiFile: 'Portable Crock Pot.png',
    destRel: 'icons/ui/portable_crock_pot.png',
  },
  { wikiFile: 'Health Meter.png', destRel: 'icons/ui/health.png' },
  { wikiFile: 'Hunger Meter.png', destRel: 'icons/ui/hunger.png' },
  { wikiFile: 'Sanity Meter.png', destRel: 'icons/ui/sanity.png' },
  { wikiFile: 'Rot.png', destRel: 'icons/ui/perish.png' },
]

/** 通过 MediaWiki API 批量将 File:xxx.png 映射为真实图片 URL */
async function resolveWikiUrls(wikiFiles) {
  const urlMap = new Map()
  const chunkSize = 40

  for (let i = 0; i < wikiFiles.length; i += chunkSize) {
    const chunk = wikiFiles.slice(i, i + chunkSize)
    const titles = chunk.map((f) => `File:${f}`).join('|')
    const params = new URLSearchParams({
      action: 'query',
      titles,
      prop: 'imageinfo',
      iiprop: 'url',
      redirects: '1',
      format: 'json',
    })

    const res = await fetch(`${API_ENDPOINT}?${params}`, {
      headers: { 'User-Agent': USER_AGENT },
    })
    if (!res.ok) {
      throw new Error(`Wiki API 请求失败: HTTP ${res.status}`)
    }
    const data = await res.json()

    // 处理 MediaWiki 的 normalized 和 redirects 映射，确保能反查回原始 wikiFile
    const normalized = new Map()
    for (const item of data.query?.normalized ?? []) {
      normalized.set(item.from, item.to)
    }
    const redirects = new Map()
    for (const item of data.query?.redirects ?? []) {
      redirects.set(item.from, item.to)
    }

    const pageByTitle = new Map()
    for (const page of Object.values(data.query?.pages ?? {})) {
      if (page.title && page.imageinfo?.[0]?.url) {
        pageByTitle.set(page.title, page.imageinfo[0].url)
      }
    }

    for (const file of chunk) {
      let cur = `File:${file}`
      if (normalized.has(cur)) cur = normalized.get(cur)
      if (redirects.has(cur)) cur = redirects.get(cur)
      const resolvedUrl = pageByTitle.get(cur)
      if (resolvedUrl) {
        urlMap.set(file, resolvedUrl)
      }
    }
  }

  return urlMap
}

async function downloadWithRetry(url, destAbs, retries = 3) {
  fs.mkdirSync(path.dirname(destAbs), { recursive: true })
  for (let attempt = 1; attempt <= retries; attempt++) {
    try {
      const res = await fetch(url, {
        headers: { 'User-Agent': USER_AGENT },
      })
      if (!res.ok) throw new Error(`HTTP ${res.status}`)
      const buf = Buffer.from(await res.arrayBuffer())
      if (buf.length < 100) throw new Error(`文件过小 (${buf.length} bytes)`)
      fs.writeFileSync(destAbs, buf)
      return buf.length
    } catch (err) {
      if (attempt === retries) throw err
      await new Promise((r) => setTimeout(r, 400 * attempt))
    }
  }
}

async function main() {
  const ingredientJobs = extractIconJobs(
    path.join(ROOT, 'src/data/ingredients.ts'),
  )
  const nonCookableJobs = extractIconJobs(
    path.join(ROOT, 'src/data/nonCookables.ts'),
  )
  const recipeJobs = extractIconJobs(path.join(ROOT, 'src/data/recipes.ts'))
  const allJobs = [...UI_JOBS, ...ingredientJobs, ...nonCookableJobs, ...recipeJobs]

  console.log(
    `共发现 ${allJobs.length} 个图标任务（UI: ${UI_JOBS.length}, 食材: ${ingredientJobs.length}, 非入锅排除: ${nonCookableJobs.length}, 料理: ${recipeJobs.length}）`,
  )

  const pending = allJobs.filter((job) => {
    const abs = path.join(PUBLIC_DIR, job.destRel)
    return !fs.existsSync(abs) || fs.statSync(abs).size < 100
  })

  if (pending.length === 0) {
    console.log('所有图标已存在且完整，无需重新下载。')
    return
  }

  console.log(`正在向 dontstarve.wiki.gg 解析 ${pending.length} 张图片地址...`)
  const uniqueFiles = [...new Set(pending.map((j) => j.wikiFile))]
  const urlMap = await resolveWikiUrls(uniqueFiles)

  const missingUrls = []
  const downloadQueue = []
  for (const job of pending) {
    const url = urlMap.get(job.wikiFile)
    if (!url) {
      missingUrls.push(job)
    } else {
      downloadQueue.push({ ...job, url })
    }
  }

  let okCount = 0
  const failed = []
  const concurrency = 6

  for (let i = 0; i < downloadQueue.length; i += concurrency) {
    const batch = downloadQueue.slice(i, i + concurrency)
    await Promise.all(
      batch.map(async (item) => {
        const destAbs = path.join(PUBLIC_DIR, item.destRel)
        try {
          await downloadWithRetry(item.url, destAbs)
          okCount++
        } catch (err) {
          failed.push({ ...item, error: err.message })
        }
      }),
    )
    process.stdout.write(
      `\r下载进度: ${Math.min(i + concurrency, downloadQueue.length)}/${downloadQueue.length}`,
    )
  }
  console.log()

  console.log(`下载完成：成功 ${okCount} 张`)
  if (missingUrls.length > 0) {
    console.error(`未在 Wiki 找到以下 ${missingUrls.length} 个文件名：`)
    for (const m of missingUrls) {
      console.error(`  - ${m.wikiFile} -> ${m.destRel}`)
    }
  }
  if (failed.length > 0) {
    console.error(`下载失败 ${failed.length} 个：`)
    for (const f of failed) {
      console.error(`  - ${f.wikiFile}: ${f.error}`)
    }
  }

  if (missingUrls.length > 0 || failed.length > 0) {
    process.exitCode = 1
  }
}

main().catch((err) => {
  console.error(err)
  process.exit(1)
})
