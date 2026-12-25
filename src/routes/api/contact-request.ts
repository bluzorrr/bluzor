const COOLDOWN_MS = 60_000;
const cooldowns = new Map<string, number>();
const ALLOWED_PAYMENTS = new Set(['% of the game', 'Robux (Weekly)', 'Robux (Monthly)']);

function isAllowedWebhook(rawUrl: string): boolean {
  try {
    const parsed = new URL(rawUrl);
    if (parsed.protocol !== 'https:') return false;
    if (parsed.hostname !== 'discord.com' && parsed.hostname !== 'discordapp.com') return false;
    return /^\/api\/webhooks\/\d+\/[A-Za-z0-9._-]+$/.test(parsed.pathname);
  } catch {
    return false;
  }
}

function clean(value: unknown, max: number): string {
  return typeof value === 'string' ? value.trim().slice(0, max) : '';
}

export default async function handler(req: any, res: any) {
  if (req.method !== 'POST') {
    res.setHeader('Allow', 'POST');
    return res.status(405).json({ error: 'Method not allowed' });
  }

  const body = typeof req.body === 'string' ? JSON.parse(req.body || '{}') : (req.body || {});
  const game = clean(body.game, 200);
  const discord = clean(body.discord, 80);
  const mau = clean(body.mau, 60);
  const ccu = clean(body.ccu, 60);
  const payment = clean(body.payment, 40);
  const rate = clean(body.rate, 80);
  const notes = clean(body.notes, 1000);

  if (game.length < 2 || discord.length < 2 || !mau || !ccu || !ALLOWED_PAYMENTS.has(payment)) {
    return res.status(400).json({ error: 'Please fill in all required fields accurately.' });
  }

  const now = Date.now();
  const forwarded = req.headers?.['x-forwarded-for'];
  const clientKey = (Array.isArray(forwarded) ? forwarded[0] : String(forwarded || 'unknown')).split(',')[0].trim();
  const cooldownUntil = cooldowns.get(clientKey) ?? 0;

  if (cooldownUntil > now) {
    const retryAfterSec = Math.max(1, Math.ceil((cooldownUntil - now) / 1000));
    res.setHeader('Retry-After', String(retryAfterSec));
    return res.status(429).json({
      error: 'cooldown',
      retryAfterSec,
      message: `Please wait ${retryAfterSec}s before sending another request.`,
    });
  }

  const webhookUrl = (process.env.DISCORD_WEBHOOK_URL || '').trim();
  if (!webhookUrl || !isAllowedWebhook(webhookUrl)) {
    return res.status(503).json({
      error: 'webhook_not_configured',
      message: 'Webhook is not configured yet. Please copy the message and DM bluzor. on Discord.',
    });
  }

  const fields = [
    { name: 'Game', value: game, inline: false },
    { name: 'Discord Username', value: discord, inline: true },
    { name: 'Monthly Active Users', value: mau, inline: true },
    { name: 'Avg Daily CCU', value: ccu, inline: true },
    { name: 'Payment Method', value: rate ? `${payment} — ${rate}` : payment, inline: false },
  ];
  if (notes) fields.push({ name: 'Details / Needs', value: notes, inline: false });

  try {
    const discordRes = await fetch(webhookUrl, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      signal: AbortSignal.timeout(5000),
      body: JSON.stringify({
        username: 'Bluzor Portfolio Requests',
        allowed_mentions: { parse: [] },
        embeds: [
          {
            title: 'New Game Management Request',
            color: 0xe11d48,
            fields,
            timestamp: new Date().toISOString(),
          },
        ],
      }),
    });

    if (!discordRes.ok) {
      return res.status(502).json({
        error: 'webhook_failed',
        message: 'Could not deliver request to Discord right now. Please copy and DM bluzor. directly.',
      });
    }

    cooldowns.set(clientKey, now + COOLDOWN_MS);
    return res.status(200).json({ ok: true, cooldownSec: 60 });
  } catch {
    return res.status(502).json({
      error: 'webhook_failed',
      message: 'Could not reach Discord right now. Please copy and DM bluzor. directly.',
    });
  }
}
