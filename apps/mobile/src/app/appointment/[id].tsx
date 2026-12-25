import { useState } from 'react';
import { Linking, Platform, ScrollView, View } from 'react-native';
import { useConfirmAttendance, useVisitDetails, visitErrorMessage } from '@/lib/visit';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { bookingErrorMessage, isUpcoming, statusLabel, type AppointmentStatus } from '@/lib/booking';
import { useAuth } from '@/lib/auth';
import { useAppointment, useAppointmentHistory, useBookingActions, useProviderProfile } from '@/lib/use-booking';
import { Banner, Button, EmptyState, Loading, Text, TextField } from '@/ui/components';
import { Card, Header, Overline } from '@/ui/record';
import { formatDay, formatTime, StatusTag, zoneNote } from '@/ui/booking';
import { fontFiles, useTheme } from '@/ui/theme';
import { shareAppointmentToCalendar } from '@/lib/calendar-file';
import { turnOnVisitReminders } from '@/lib/reminders';
import { messagingErrorMessage } from '@/lib/messaging';
import { useOpenConversation } from '@/lib/use-messaging';
import { RebookCard } from '@/ui/rebook';
import { PillButton } from '@/ui/record';
import { providerAccess } from '@/lib/sharing';
import { useClientGrants, useProviderGrants, useRevoke, useShareForBooking } from '@/lib/use-sharing';
import { EarlierAccess, sectionNames } from '@/ui/sharing';
import { useRecord } from '@/lib/use-record';
import { recordSections, sectionIsFilled } from '@ofalltradzz/schemas';

/** One appointment, with the actions that fit the viewer's role and its status. */
export default function AppointmentScreen() {
  const t = useTheme();
  const router = useRouter();
  const { user } = useAuth();
  const { id, fresh } = useLocalSearchParams<{ id: string; as?: string; fresh?: string }>();
  const visit = useAppointment(id);
  const a = visit.data;
  // Which side you are on comes from the visit, not from the link.
  const as = a && a.providerId === user?.id ? 'provider' : 'client';
  const history = useAppointmentHistory(a?.id);
  const actions = useBookingActions();
  const grants = useProviderGrants();
  const [cancelling, setCancelling] = useState(false);
  const [reason, setReason] = useState('');
  // `status`: the message is about reaching this status, so it shows only while the visit is in it.
  const [msg, setMsg] = useState<{ tone: 'success' | 'danger'; text: string; status?: AppointmentStatus } | null>(null);
  const openConv = useOpenConversation();
  const profile = useProviderProfile(a?.providerId);
  const details = useVisitDetails(a && a.clientId ? a.id : undefined);
  const confirm = useConfirmAttendance();
  const record = useRecord();
  const shareForBooking = useShareForBooking();
  const myGrants = useClientGrants();
  const revoke = useRevoke();
  const filled = recordSections.filter((s) => (record.data ?? []).some((e) => e.section === s.key && e.kind === 'profile' && sectionIsFilled(e.data))).map((s) => s.key);

  if (visit.isPending) return <Loading />;
  if (!a) {
    return (
      <SafeAreaView style={{ flex: 1, backgroundColor: t.colors.bg.screen, padding: 20 }}>
        <Header title="Appointment" />
        {visit.isError ? (
          <EmptyState title="We could not load this appointment" body="Check your connection and try again. Your booking has not changed." action={{ label: 'Try again', onPress: () => void visit.refetch() }} />
        ) : (
          <EmptyState title="This appointment isn't available" body="It may have been removed, or it belongs to another account." action={{ label: 'Go to home', onPress: () => router.replace('/') }} />
        )}
      </SafeAreaView>
    );
  }

  const upcoming = isUpcoming(a);
  const { forVisit, earlier } = providerAccess(as === 'client' ? myGrants.data ?? [] : [], a.providerId, a.id);
  const dueToFinish = a.status === 'confirmed' && new Date(a.startsAt).getTime() < Date.now() + 24 * 3600_000;
  const zone = zoneNote(a.startsAt, a.timezone);
  // What a new booking says depends on where it stands now, not on how this screen was opened.
  const booked = !fresh || !upcoming || as !== 'client' ? null : a.status === 'pending' ? 'Request sent. You will see here when it is confirmed.' : 'You are booked.';
  const run = async (fn: () => Promise<unknown>, ok: string, status: AppointmentStatus) => {
    setMsg(null);
    try {
      await fn();
      setMsg({ tone: 'success', text: ok, status });
    } catch (e) {
      setMsg({ tone: 'danger', text: bookingErrorMessage(e) });
    }
  };

  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: t.colors.bg.screen }}>
      <ScrollView contentContainerStyle={{ padding: 20, gap: 14 }} keyboardShouldPersistTaps="handled">
        <Header title="Appointment" />
        {booked ? <Banner tone="success">{booked}</Banner> : null}
        <Card>
          <View style={{ gap: 6 }}>
            <StatusTag status={a.status} />
            <Text variant="title2" style={{ fontFamily: fontFiles.display }}>{a.serviceName}</Text>
            <Text>{formatDay(a.startsAt, a.timezone)}, {formatTime(a.startsAt, a.timezone)} to {formatTime(a.endsAt, a.timezone)}{zone}</Text>
            {zone ? <Text variant="footnote" tone="secondary">{formatDay(a.startsAt)}, {formatTime(a.startsAt)} on your clock</Text> : null}
            <Text tone="secondary">{as === 'client' ? `with ${a.providerName}` : a.clientName}</Text>
            {a.clientNote ? <Text variant="footnote" tone="secondary">Note: {a.clientNote}</Text> : null}
            {a.status === 'cancelled' && a.cancelReason ? <Text variant="footnote" tone="secondary">Reason: {a.cancelReason}</Text> : null}
          </View>
        </Card>
        {msg && (!msg.status || msg.status === a.status) ? <Banner tone={msg.tone}>{msg.text}</Banner> : null}
        {as === 'provider' && upcoming && details.data?.clientConfirmedAt ? <Banner tone="success">{a.clientName} confirmed they're coming.</Banner> : null}
        {as === 'client' && upcoming && a.status === 'confirmed' && a.movedFrom ? (
          <Card>
            <View style={{ gap: 10 }}>
              <Overline>New time</Overline>
              <Text accessibilityLiveRegion="polite">{a.providerName} moved this visit from {formatDay(a.movedFrom, a.timezone)} at {formatTime(a.movedFrom, a.timezone)} to {formatDay(a.startsAt, a.timezone)} at {formatTime(a.startsAt, a.timezone)}{zone}. Does that work for you?</Text>
              <Button label="Yes, that works" loading={actions.acceptNewTime.isPending} onPress={() => run(() => actions.acceptNewTime.mutateAsync({ id: a.id, startsAt: a.startsAt }), `${a.providerName} will see that the new time works.`, 'confirmed')} />
              <Text variant="footnote" tone="secondary">If it does not, move or cancel the visit below. It stays booked until you do.</Text>
            </View>
          </Card>
        ) : null}
        {as === 'provider' && upcoming && a.status === 'confirmed' && a.movedFrom ? <Banner tone="info">You moved this visit. {a.clientName} has not said yet whether the new time works.</Banner> : null}
        {as === 'client' && upcoming && a.status === 'confirmed' && !a.movedFrom ? (
          details.data?.clientConfirmedAt
            ? <Banner tone="success">You told {a.providerName} you'll be there.</Banner>
            : <Button label="I'll be there" loading={confirm.isPending} onPress={() => void confirm.mutateAsync(a.id).then(() => setMsg(null)).catch((e) => setMsg({ tone: 'danger', text: visitErrorMessage(e) }))} />
        ) : null}
        {as === 'client' && upcoming && details.data ? (
          <Card>
            <View style={{ gap: 8 }}>
              <Overline>Before you go</Overline>
              {details.data.prepNote ? <Text>{details.data.prepNote}</Text> : null}
              {a.status === 'pending' ? <Text variant="footnote" tone="secondary">The address and arrival tips show here once {a.providerName} confirms.</Text> : null}
              <View style={{ flexDirection: 'row', gap: 8, flexWrap: 'wrap' }}>
                <PillButton label="Take this week's journey photos" onPress={() => router.push('/journey/new')} />
              </View>
            </View>
          </Card>
        ) : null}
        {as === 'client' && upcoming ? (
          <Card>
            <View style={{ gap: 8 }}>
              <Overline>Your record and this visit</Overline>
              {myGrants.isError ? <Text tone="secondary">We could not check what is shared. See Privacy for who has access.</Text> : null}
              {myGrants.isSuccess ? (
                <Text accessibilityLiveRegion="polite" tone={forVisit ? 'primary' : 'secondary'}>
                  {forVisit
                    ? `Shared with ${a.providerName} for this visit: ${sectionNames(forVisit)}. It ends 12 hours after the visit, or sooner if the visit is cancelled or declined.`
                    : `Not shared for this visit.${filled.length > 0 ? ` You can share ${recordSections.filter((s) => filled.includes(s.key)).map((s) => s.label).join(', ')}, without photos.` : ''}`}
                </Text>
              ) : null}
              {earlier.length > 0 ? <EarlierAccess name={a.providerName} grants={earlier} note="Cancelling this visit won't end it." /> : null}
              {myGrants.isSuccess ? (
                <View style={{ flexDirection: 'row', gap: 8, flexWrap: 'wrap' }}>
                  {forVisit ? (
                    <PillButton
                      label={revoke.isPending ? 'Stopping…' : 'Stop sharing for this visit'}
                      onPress={() => { if (!revoke.isPending) void revoke.mutateAsync(forVisit.id).then(() => setMsg(null)).catch(() => setMsg({ tone: 'danger', text: 'We could not stop sharing. Please try again.' })); }}
                    />
                  ) : null}
                  {!forVisit && filled.length > 0 ? (
                    <PillButton
                      label="Share my record with this visit"
                      onPress={() => void shareForBooking.mutateAsync({ booking: { id: a.id, providerId: a.providerId, endsAt: a.endsAt }, sections: filled }).then(() => setMsg(null)).catch((e) => setMsg({ tone: 'danger', text: e instanceof Error ? e.message : 'Could not share your record' }))}
                    />
                  ) : null}
                  {!forVisit && earlier.length === 0 ? <PillButton label="Choose what to share" onPress={() => router.push('/share')} /> : null}
                </View>
              ) : null}
            </View>
          </Card>
        ) : null}
        {as === 'client' && upcoming && (details.data?.addressLine || details.data?.arrivalNote) ? (
          <Card>
            <View style={{ gap: 8 }}>
              <Overline>Where</Overline>
              {details.data.addressLine ? <Text>{details.data.addressLine}</Text> : null}
              {details.data.arrivalNote ? <Text variant="footnote" tone="secondary">{details.data.arrivalNote}</Text> : null}
              {details.data.addressLine ? <PillButton label="Directions" onPress={() => {
                const q = encodeURIComponent(details.data!.addressLine!);
                void Linking.openURL(Platform.OS === 'ios' ? `https://maps.apple.com/?q=${q}` : `https://www.google.com/maps/search/?api=1&query=${q}`);
              }} /> : null}
            </View>
          </Card>
        ) : null}
        {(as === 'client' || a.clientId) && a.status !== 'declined' ? (
          <Button label={`Message ${as === 'client' ? a.providerName : a.clientName}`} variant="secondary" loading={openConv.isPending} onPress={async () => {
            setMsg(null);
            try {
              const conv = await openConv.mutateAsync({ otherId: as === 'client' ? a.providerId : a.clientId!, as });
              router.push({ pathname: '/thread/[id]', params: { id: conv } });
            } catch (e) {
              setMsg({ tone: 'danger', text: messagingErrorMessage(e) });
            }
          }} />
        ) : null}

        {as === 'provider' && a.status === 'pending' ? (
          <View style={{ gap: 10 }}>
            <Button label="Approve request" loading={actions.respond.isPending} onPress={() => run(() => actions.respond.mutateAsync({ id: a.id, accept: true }), 'Approved. The client sees it as confirmed.', 'confirmed')} />
            <Button label="Decline" variant="secondary" onPress={() => run(() => actions.respond.mutateAsync({ id: a.id, accept: false }), 'Declined.', 'declined')} />
          </View>
        ) : null}

        {as === 'provider' && dueToFinish ? (
          <View style={{ gap: 10 }}>
            <Overline>At the visit</Overline>
            <Button label="Check in with their code" onPress={() => router.push('/scan')} />
            <Button label="Mark completed" variant="secondary" loading={actions.finish.isPending} onPress={() => run(() => actions.finish.mutateAsync({ id: a.id, status: 'completed' }), 'Marked completed. You can add a visit note below.', 'completed')} />
            <Button label="Mark no-show" variant="secondary" onPress={() => run(() => actions.finish.mutateAsync({ id: a.id, status: 'no_show' }), 'Marked as a no-show.', 'no_show')} />
          </View>
        ) : null}

        {as === 'provider' && a.status === 'completed' ? (
          <>
            <RebookCard a={a} />
            {(() => {
              const g = a.clientId ? (grants.data ?? []).find((x) => x.isActive && x.otherId === a.clientId) : undefined;
              return g
                ? <Button label="Add a visit note" onPress={() => router.push({ pathname: '/shared/[grant]', params: { grant: g.id } })} />
                : a.clientId ? <Text variant="footnote" tone="secondary">To add a visit note, ask {a.clientName} to share their record with you.</Text> : null;
            })()}
            <View style={{ flexDirection: 'row', gap: 8, flexWrap: 'wrap' }}>
              {a.providerClientId ? <PillButton label="Add formula" onPress={() => router.push({ pathname: '/clients/formula', params: { pc: a.providerClientId!, appt: a.id } })} /> : null}
              {a.clientId ? <PillButton label="Before and after" onPress={() => router.push({ pathname: '/business/before-after', params: { client: a.clientId!, name: a.clientName, appt: a.id } })} /> : null}
              <PillButton label="Record a tip" onPress={() => router.push({ pathname: '/business/revenue', params: { add: 'tip', appt: a.id } })} />
              {a.providerClientId ? <PillButton label="Client profile" onPress={() => router.push({ pathname: '/clients/[id]', params: { id: a.providerClientId! } })} /> : null}
            </View>
          </>
        ) : null}

        {as === 'client' && a.status === 'confirmed' && upcoming ? (
          <View style={{ gap: 10 }}>
            <Button label="Add to calendar" variant="secondary" onPress={() => shareAppointmentToCalendar({ id: a.id, title: `${a.serviceName} with ${a.providerName}`, start: new Date(a.startsAt), end: new Date(a.endsAt), location: details.data?.addressLine ?? ([profile.data?.city, profile.data?.region].filter(Boolean).join(', ') || null) })} />
            <Button label="Remind me" variant="secondary" onPress={async () => {
              const r = await turnOnVisitReminders(user!.id, new Date(a.startsAt), a.timezone, a.serviceName, a.providerName);
              setMsg({ tone: r === 'scheduled' ? 'success' : 'danger', text: { scheduled: "We'll remind you the evening before and 2 hours before.", denied: 'Allow notifications in Settings to get reminders.', past: 'It is too close to remind you.', unsupported: 'Reminders work in the phone app.', off: 'Turn on Bookings in Notifications to get reminders.', error: 'We could not turn on reminders. Please try again.' }[r] });
            }} />
          </View>
        ) : null}

        {upcoming && !cancelling ? (
          <View style={{ gap: 10 }}>
            <Button label="Move to another time" variant="secondary" onPress={() => a.serviceId && router.push({ pathname: '/book', params: { service: a.serviceId, provider: a.providerId, reschedule: a.id, as } })} />
            <Button label="Cancel appointment" variant="secondary" onPress={() => setCancelling(true)} />
          </View>
        ) : null}
        {cancelling ? (
          <Card>
            <View style={{ gap: 10 }}>
              {as === 'client' ? <Text variant="footnote" tone="secondary">{profile.data?.cancellationPolicy ?? 'No cancellation policy listed.'}</Text> : null}
              <TextField label="Reason (optional)" value={reason} onChangeText={setReason} maxLength={300} />
              <Button label="Confirm cancellation" loading={actions.cancel.isPending} onPress={() => run(async () => { await actions.cancel.mutateAsync({ id: a.id, reason: reason.trim() || null }); setCancelling(false); }, 'Cancelled.', 'cancelled')} />
              <Button label="Keep appointment" variant="secondary" onPress={() => setCancelling(false)} />
            </View>
          </Card>
        ) : null}

        {as === 'client' && (a.status === 'completed' || a.status === 'cancelled' || a.status === 'declined') && a.serviceId ? (
          <Button label="Book again" onPress={() => router.push({ pathname: '/book', params: { service: a.serviceId!, provider: a.providerId } })} />
        ) : null}

        <Overline>History</Overline>
        {(history.data ?? []).map((h, i) => (
          <Text key={i} variant="footnote" tone="secondary">
            {formatDay(h.at)} {formatTime(h.at)}: {statusLabel[h.status]}{i > 0 ? ` for ${formatDay(h.startsAt, a.timezone)} ${formatTime(h.startsAt, a.timezone)}${zone}` : ''}{h.byMe ? ' (you)' : ''}
          </Text>
        ))}
      </ScrollView>
    </SafeAreaView>
  );
}
