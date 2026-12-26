import { readFileSync, renameSync, unlinkSync, writeFileSync } from 'node:fs'
import { randomUUID } from 'node:crypto'
import { resolve } from 'node:path'
import { isDeepStrictEqual } from 'node:util'
import type { Plugin } from 'vite'
import { sheetError } from '../src/claps'
import { duration, validSheet } from '../src/voices'

const local = new Set(['127.0.0.1', 'localhost', '[::1]'])
const peers = new Set(['127.0.0.1', '::1', '::ffff:127.0.0.1'])

export function lyricsWriter(): Plugin {
  return {
    name: 'local-lyrics-writer',
    apply: 'serve',
    configureServer(server) {
      server.middlewares.use(async (req, res, next) => {
        const claps = req.url === '/__cheer/claps'
        if (!claps && req.url !== '/__cheer/lyrics') return next()
        const path = claps ? 'src/claps.json' : 'src/song.json'
        const file = resolve(server.config.root, path)
        const reply = (status: number, message: string) => {
          res.writeHead(status, {
            'Content-Type': 'text/plain; charset=utf-8',
            'Cache-Control': 'no-store',
          })
          res.end(message)
        }
        if (req.method !== 'POST') return reply(405, '請使用 POST')
        const { origin, host } = req.headers
        if (
          !peers.has(req.socket.remoteAddress || '') ||
          !host ||
          !origin ||
          !['http://' + host, 'https://' + host].includes(origin) ||
          !URL.canParse(origin) ||
          !local.has(new URL(origin).hostname) ||
          req.headers['content-type'] !== 'application/json' ||
          req.headers['x-cheer-editor'] !== '1'
        )
          return reply(403, '只允許本機開發頁面儲存')
        let body
        try {
          const chunks: Buffer[] = []
          let size = 0
          for await (const chunk of req) {
            size += chunk.length
            if (size > 2 * 1024 * 1024) return reply(413, '資料檔超過 2 MB')
            chunks.push(chunk)
          }
          body = JSON.parse(Buffer.concat(chunks).toString('utf8'))
        } catch {
          return reply(400, '無法解析資料')
        }

        // Keep the revision check and atomic replacement in the same event-loop turn.
        try {
          const current = JSON.parse(readFileSync(file, 'utf8'))
          if (!isDeepStrictEqual(body?.base, current))
            return reply(409, '專案檔案已變更，請重新整理並核對草稿。')
          if (
            claps
              ? sheetError(body.rows, duration)
              : !validSheet(body.rows, current)
          )
            return reply(422, '資料或時間格式有誤，未寫入。')
          if (isDeepStrictEqual(current, body.rows))
            return reply(200, '已與專案預設一致')
          const tmp = file + '.' + randomUUID() + '.tmp'
          try {
            writeFileSync(tmp, JSON.stringify(body.rows, null, 2) + '\n', {
              flag: 'wx',
            })
            renameSync(tmp, file)
          } finally {
            try {
              unlinkSync(tmp)
            } catch {
              /* already renamed */
            }
          }
          reply(200, '已儲存至 ' + path)
        } catch {
          reply(500, '寫入失敗，請檢查專案權限及 JSON 格式。')
        }
      })
    },
  }
}
