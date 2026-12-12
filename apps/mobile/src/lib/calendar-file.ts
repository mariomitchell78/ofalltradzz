import { File, Paths } from 'expo-file-system';
import * as Sharing from 'expo-sharing';
import { Platform } from 'react-native';

const stamp = (d: Date) => d.toISOString().replace(/[-:]/g, '').replace(/\.\d{3}/, '');
const esc = (s: string) => s.replace(/\\/g, '\\\\').replace(/[,;]/g, (c) => `\\${c}`).replace(/\n/g, '\\n');

/** A standard calendar file (RFC 5545) for one appointment. */
export function appointmentIcs(a: { id: string; title: string; start: Date; end: Date; location?: string | null; notes?: string | null }): string {
  return [
    'BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//OFALLTRADZZ//Booking//EN', 'BEGIN:VEVENT',
    `UID:${a.id}@ofalltradzz`, `DTSTAMP:${stamp(new Date())}`, `DTSTART:${stamp(a.start)}`, `DTEND:${stamp(a.end)}`,
    `SUMMARY:${esc(a.title)}`, ...(a.location ? [`LOCATION:${esc(a.location)}`] : []), ...(a.notes ? [`DESCRIPTION:${esc(a.notes)}`] : []),
    'END:VEVENT', 'END:VCALENDAR', '',
  ].join('\r\n');
}

/** Opens the share sheet with the calendar file, so it can be added to any calendar app. */
export async function shareAppointmentToCalendar(a: Parameters<typeof appointmentIcs>[0]) {
  const text = appointmentIcs(a);
  const name = `appointment-${a.start.toISOString().slice(0, 10)}.ics`;
  if (Platform.OS === 'web') {
    const link = document.createElement('a');
    link.href = URL.createObjectURL(new Blob([text], { type: 'text/calendar' }));
    link.download = name;
    link.click();
    return;
  }
  const f = new File(Paths.cache, name);
  if (f.exists) f.delete();
  f.create();
  await f.write(text);
  await Sharing.shareAsync(f.uri, { mimeType: 'text/calendar', UTI: 'public.calendar-event', dialogTitle: 'Add to calendar' });
}
