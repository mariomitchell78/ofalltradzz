# Privacy answers (draft)

Matched to what the database stores today. "Linked" means tied to the account. Nothing is used for tracking, sold, or shared with advertisers. Re-check before each submission if a feature adds new data.

## Apple App Privacy

| Data type | Collected | Linked to user | Used for tracking | Purpose |
| --- | --- | --- | --- | --- |
| Name | Yes | Yes | No | App functionality |
| Email address | Yes | Yes | No | App functionality (sign-in) |
| Phone number | Only if a provider adds it to their client list | Yes | No | App functionality |
| Health (allergies and sensitivities in the record) | Yes | Yes | No | App functionality |
| Photos | Yes (progress, before and after, portfolio, license) | Yes | No | App functionality |
| Other user content (record notes, messages, reviews) | Yes | Yes | No | App functionality |
| Product interaction (screens used) | Yes, unless the user turns off "Share usage stats" | Yes | No | Analytics (first-party only) |
| Device ID (push token) | Yes, if notifications are allowed | Yes | No | App functionality |
| Crash data | Planned in slice 7 (our own table) | Yes | No | App functionality |
| Location, contacts, browsing, purchases, financial info | No | | | |

## Google Play data safety

- **Collected:** name, email, phone (provider-entered), health info (allergies and sensitivities), photos, messages, other user-generated content, app interactions, device or other IDs (push token).
- **Shared with third parties:** No. (Supabase hosts the database and Expo delivers push notifications; both act as processors.)
- **Encrypted in transit:** Yes.
- **Users can ask for deletion:** Yes, in the app.
- **Optional:** photos, phone number, usage stats. **Required:** name and email.
