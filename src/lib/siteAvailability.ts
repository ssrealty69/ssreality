import { connectDB } from '@/lib/mongodb';
import Setting from '@/models/Setting';
import { setPersistent } from '@/lib/redis';

export interface SiteAvailabilitySettings {
  siteUnavailable: boolean;
  updatedAt: string;
}

export const SITE_AVAILABILITY_SETTING_KEY = 'site_availability_settings';
export const SITE_UNAVAILABLE_REDIS_KEY = 'site_unavailable:status';

export async function getSiteAvailability(): Promise<SiteAvailabilitySettings> {
  await connectDB();
  try {
    const record = await Setting.findOne({ key: SITE_AVAILABILITY_SETTING_KEY }).lean();
    if (!record || !record.value) {
      await setPersistent(SITE_UNAVAILABLE_REDIS_KEY, '0');
      return { siteUnavailable: false, updatedAt: new Date().toISOString() };
    }
    const parsed = JSON.parse(record.value);
    const siteUnavailable = Boolean(parsed?.siteUnavailable);
    await setPersistent(SITE_UNAVAILABLE_REDIS_KEY, siteUnavailable ? '1' : '0');
    return {
      siteUnavailable,
      updatedAt:
        parsed?.updatedAt ||
        (record as { updatedAt?: Date }).updatedAt?.toISOString() ||
        new Date().toISOString(),
    };
  } catch (error) {
    console.error('Error fetching site availability settings:', error);
    return { siteUnavailable: false, updatedAt: new Date().toISOString() };
  }
}

export async function saveSiteAvailability(siteUnavailable: boolean): Promise<SiteAvailabilitySettings> {
  await connectDB();
  const updated: SiteAvailabilitySettings = {
    siteUnavailable: Boolean(siteUnavailable),
    updatedAt: new Date().toISOString(),
  };

  await Setting.findOneAndUpdate(
    { key: SITE_AVAILABILITY_SETTING_KEY },
    { key: SITE_AVAILABILITY_SETTING_KEY, value: JSON.stringify(updated) },
    { upsert: true, returnDocument: 'after' }
  );

  await setPersistent(SITE_UNAVAILABLE_REDIS_KEY, updated.siteUnavailable ? '1' : '0');
  return updated;
}
