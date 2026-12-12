/*
 * The country this installation serves (REGION=india|us|uk). One codebase, three portals:
 * lawsap.in (India), lawsap.com (United States, and the country chooser), lawsap.online (United Kingdom).
 * Each runs as its own service with its own databases, so no chamber's data is shared across portals.
 * A region sets the default time zone, the zones a chamber may choose, money and date formats, languages,
 * and which India-only modules exist. REGISTRATION=closed keeps sign-ups shut until that country's
 * legal documents are ready.
 */
const R = {
  india: {
    id: 'india', country: 'India', site: 'https://lawsap.in', tz: 'Asia/Kolkata', zones: ['Asia/Kolkata'],
    currency: 'INR', symbol: '₹', locale: 'en-IN', langs: ['en', 'hi'],
    features: { copies: true, revenue: true, rti: true, library: true, drafting: true, hindi: true },
  },
  us: {
    id: 'us', country: 'United States', site: 'https://lawsap.com', tz: 'America/New_York',
    zones: ['America/New_York', 'America/Chicago', 'America/Denver', 'America/Phoenix', 'America/Los_Angeles', 'America/Anchorage', 'Pacific/Honolulu', 'America/Puerto_Rico'],
    currency: 'USD', symbol: '$', locale: 'en-US', langs: ['en'],
    features: { copies: false, revenue: false, rti: false, library: false, drafting: false, hindi: false },
  },
  uk: {
    id: 'uk', country: 'United Kingdom', site: 'https://lawsap.online', tz: 'Europe/London', zones: ['Europe/London'],
    currency: 'GBP', symbol: '£', locale: 'en-GB', langs: ['en'],
    features: { copies: false, revenue: false, rti: false, library: false, drafting: false, hindi: false },
  },
};
export const REGIONS = Object.keys(R);
export const REGION = R[process.env.REGION] || R.india;
export const REGISTRATION_OPEN = process.env.REGISTRATION !== 'closed';
export const PORTALS = REGIONS.map((k) => ({ id: k, country: R[k].country, site: R[k].site }));
export const validZone = (z) => REGION.zones.includes(z);
/** what the browser needs to know about the country */
export const regionInfo = () => ({ id: REGION.id, country: REGION.country, currency: REGION.currency, symbol: REGION.symbol,
  locale: REGION.locale, langs: REGION.langs, features: REGION.features, zones: REGION.zones, tz: REGION.tz,
  registration: REGISTRATION_OPEN, portals: PORTALS });
