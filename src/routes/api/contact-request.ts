import { createFileRoute } from '@tanstack/react-router';

const COOLDOWN_MS = 60_000;
const OWNER_DISCORD_ID = '1504590088804372520';
const cooldowns = new Map<string, number>();
const ALLOWED_PAYMENTS = new Set(['Free Plan', 'Robux (Weekly/Monthly)', '% of the game']);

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

function jsonResponse(data: unknown, status = 200, extraHeaders: Record<string, string> = {}) {
  return new Response(JSON.stringify(data), {
    status,
    headers: { 'Content-Type': 'application/json', ...extraHeaders },
  });
}

async function robloxJson(apiPath: string, host: 'groups' | 'games' | 'thumbnails' | 'apis') {
  for (const domain of ['roblox.com', 'roproxy.com']) {
    try {
      const response = await fetch(`https://${host}.${domain}${apiPath}`, {
        signal: AbortSignal.timeout(4500),
      });
      if (response.ok) return (await response.json()) as unknown;
    } catch {
      // Fall back to alternate host
    }
  }
  throw new Error('Roblox unavailable');
}

function extractPlaceId(input: string): string | null {
  const urlMatch = input.match(/roblox\.com\/(?:[a-z]{2}(?:-[a-z]{2})?\/)?games\/(\d+)/i);
  const candidate = urlMatch ? urlMatch[1] : /^\d{5,}$/.test(input.trim()) ? input.trim() : null;
  if (!candidate || !/^[1-9]\d*$/.test(candidate) || !Number.isSafeInteger(Number(candidate))) {
    return null;
  }
  return candidate;
}

async function lookupRobloxGame(input: string) {
  const placeId = extractPlaceId(input);
  if (!placeId) return null;

  try {
    const uniRes = (await robloxJson(`/universes/v1/places/${placeId}/universe`, 'apis')) as {
      universeId?: number | null;
    };
    const universeId = uniRes?.universeId ? String(uniRes.universeId) : '';
    if (!/^[1-9]\d*$/.test(universeId)) return null;

    const [gamesRes, iconsRes] = await Promise.allSettled([
      robloxJson(`/v1/games?universeIds=${universeId}&languageCode=en`, 'games') as Promise<{
        data?: Array<{
          name?: string;
          playing?: number;
          visits?: number;
          creator?: { type?: string; id?: number; name?: string; hasVerifiedBadge?: boolean };
        }>;
      }>,
      robloxJson(
        `/v1/games/icons?universeIds=${universeId}&returnPolicy=PlaceHolder&size=150x150&format=Png&isCircular=false`,
        'thumbnails'
      ) as Promise<{ data?: Array<{ imageUrl?: string }> }>,
    ]);

    if (gamesRes.status !== 'fulfilled') return null;
    const game = gamesRes.value?.data?.[0];
    if (!game) return null;

    const creatorType = String(game.creator?.type || '');
    const creatorId = game.creator?.id ? String(game.creator.id) : '';
    const creatorName = String(game.creator?.name || 'Unknown');
    const creatorVerified = game.creator?.hasVerifiedBadge === true;
    const iconUrl =
      iconsRes.status === 'fulfilled' && typeof iconsRes.value?.data?.[0]?.imageUrl === 'string'
        ? iconsRes.value.data[0].imageUrl
        : null;

    let groupName: string | null = null;
    let groupMembers: number | null = null;
    let groupOwner: string | null = null;

    if (creatorType === 'Group' && /^[1-9]\d*$/.test(creatorId)) {
      try {
        const group = (await robloxJson(`/v1/groups/${creatorId}`, 'groups')) as {
          name?: string;
          memberCount?: number;
          owner?: { username?: string; displayName?: string } | null;
        };
        groupName = typeof group.name === 'string' ? group.name : creatorName;
        groupMembers = typeof group.memberCount === 'number' ? group.memberCount : null;
        if (group.owner?.username) {
          groupOwner =
            group.owner.displayName && group.owner.displayName !== group.owner.username
              ? `${group.owner.displayName} (@${group.owner.username})`
              : `@${group.owner.username}`;
        }
      } catch {
        groupName = creatorName;
      }
    } else if (creatorType === 'User') {
      groupOwner = creatorName;
    }

    return {
      placeId,
      name: String(game.name || `Place ${placeId}`),
      playing: Number(game.playing || 0),
      visits: Number(game.visits || 0),
      creatorName,
      creatorVerified,
      groupName,
      groupMembers,
      groupOwner,
      iconUrl,
    };
  } catch {
    return null;
  }
}

export const Route = createFileRoute('/api/contact-request')({
  server: {
    handlers: {
      POST: async ({ request }) => {
        let body: Record<string, unknown> = {};
        try {
          body = (await request.json()) as Record<string, unknown>;
        } catch {
          return jsonResponse({ error: 'Invalid JSON body.' }, 400);
        }

        const game = clean(body.game, 200);
        const discord = clean(body.discord, 80);
        const mau = clean(body.mau, 60);
        const ccu = clean(body.ccu, 60);
        const payment = clean(body.payment, 40);
        const rate = clean(body.rate, 80);
        const notes = clean(body.notes, 1000);

        if (game.length < 2 || discord.length < 2 || !mau || !ccu || !ALLOWED_PAYMENTS.has(payment)) {
          return jsonResponse({ error: 'Please fill in all required fields accurately.' }, 400);
        }

        const now = Date.now();
        const forwarded = request.headers.get('x-forwarded-for') || 'unknown';
        const clientKey = forwarded.split(',')[0].trim();
        const cooldownUntil = cooldowns.get(clientKey) ?? 0;

        if (cooldownUntil > now) {
          const retryAfterSec = Math.max(1, Math.ceil((cooldownUntil - now) / 1000));
          return jsonResponse(
            {
              error: 'cooldown',
              retryAfterSec,
              message: `Please wait ${retryAfterSec}s before sending another request.`,
            },
            429,
            { 'Retry-After': String(retryAfterSec) }
          );
        }

        const webhookUrl = (process.env.DISCORD_WEBHOOK_URL || '').trim();
        if (!webhookUrl || !isAllowedWebhook(webhookUrl)) {
          return jsonResponse(
            {
              error: 'webhook_not_configured',
              message: 'Webhook is not configured yet. Please copy the message and DM bluzor. on Discord.',
            },
            503
          );
        }

        const robloxInfo = await lookupRobloxGame(game);

        const fields = [
          { name: 'Submitted Game', value: game, inline: false },
          { name: 'Discord Username', value: discord, inline: true },
          { name: 'Reported MAU', value: mau, inline: true },
          { name: 'Reported Avg. CCU', value: ccu, inline: true },
          { name: 'Payment Method', value: payment !== 'Free Plan' && rate ? `${payment} — ${rate}` : payment, inline: false },
        ];
        if (notes) fields.push({ name: 'Details / Needs', value: notes, inline: false });

        if (robloxInfo) {
          const verifiedMark = robloxInfo.creatorVerified ? ' ✓' : '';
          fields.push(
            {
              name: 'Roblox Game Link',
              value: `[${robloxInfo.name}](https://www.roblox.com/games/${robloxInfo.placeId})`,
              inline: false,
            },
            { name: 'Current CCU', value: robloxInfo.playing.toLocaleString('en-US'), inline: true },
            { name: 'Total Visits', value: robloxInfo.visits.toLocaleString('en-US'), inline: true }
          );
          if (robloxInfo.groupName) {
            const membersText =
              robloxInfo.groupMembers !== null
                ? `${robloxInfo.groupName}${verifiedMark} (${robloxInfo.groupMembers.toLocaleString('en-US')} members)`
                : `${robloxInfo.groupName}${verifiedMark}`;
            fields.push({ name: 'Group', value: membersText, inline: false });
          } else {
            fields.push({
              name: 'Creator',
              value: `${robloxInfo.creatorName}${verifiedMark}`,
              inline: true,
            });
          }
          if (robloxInfo.groupOwner) {
            fields.push({ name: 'Owner', value: robloxInfo.groupOwner, inline: true });
          }
        }

        const embed: Record<string, unknown> = {
          title: 'Management Request',
          color: 0xe11d48,
          fields,
          timestamp: new Date().toISOString(),
        };
        if (robloxInfo?.iconUrl) embed.thumbnail = { url: robloxInfo.iconUrl };

        try {
          const discordRes = await fetch(webhookUrl, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            signal: AbortSignal.timeout(5000),
            body: JSON.stringify({
              username: 'Rieta Kahashi~',
              content: `<@${OWNER_DISCORD_ID}>`,
              allowed_mentions: { users: [OWNER_DISCORD_ID] },
              embeds: [embed],
            }),
          });

          if (!discordRes.ok) {
            return jsonResponse(
              {
                error: 'webhook_failed',
                message: 'Could not deliver request to Discord right now. Please copy and DM bluzor. directly.',
              },
              502
            );
          }

          cooldowns.set(clientKey, now + COOLDOWN_MS);
          return jsonResponse({ ok: true, cooldownSec: 60 }, 200);
        } catch {
          return jsonResponse(
            {
              error: 'webhook_failed',
              message: 'Could not reach Discord right now. Please copy and DM bluzor. directly.',
            },
            502
          );
        }
      },
    },
  },
});
