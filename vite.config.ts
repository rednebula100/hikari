import { defineConfig, type Plugin } from 'vite'
import { execSync } from 'node:child_process'
import { writeFileSync, mkdirSync } from 'node:fs'

let sha = 'dev'
try { sha = execSync('git rev-parse --short HEAD').toString().trim() } catch { /* not a git checkout */ }

/** Dev only: the page can save a rendered still (record covers are photographed in the game itself). */
const stills = (): Plugin => ({
  name: 'shou-stills',
  apply: 'serve',
  configureServer(server) {
    server.middlewares.use('/__still', (req, res) => {
      const name = new URL(req.url ?? '', 'http://x').searchParams.get('name') ?? ''
      if (req.method !== 'POST' || !/^[\w-]+$/.test(name)) { res.statusCode = 400; res.end(); return }
      const chunks: Buffer[] = []
      req.on('data', c => chunks.push(c))
      req.on('end', () => { mkdirSync('tools/stills', { recursive: true }); writeFileSync('tools/stills/' + name + '.png', Buffer.concat(chunks)); res.end('ok') })
    })
  },
})

export default defineConfig({
  define: { __BUILD__: JSON.stringify(process.env.npm_package_version + '+' + sha) },
  plugins: [stills()],
})
