import SmeeClient from 'smee-client';

const client = new SmeeClient({
  source: process.env.WEBHOOK_PROXY_URL || 'https://smee.io/repotrack-dev',
  target: 'http://localhost:3000/api/webhooks/github',
  logger: console,
});

client.start();
