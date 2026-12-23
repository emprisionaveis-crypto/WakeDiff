import { cloudflareTest } from '@cloudflare/vitest-plugin'
import { defineConfig } from 'vitest/config'

export default defineConfig({
  plugins: [cloudflareTest({ wrangler: { configPath: './examples/worker/wrangler.json' } })],
  test: { include: ['examples/worker/*.spec.js'], testTimeout: 20000 },
})
