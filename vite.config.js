import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'

// En desarrollo, sirve /api/* con las mismas funciones que usa Vercel en producción.
const API_ROUTES = ['arca', 'promo', 'mp/checkout', 'mp/webhook']
const arcaDevApi = () => ({
  name: 'arca-dev-api',
  configureServer(server) {
    for (const route of API_ROUTES) server.middlewares.use(`/api/${route}`, async (req, res) => {
      let raw = ''
      for await (const chunk of req) raw += chunk
      const { default: handler } = await server.ssrLoadModule(`/api/${route}.js`)
      const shim = {
        setHeader: (k, v) => res.setHeader(k, v),
        status(code) { res.statusCode = code; return shim },
        json(obj) { res.setHeader('Content-Type', 'application/json'); res.end(JSON.stringify(obj)) },
      }
      try { req.body = raw ? JSON.parse(raw) : {} } catch { req.body = {} }
      req.query = Object.fromEntries(new URL(req.originalUrl || req.url, 'http://localhost').searchParams)
      await handler(req, shim)
    })
  },
})

// https://vite.dev/config/
export default defineConfig({
  // NEXT_PUBLIC_* las carga la integración Supabase ↔ Vercel (solo URL y clave pública).
  envPrefix: ['VITE_', 'NEXT_PUBLIC_'],
  plugins: [
    tailwindcss(),
    react(),
    arcaDevApi(),
  ],
})
