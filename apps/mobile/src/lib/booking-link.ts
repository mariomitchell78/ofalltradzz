/**
 * Public booking page, served by GitHub Pages from this repository (see
 * apps/booking-page). The hash keeps the handle out of server logs and needs no
 * server-side routing.
 */
export const BOOKING_PAGE_BASE = 'https://mariomitchell78.github.io/ofalltradzz/p/';
export const bookingPageUrl = (handle: string) => `${BOOKING_PAGE_BASE}#${handle}`;
export const bookingAppUrl = (handle: string) => `ofalltradzz://p/${handle}`;
export const bookingShareMessage = (name: string, handle: string) => `Book with ${name} on OFALLTRADZZ: ${bookingPageUrl(handle)}`;
