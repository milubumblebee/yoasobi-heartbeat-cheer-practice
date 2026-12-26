import { readFileSync, renameSync, unlinkSync, writeFileSync } from 'node:fs'
import { randomUUID } from 'node:crypto'
import { resolve } from 'node:path'
import { isDeepStrictEqual } from 'node:util'
import type { Plugin } from 'vite'
import { validSheet } from '../src/voices'

const local = new Set(['127.0.0.1', 'localhost', '[::1]'])
const peers = new Set(['127.0.0.1', '::1', '::ffff:127.0.0.1'])

export function lyricsWriter(): Plugin {
  return {
    name: 'local-lyrics-writer',
    apply: 'serve',
    configureServer(server) {
      const file = resolve(server.config.root, 'src/song.json')
      server.middlewares.use(async (req, res, next) => {
        if (req.url !== '/__cheer/lyrics') return next()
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
            if (size > 2 * 1024 * 1024) return reply(413, '歌詞檔超過 2 MB')
            chunks.push(chunk)
          }
          body = JSON.parse(Buffer.concat(chunks).toString('utf8'))
        } catch {
          return reply(400, '無法解析歌詞資料')
        }

        // Keep the revision check and atomic replacement in the same event-loop turn.
        try {
          const current = JSON.parse(readFileSync(file, 'utf8'))
          if (!isDeepStrictEqual(body?.base, current))
            return reply(
              409,
              '專案歌詞已變更。請先匯出草稿備份，再重新整理並核對。',
            )
          if (!validSheet(body.rows, current))
            return reply(422, '歌詞或時間格式有誤，未寫入。')
          if (isDeepStrictEqual(current, body.rows))
            return reply(200, '已與專案預設歌詞一致')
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
          reply(200, '已儲存至 src/song.json')
        } catch {
          reply(500, '寫入失敗，請檢查專案權限及 song.json 格式。')
        }
      })
    },
  }
}
