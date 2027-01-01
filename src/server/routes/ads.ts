import { Router } from 'express';
import { and, desc, eq, isNull, lte, gte, or, sql } from 'drizzle-orm';
import { db } from '../../db/index.ts';
import { advertisementEvents, advertisements } from '../../db/schema.ts';
import { getSettingValue } from '../../db/seed.ts';

export const adsRouter = Router();

adsRouter.get('/', async (req, res) => {
  try {
    const adsEnabled = await getSettingValue('adsEnabled', 'true');
    if (adsEnabled !== 'true') {
      res.json({ ad: null });
      return;
    }

    const placement = String(req.query['placement'] ?? '').trim();
    if (!placement) {
      res.json({ ad: null });
      return;
    }

    const now = new Date();
    const [ad] = await db
      .select()
      .from(advertisements)
      .where(
        and(
          eq(advertisements.placement, placement),
          eq(advertisements.isActive, true),
          or(isNull(advertisements.startsAt), lte(advertisements.startsAt, now)),
          or(isNull(advertisements.endsAt), gte(advertisements.endsAt, now)),
        ),
      )
      .orderBy(desc(advertisements.updatedAt))
      .limit(1);

    res.json({ ad: ad ?? null });
  } catch (error) {
    console.error('Ad fetch error:', error);
    res.json({ ad: null });
  }
});

adsRouter.post('/:id/event', async (req, res) => {
  try {
    const id = Number(req.params.id);
    const eventType = String(req.body?.['eventType'] ?? '');
    if (!id || (eventType !== 'impression' && eventType !== 'click')) {
      res.status(400).json({ error: 'Invalid advertisement event.' });
      return;
    }

    await Promise.all([
      db
        .update(advertisements)
        .set(
          eventType === 'impression'
            ? { impressions: sql`${advertisements.impressions} + 1` }
            : { clicks: sql`${advertisements.clicks} + 1` },
        )
        .where(eq(advertisements.id, id)),
      db.insert(advertisementEvents).values({
        advertisementId: id,
        eventType,
      }),
    ]);

    res.json({ ok: true });
  } catch (error) {
    console.error('Ad event tracking error:', error);
    res.status(500).json({ error: 'Failed to record advertisement event.' });
  }
});
