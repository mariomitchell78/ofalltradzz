import { clocksDiffer, deviceTimeZone, timeZoneAbbr } from '@ofalltradzz/schemas';

/** Visit times pass the business time zone. Without one, these use this phone's. */
export const formatTime = (iso: string | Date, timeZone?: string) => new Date(iso).toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit', timeZone });
export const formatDay = (d: string | Date, timeZone?: string) => new Date(d).toLocaleDateString(undefined, { weekday: 'short', month: 'short', day: 'numeric', timeZone });
/** " PST" when this phone's clock shows another time than the business's, otherwise nothing. */
export const zoneNote = (iso: string | Date, timeZone: string) => (clocksDiffer(iso, timeZone, deviceTimeZone()) ? ` ${timeZoneAbbr(iso, timeZone)}` : '');
