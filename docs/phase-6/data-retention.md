# What account deletion removes, and what stays

**Status: draft for legal review. Nobody with legal training has approved this.** The rows marked "needs approval" are Rio's and the lawyer's to decide.

Deletion is in the app: Privacy > Delete my account for clients, Studio > Delete my account for providers. The server steps are in `supabase/functions/delete-account` and `prepare_account_deletion()`.

## Removed at once

| Data | How |
| --- | --- |
| Sign-in account, name, email, roles, sessions, push tokens | Deleted. The old session is refused |
| Beauty record, every version, provider notes in it | Deleted |
| Share codes, active and expired shares, access log | Deleted. Providers lose access |
| Journey photos, message photos, license photos, portfolio photos, before-and-after pairs of the person | Files deleted from storage, not only their database rows |
| Conversations | Deleted for both people |
| Reviews the person wrote, waitlist entries, problem reports to us (Report a problem) | Deleted |
| Upcoming visits | Cancelled, and the other person is told |
| A provider's business: profile, services, hours, client list, formulas, revenue, visits | Deleted |

## Kept, without the person's name

| Data | Why | Needs approval |
| --- | --- | --- |
| Past visits in the provider's calendar: "Deleted client", service, time, price | The provider's business records | Yes |
| The provider's formulas for that client | The provider's work. They sit under "Deleted client" | Yes |
| Visit notes a deleted provider wrote | They belong to the client's record | Yes |
| Reports to our staff about abuse, with the text of the report | Safety. The link to the account is removed, but the text could name someone | Yes, with a time limit |
| Staff audit log: the internal id of a deleted staff account | The log must never change | Yes |
| One line per deletion: date, client or provider, number of visits and files | Proof that deletion works | No personal data |

## Kept, with the person's details

| Data | Why | Needs approval |
| --- | --- | --- |
| A contact the provider typed in or imported: name, email, phone, private note | The provider had it before, or without, this app. It is only unlinked from the account | **Yes. This is the main open question** |
| The cancellation alert sent to the other person, which names the deleted person | They must know whose visit was cancelled. Removed after 30 days | Yes |
| Database backups | Backups can't be edited. They expire on the schedule of the Supabase plan. The test project's free plan has no backups we can restore | Yes, with the production plan |

## Photos the client says no to

When a client declines or withdraws a before-and-after pair, both photo files are deleted within the hour, including the provider's private originals. A link opened just before can work for up to 5 more minutes. After any deletion, the public address of a portfolio photo can keep working for up to about an hour on Supabase's free plan, and a minute on a paid plan. A browser may keep its own copy. **Needs approval:** the alternative is to let the provider keep the originals.

## Not covered yet

- Copies the provider made outside the app (screenshots, exports) are out of our control.
- Sign in with Apple needs its token revoked on deletion. This comes with the store builds.
- Minors: there is no age check yet.
