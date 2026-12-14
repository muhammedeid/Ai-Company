import Fastify from 'fastify'

export function createApp() {
  const app = Fastify({ logger: false })
  app.get('/health', async () => ({ status: 'offline' }))
  return app
}
