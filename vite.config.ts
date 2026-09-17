import react from '@vitejs/plugin-react'
import { defineConfig } from 'vite'
import tailwindcss from '@tailwindcss/vite'
import { VitePWA } from 'vite-plugin-pwa'

// https://vite.dev/config/
export default defineConfig({
  base: process.env.GITHUB_ACTIONS ? `/${process.env.GITHUB_REPOSITORY?.split('/')[1] ?? 'dotf'}/` : '/',
  plugins: [react(), tailwindcss(), VitePWA({ registerType: 'autoUpdate', manifest: { name: 'Decimen Optical Transfer Fountain', short_name: 'Decimen', theme_color: '#070914', background_color: '#070914', display: 'standalone', icons: [{ src: 'favicon.svg', sizes: 'any', type: 'image/svg+xml' }] } })],
})
