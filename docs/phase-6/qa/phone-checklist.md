# Phone checklist for Rio

About 30 minutes on your iPhone with Expo Go. Use the latest live link. Home should show the newest version.

Tick each line, and if something looks wrong, tap **Report a problem** on Home, or tell me in the thread. A screenshot helps.

## Part 1: things only a phone can do (about 10 minutes)

- [ ] **Camera journey.** My Beauty > Journey > Add progress > Guided camera: 4 angles. It walks through four angles. The second time, last time's photo shows as a faint guide.
- [ ] **Photo from your library.** Add a journey photo from Photos instead.
- [ ] **License photo.** Switch to provider (test bar) > Studio > Verified badge. Add a photo of any card and send.
- [ ] **Before and after.** As provider, open a sample visit > Before and after > take both photos. Switch to client and approve.
- [ ] **Directions.** As client, open an upcoming visit > Directions. Apple Maps opens at the studio address.
- [ ] **Add to calendar.** On an upcoming visit, tap Add to calendar. The Calendar app offers to save it.
- [ ] **Share code by QR.** Client: My Beauty > Share. Provider on a second phone: Clients > Scan a client's code.
- [ ] **PDF export.** My Beauty > Privacy > Export as PDF. The share sheet opens a readable PDF.

## Part 2: the live backend (about 15 minutes)

Use the test tour: Home > Open the test tour (or the Tests button on the test bar) > Load sample data.

- [ ] **Sign up** with a new email. You land on the role choice.
- [ ] **Book** a sample provider. It confirms on its own within a few seconds.
- [ ] **Message** that provider. A reply arrives.
- [ ] **Share** your record with a sample provider. The provider opens it, and you see that in the history.
- [ ] **Review** a past sample visit. It shows with your first name only.
- [ ] **Role switch** to provider: Today, Calendar, Clients and Studio load without errors.
- [ ] **Booking limit:** request 4 bookings with the same provider without waiting. The 4th says you already have 3 waiting.
- [ ] **Remove sample data** from the test tour. The sample visits and messages go away.

## Part 2b: accessibility (about 5 minutes)

- [ ] Turn on **VoiceOver** (Settings > Accessibility). On Home, Book and Share, every button says what it does, and switches say on or off.
- [ ] Set **Larger Text** to the biggest size. Home, Visits and Studio still fit, with nothing cut off.

## Part 3: the admin site (about 5 minutes, needs your authenticator app)

- [ ] Sign in to the admin site. It asks for your 6-digit code before showing anything.
- [ ] Feedback, Reviews, License checks and Metrics pages load.
- [ ] Approve the license you sent in Part 1. The provider shows the Verified badge.

## Not yet testable

- **Push notifications** need the Edge Functions permission on the Supabase token (slice 2).
- **Android Expo Go** can't receive remote push at all. iPhone only for push.
