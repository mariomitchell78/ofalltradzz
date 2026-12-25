/**
 * Database types for supabase/migrations (Phase 1 identity, Phase 2 record).
 * Hand-written until a Supabase project exists; then replaced by
 * `supabase gen types typescript` in CI, which fails on drift.
 */
import type { AppRole, RecordSectionKey } from '@ofalltradzz/schemas';

type AuthorRole = 'client' | 'provider';
type EntrySource = 'client' | 'provider' | 'import';
type EntryKind = 'profile' | 'note';
type ShareDuration = 'visit' | '30d' | 'until_revoked';
type AccessAction = 'redeem' | 'share_booking' | 'view_record' | 'view_photos' | 'add_note' | 'revoke' | 'revoke_visit_cancelled' | 'revoke_visit_declined' | 'revoke_replaced';
type PhotoAngle = 'front' | 'back' | 'left' | 'right';
type InviteKind = 'claim' | 'stylist';
type ReportReason = 'spam' | 'harassment' | 'inappropriate' | 'safety' | 'other';
export type AppointmentStatus = 'pending' | 'confirmed' | 'declined' | 'cancelled' | 'completed' | 'no_show';

type Timestamp = string;
type Json = string | number | boolean | null | { [key: string]: Json | undefined } | Json[];

export type ProductCategory = 'color' | 'developer' | 'lightener' | 'treatment' | 'styling' | 'care' | 'lash' | 'nail' | 'skin' | 'other';
export type RevenueKind = 'tip' | 'cash' | 'product' | 'other';
export type PaidPlan = 'pro' | 'studio';
export type Plan = 'free' | PaidPlan;
type Table<Row, Insert = Partial<Row>, Update = Partial<Row>> = {
  Row: Row;
  Insert: Insert;
  Update: Update;
  Relationships: [];
};

export type Database = {
  public: {
    Tables: {
      profiles: Table<{ id: string; display_name: string | null; avatar_path: string | null; analytics_opt_out: boolean; created_at: Timestamp; updated_at: Timestamp }, never, { display_name?: string | null; avatar_path?: string | null; analytics_opt_out?: boolean }>;
      user_roles: Table<{ user_id: string; role: AppRole; granted_by: string | null; granted_at: Timestamp }, never, never>;
      client_profiles: Table<{ user_id: string; service_interests: string[]; onboarding_completed_at: Timestamp | null; created_at: Timestamp; updated_at: Timestamp }, never, { service_interests?: string[]; onboarding_completed_at?: Timestamp | null }>;
      provider_profiles: Table<
        { user_id: string; business_name: string | null; bio: string | null; city: string | null; region: string | null; country: string; is_public: boolean; specialties: RecordSectionKey[]; cancellation_policy: string | null; timezone: string; instant_book: boolean; min_notice_minutes: number; booking_window_days: number; verified_at: Timestamp | null; verified_by: string | null; handle: string | null; started_year: number | null; instagram_handle: string | null; theme: string; created_at: Timestamp; updated_at: Timestamp },
        never,
        { business_name?: string | null; bio?: string | null; city?: string | null; region?: string | null; country?: string; is_public?: boolean; specialties?: RecordSectionKey[]; cancellation_policy?: string | null; timezone?: string; instant_book?: boolean; min_notice_minutes?: number; booking_window_days?: number; handle?: string | null; started_year?: number | null; address_line?: string | null; arrival_note?: string | null; instagram_handle?: string | null; theme?: string }
      >;
      services: Table<
        { id: string; provider_id: string; name: string; description: string | null; category: RecordSectionKey | null; duration_minutes: number; buffer_minutes: number; price_cents: number | null; price_from: boolean; active: boolean; sort: number; prep_note: string | null; price_max_cents: number | null; duration_varies: boolean; created_at: Timestamp; updated_at: Timestamp },
        { provider_id: string; name: string; prep_note?: string | null; description?: string | null; category?: RecordSectionKey | null; duration_minutes: number; buffer_minutes?: number; price_cents?: number | null; price_from?: boolean; active?: boolean; sort?: number; price_max_cents?: number | null; duration_varies?: boolean },
        { name?: string; description?: string | null; category?: RecordSectionKey | null; duration_minutes?: number; buffer_minutes?: number; price_cents?: number | null; price_from?: boolean; active?: boolean; sort?: number; prep_note?: string | null; updated_at?: Timestamp; price_max_cents?: number | null; duration_varies?: boolean }
      >;
      availability_rules: Table<{ id: string; provider_id: string; weekday: number; start_time: string; end_time: string }, never, never>;
      time_off: Table<{ id: string; provider_id: string; starts_at: Timestamp; ends_at: Timestamp; note: string | null }, { provider_id: string; starts_at: Timestamp; ends_at: Timestamp; note?: string | null }, never>;
      appointments: Table<{ id: string; provider_id: string; client_id: string | null; provider_client_id: string | null; client_name: string; service_id: string | null; service_name: string; starts_at: Timestamp; ends_at: Timestamp; blocked_until: Timestamp; status: AppointmentStatus; client_note: string | null; created_by: string | null; cancelled_by: string | null; cancel_reason: string | null; price_cents: number | null; client_confirmed_at: Timestamp | null; moved_from: Timestamp | null; created_at: Timestamp; updated_at: Timestamp }, never, never>;
      appointment_status_history: Table<{ id: number; appointment_id: string; status: AppointmentStatus; starts_at: Timestamp; changed_by: string | null; note: string | null; created_at: Timestamp }, never, never>;
      conversations: Table<{ id: string; client_id: string; provider_id: string; created_at: Timestamp; last_message_at: Timestamp | null }, never, never>;
      messages: Table<{ id: string; conversation_id: string; sender_id: string | null; kind: 'text' | 'appointment' | 'photo'; body: string | null; appointment_id: string | null; photo_path: string | null; created_at: Timestamp }, never, never>;
      conversation_reads: Table<{ conversation_id: string; user_id: string; last_read_at: Timestamp }, never, never>;
      reports: Table<{ id: string; reporter_id: string | null; reported_id: string | null; conversation_id: string | null; message_id: string | null; reason: ReportReason; details: string | null; status: 'open' | 'actioned' | 'dismissed'; resolution_note: string | null; handled_by: string | null; handled_at: Timestamp | null; created_at: Timestamp }, never, never>;
      products: Table<{ id: string; created_by: string | null; brand: string; name: string; category: ProductCategory; contains: string[]; hidden_at: Timestamp | null; created_at: Timestamp }, never, never>;
      formulas: Table<{ id: string; provider_id: string; provider_client_id: string; appointment_id: string | null; items: Json; processing_minutes: number | null; notes: string | null; created_at: Timestamp }, { provider_id: string; provider_client_id: string; appointment_id?: string | null; items: Json; processing_minutes?: number | null; notes?: string | null }, never>;
      waitlist: Table<{ id: string; provider_id: string; client_id: string; service_id: string; from_date: string; to_date: string; note: string | null; opened_at: Timestamp | null; created_at: Timestamp }, never, never>;
      revenue_entries: Table<{ id: string; provider_id: string; kind: RevenueKind; amount_cents: number; occurred_on: string; note: string | null; appointment_id: string | null; created_at: Timestamp }, { provider_id: string; kind: RevenueKind; amount_cents: number; occurred_on: string; note?: string | null; appointment_id?: string | null }, never>;
      pro_interest: Table<{ user_id: string; plan: 'pro' | 'studio'; created_at: Timestamp }, { user_id: string; plan: 'pro' | 'studio' }, never>;
      plan_grants: Table<{ id: string; user_id: string; plan: PaidPlan; source: 'trial' | 'admin' | 'referral'; starts_at: Timestamp; ends_at: Timestamp; granted_by: string | null; reason: string | null; created_at: Timestamp }, never, never>;
      push_tokens: Table<{ token: string; user_id: string; platform: 'ios' | 'android'; created_at: Timestamp; last_seen_at: Timestamp }, never, never>;
      notification_prefs: Table<{ user_id: string; booking: boolean; messages: boolean; waitlist: boolean; rebook: boolean; updated_at: Timestamp }, { user_id: string; booking?: boolean; messages?: boolean; waitlist?: boolean; rebook?: boolean }, { booking?: boolean; messages?: boolean; waitlist?: boolean; rebook?: boolean; updated_at?: Timestamp }>;
      account_suspensions: Table<{ user_id: string; reason: string; suspended_by: string | null; suspended_at: Timestamp }, never, never>;
      referral_codes: Table<{ user_id: string; code: string; created_at: Timestamp }, never, never>;
      referrals: Table<{ id: string; referrer_id: string | null; referred_id: string; code: string; status: 'pending' | 'rewarded' | 'capped'; created_at: Timestamp; rewarded_at: Timestamp | null }, never, never>;
      survey_responses: Table<{ id: string; user_id: string | null; survey: 'client_value_v1'; answers: Json; created_at: Timestamp }, never, never>;
      reviews: Table<{ id: string; appointment_id: string; provider_id: string; client_id: string; rating: number; body: string | null; tags: string[]; reply: string | null; replied_at: Timestamp | null; hidden_at: Timestamp | null; hidden_reason: string | null; created_at: Timestamp; updated_at: Timestamp }, never, never>;
      portfolio_items: Table<
        { id: string; provider_id: string; storage_path: string; caption: string | null; category: RecordSectionKey | null; consent_confirmed: boolean; before_path: string | null; request_id: string | null; created_at: Timestamp },
        { id?: string; provider_id: string; storage_path: string; caption?: string | null; category?: RecordSectionKey | null; consent_confirmed: boolean; before_path?: string | null; request_id?: string | null },
        { caption?: string | null; category?: RecordSectionKey | null }
      >;
      license_submissions: Table<{ id: string; provider_id: string; state: string; license_type: string; license_number: string; photo_path: string | null; insured: boolean; status: 'pending' | 'approved' | 'rejected'; staff_note: string | null; reviewed_by: string | null; reviewed_at: Timestamp | null; created_at: Timestamp }, never, never>;
      before_after_requests: Table<{ id: string; provider_id: string; client_id: string; appointment_id: string | null; before_path: string; after_path: string; caption: string | null; status: 'pending' | 'approved' | 'declined' | 'withdrawn'; decided_at: Timestamp | null; created_at: Timestamp }, never, never>;
      rebook_campaigns: Table<
        { provider_id: string; enabled: boolean; weeks: number; service_id: string | null; message: string; updated_at: Timestamp },
        { provider_id: string; enabled?: boolean; weeks?: number; service_id?: string | null; message?: string },
        { enabled?: boolean; weeks?: number; service_id?: string | null; message?: string; updated_at?: Timestamp }
      >;
      rebook_campaign_sends: Table<{ id: string; provider_id: string; client_id: string; appointment_id: string; sent_at: Timestamp }, never, never>;
      feedback: Table<{ id: string; user_id: string | null; screen: string | null; note: string; app_version: string | null; platform: 'ios' | 'android' | 'web' | null; status: 'new' | 'seen' | 'fixed'; created_at: Timestamp }, never, never>;
      test_sample_accounts: Table<{ user_id: string; created_at: Timestamp }, never, never>;
      user_blocks: Table<{ blocker_id: string; blocked_id: string; created_at: Timestamp }, { blocker_id: string; blocked_id: string }, never>;
      platform_settings: Table<{ key: string; value: Json; description: string; is_public: boolean; updated_at: Timestamp; updated_by: string | null }, { key: string; value: Json; description: string; is_public?: boolean }>;
      feature_flags: Table<{ key: string; enabled: boolean; rollout_percent: number; description: string; updated_at: Timestamp; updated_by: string | null }, { key: string; description: string; enabled?: boolean; rollout_percent?: number }>;
      admin_audit_logs: Table<{ id: number; actor_id: string | null; action: string; target_table: string | null; target_id: string | null; before: Json | null; after: Json | null; reason: string | null; created_at: Timestamp }, never, never>;
      beauty_records: Table<{ id: string; client_id: string; created_at: Timestamp; updated_at: Timestamp }, never, never>;
      record_sections: Table<{ id: string; record_id: string; section_key: RecordSectionKey; is_flagged: boolean; created_at: Timestamp }, never, never>;
      record_entries: Table<{ id: string; section_id: string; client_id: string; kind: EntryKind; author_id: string | null; author_role: AuthorRole; source: EntrySource; verified: boolean; current_version: number; archived_at: Timestamp | null; created_at: Timestamp; updated_at: Timestamp }, never, never>;
      record_entry_versions: Table<{ id: string; entry_id: string; client_id: string; version: number; data: Json; note: string | null; author_id: string | null; author_role: AuthorRole; created_at: Timestamp }, never, never>;
      share_codes: Table<{ id: string; client_id: string; sections: RecordSectionKey[]; include_photos: boolean; duration: ShareDuration; expires_at: Timestamp; used_at: Timestamp | null; grant_id: string | null; created_at: Timestamp }, never, never>;
      share_grants: Table<{ id: string; client_id: string; provider_id: string; include_photos: boolean; duration: ShareDuration; starts_at: Timestamp; expires_at: Timestamp | null; revoked_at: Timestamp | null; created_at: Timestamp; appointment_id: string | null }, never, never>;
      share_grant_sections: Table<{ grant_id: string; section_key: RecordSectionKey }, never, never>;
      access_logs: Table<{ id: number; grant_id: string | null; client_id: string; provider_id: string | null; action: AccessAction; sections: RecordSectionKey[]; created_at: Timestamp }, never, never>;
      journey_entries: {
        Row: { id: string; client_id: string; section_key: RecordSectionKey; taken_on: string; length_in: number | null; note: string | null; created_at: Timestamp };
        Insert: { client_id: string; section_key?: RecordSectionKey; taken_on?: string; length_in?: number | null; note?: string | null };
        Update: { taken_on?: string; length_in?: number | null; note?: string | null };
        Relationships: [];
      };
      progress_photos: {
        Row: { id: string; entry_id: string; client_id: string; angle: PhotoAngle; storage_path: string; created_at: Timestamp };
        Insert: { entry_id: string; client_id: string; angle: PhotoAngle; storage_path: string };
        Update: never;
        Relationships: [{ foreignKeyName: 'progress_photos_entry_id_fkey'; columns: ['entry_id']; isOneToOne: false; referencedRelation: 'journey_entries'; referencedColumns: ['id'] }];
      };
      provider_clients: {
        Row: { id: string; provider_id: string; display_name: string; email: string | null; phone: string | null; source: 'import' | 'manual' | 'invite' | 'booking'; client_id: string | null; private_note: string | null; tags: string[]; rebook_due_on: string | null; created_at: Timestamp };
        Insert: { provider_id: string; display_name: string; email?: string | null; phone?: string | null; source: 'manual' };
        Update: { display_name?: string; email?: string | null; phone?: string | null; private_note?: string | null; tags?: string[]; rebook_due_on?: string | null };
        Relationships: [];
      };
      invites: Table<{ id: string; kind: InviteKind; inviter_id: string; provider_client_id: string | null; expires_at: Timestamp; accepted_at: Timestamp | null; created_at: Timestamp }, never, never>;
    };
    Views: {
      record_entries_current: { Row: { id: string; client_id: string; section_key: RecordSectionKey; is_flagged: boolean; kind: EntryKind; author_id: string | null; author_role: AuthorRole; source: EntrySource; verified: boolean; current_version: number; data: Json; note: string | null; created_at: Timestamp; updated_at: Timestamp }; Relationships: [] };
    };
    Functions: {
      select_role: { Args: { p_role: AppRole }; Returns: undefined };
      has_app_role: { Args: { p_role: AppRole }; Returns: boolean };
      is_staff: { Args: Record<string, never>; Returns: boolean };
      is_qa_staff: { Args: Record<string, never>; Returns: boolean };
      admin_grant_role: { Args: { p_user: string; p_role: AppRole; p_reason: string }; Returns: undefined };
      admin_revoke_role: { Args: { p_user: string; p_role: AppRole; p_reason: string }; Returns: undefined };
      save_record_entry: { Args: { p_section: RecordSectionKey; p_data: Json; p_note?: string | null; p_entry_id?: string | null; p_kind?: EntryKind }; Returns: string };
      archive_record_entry: { Args: { p_entry_id: string }; Returns: undefined };
      issue_share_code: { Args: { p_sections: RecordSectionKey[]; p_include_photos: boolean; p_duration: ShareDuration }; Returns: { code: string; expires_at: Timestamp }[] };
      redeem_share_code: { Args: { p_code: string }; Returns: { grant_id: string; client_id: string; client_name: string | null; sections: RecordSectionKey[]; expires_at: Timestamp | null }[] };
      revoke_share_grant: { Args: { p_grant: string }; Returns: undefined };
      share_record_for_booking: { Args: { p_appointment: string; p_sections: RecordSectionKey[]; p_include_photos?: boolean }; Returns: string };
      provider_read_record: { Args: { p_grant: string }; Returns: { entry_id: string; section_key: RecordSectionKey; is_flagged: boolean; kind: EntryKind; author_role: AuthorRole; source: EntrySource; version: number; data: Json; note: string | null; updated_at: Timestamp; is_mine: boolean }[] };
      provider_list_grants: { Args: Record<string, never>; Returns: { grant_id: string; client_id: string; client_name: string | null; sections: RecordSectionKey[] | null; include_photos: boolean; duration: ShareDuration; starts_at: Timestamp; expires_at: Timestamp | null; revoked_at: Timestamp | null; is_active: boolean }[] };
      client_list_grants: { Args: Record<string, never>; Returns: { grant_id: string; provider_id: string; provider_name: string | null; business_name: string | null; sections: RecordSectionKey[] | null; include_photos: boolean; duration: ShareDuration; starts_at: Timestamp; expires_at: Timestamp | null; revoked_at: Timestamp | null; is_active: boolean; last_viewed_at: Timestamp | null; view_count: number; appointment_id: string | null; visit_service: string | null; visit_starts_at: Timestamp | null }[] };
      client_access_log: { Args: { p_limit?: number }; Returns: { id: number; grant_id: string | null; provider_id: string | null; action: AccessAction; sections: RecordSectionKey[]; created_at: Timestamp }[] };
      has_active_grant: { Args: { p_client: string; p_section: RecordSectionKey }; Returns: boolean };
      export_my_data: { Args: Record<string, never>; Returns: Json };
      launch_preflight: { Args: Record<string, never>; Returns: { check_name: string; ok: boolean; detail: string }[] };
      report_client_error: { Args: { p_kind: string; p_message: string; p_stack?: string | null; p_screen?: string | null; p_app_version?: string | null; p_platform?: string | null; p_fatal?: boolean }; Returns: undefined };
      admin_list_client_errors: { Args: { p_days?: number }; Returns: { message: string; kind: string; fatal: boolean; reports: number; people: number; first_seen: Timestamp; last_seen: Timestamp; versions: string[] | null; platforms: string[] | null; screens: string[] | null; sample_stack: string | null }[] };
      provider_save_visit_note: { Args: { p_grant: string; p_section: RecordSectionKey; p_data: Json; p_entry_id?: string | null }; Returns: string };
      record_note_authors: { Args: Record<string, never>; Returns: { author_id: string; name: string | null }[] };
      provider_import_clients: { Args: { p_rows: Json }; Returns: { inserted: number; skipped: number }[] };
      create_invite: { Args: { p_kind: InviteKind; p_provider_client?: string | null }; Returns: { code: string; expires_at: Timestamp }[] };
      accept_invite: { Args: { p_code: string }; Returns: { kind: InviteKind; inviter_id: string; inviter_name: string | null }[] };
      client_list_connections: { Args: Record<string, never>; Returns: { provider_id: string; provider_name: string | null; since: Timestamp }[] };
      has_photo_grant: { Args: { p_client: string }; Returns: boolean };
      provider_read_journey: { Args: { p_grant: string }; Returns: { entry_id: string; taken_on: string; length_in: number | null; note: string | null; photos: Json }[] };
      set_weekly_hours: { Args: { p_rules: Json }; Returns: undefined };
      bookable_slots: { Args: { p_service: string; p_from: string; p_days?: number; p_ignore?: string | null }; Returns: { starts_at: Timestamp; ends_at: Timestamp }[] };
      request_booking: { Args: { p_service: string; p_starts_at: Timestamp; p_note?: string | null }; Returns: AppointmentRow };
      provider_book: { Args: { p_provider_client: string; p_service: string; p_starts_at: Timestamp; p_note?: string | null }; Returns: AppointmentRow };
      respond_booking: { Args: { p_id: string; p_accept: boolean }; Returns: AppointmentRow };
      cancel_booking: { Args: { p_id: string; p_reason?: string | null }; Returns: AppointmentRow };
      reschedule_booking: { Args: { p_id: string; p_starts_at: Timestamp }; Returns: AppointmentRow };
      finish_booking: { Args: { p_id: string; p_status: AppointmentStatus }; Returns: AppointmentRow };
      appointment_people: { Args: { p_ids: string[] }; Returns: { appointment_id: string; provider_name: string; client_name: string; provider_timezone: string }[] };
      open_conversation: { Args: { p_other: string; p_as: string }; Returns: string };
      send_message: { Args: { p_conversation: string; p_body?: string | null; p_kind?: string; p_appointment?: string | null; p_photo_path?: string | null }; Returns: Database['public']['Tables']['messages']['Row'] };
      mark_conversation_read: { Args: { p_conversation: string }; Returns: undefined };
      list_conversations: { Args: Record<string, never>; Returns: { conversation_id: string; other_id: string; other_name: string; my_side: string; last_body: string | null; last_kind: string | null; last_at: Timestamp | null; unread: number; blocked: boolean }[] };
      report_user: { Args: { p_reported: string; p_reason: ReportReason; p_details?: string | null; p_conversation?: string | null; p_message?: string | null }; Returns: string };
      is_conversation_member: { Args: { p_conversation: string }; Returns: boolean };
      admin_list_providers: { Args: Record<string, never>; Returns: { user_id: string; business_name: string | null; display_name: string | null; city: string | null; region: string | null; is_public: boolean; verified_at: Timestamp | null; service_count: number; created_at: Timestamp }[] };
      admin_set_verified: { Args: { p_provider: string; p_verified: boolean; p_reason: string }; Returns: undefined };
      admin_list_reports: { Args: { p_status?: string }; Returns: { id: string; created_at: Timestamp; reason: ReportReason; details: string | null; status: string; reporter_name: string | null; reported_id: string | null; reported_name: string | null; message_body: string | null; message_kind: string | null; reports_against: number; resolution_note: string | null; handled_at: Timestamp | null }[] };
      admin_resolve_report: { Args: { p_report: string; p_status: 'actioned' | 'dismissed'; p_note: string }; Returns: undefined };
      add_product: { Args: { p_brand: string; p_name: string; p_category: ProductCategory; p_contains: string[] }; Returns: Database['public']['Tables']['products']['Row'] };
      join_waitlist: { Args: { p_service: string; p_from: string; p_to: string; p_note?: string | null }; Returns: Database['public']['Tables']['waitlist']['Row'] };
      admin_pro_interest: { Args: Record<string, never>; Returns: { plan: 'pro' | 'studio'; count: number }[] };
      is_blocked_between: { Args: { a: string; b: string }; Returns: boolean };
      current_plan: { Args: Record<string, never>; Returns: Plan };
      has_entitlement: { Args: { p_feature: string }; Returns: boolean };
      my_plan: { Args: Record<string, never>; Returns: { plan: Plan; trial_used: boolean; ends_at: Timestamp | null; source: 'trial' | 'admin' | 'referral' | null; pilot_all_free: boolean }[] };
      start_trial: { Args: { p_plan: PaidPlan }; Returns: Database['public']['Tables']['plan_grants']['Row'] };
      admin_grant_plan: { Args: { p_user: string; p_plan: PaidPlan; p_days: number; p_reason: string }; Returns: Database['public']['Tables']['plan_grants']['Row'] };
      register_push_token: { Args: { p_token: string; p_platform: 'ios' | 'android' }; Returns: undefined };
      queue_rebook_digests: { Args: Record<string, never>; Returns: number };
      admin_set_setting: { Args: { p_key: string; p_value: Json; p_reason: string }; Returns: undefined };
      admin_set_flag: { Args: { p_key: string; p_enabled: boolean; p_reason: string }; Returns: undefined };
      admin_suspend_user: { Args: { p_user: string; p_reason: string }; Returns: undefined };
      admin_restore_user: { Args: { p_user: string; p_reason: string }; Returns: undefined };
      admin_list_users: { Args: { p_query?: string | null }; Returns: { user_id: string; email: string; display_name: string | null; roles: string[]; created_at: Timestamp; plan: Plan; plan_ends_at: Timestamp | null; is_public: boolean | null; suspended_at: Timestamp | null; suspended_reason: string | null }[] };
      my_suspension: { Args: Record<string, never>; Returns: { reason: string; suspended_at: Timestamp }[] };
      track_event: { Args: { p_name: string; p_props?: Json }; Returns: undefined };
      admin_pilot_metrics: { Args: { p_days?: number }; Returns: Json };
      my_referral_code: { Args: Record<string, never>; Returns: string };
      redeem_referral_code: { Args: { p_code: string }; Returns: undefined };
      my_referrals: { Args: Record<string, never>; Returns: { code: string | null; joined: number; rewarded: number; capped: number; days_earned: number; used_code: string | null; reward_days: number; cap: number }[] };
      submit_survey: { Args: { p_survey: 'client_value_v1'; p_answers: Json }; Returns: undefined };
      admin_survey_summary: { Args: { p_survey?: string }; Returns: Json };
      admin_referral_summary: { Args: Record<string, never>; Returns: Json };
      testing_enabled: { Args: Record<string, never>; Returns: boolean };
      test_load_sample_data: { Args: Record<string, never>; Returns: Json };
      test_reset_sample_data: { Args: Record<string, never>; Returns: undefined };
      test_sample_scan: { Args: { p_code: string; p_provider?: string }; Returns: string };
      submit_feedback: { Args: { p_note: string; p_screen?: string | null; p_app_version?: string | null; p_platform?: string | null }; Returns: string };
      admin_list_feedback: { Args: { p_status?: string | null }; Returns: { id: string; created_at: Timestamp; display_name: string | null; screen: string | null; note: string; app_version: string | null; platform: string | null; status: 'new' | 'seen' | 'fixed' }[] };
      submit_review: { Args: { p_appointment: string; p_rating: number; p_body?: string | null; p_tags?: string[] }; Returns: string };
      delete_my_review: { Args: { p_id: string }; Returns: undefined };
      reply_to_review: { Args: { p_id: string; p_reply: string }; Returns: undefined };
      provider_reviews: { Args: { p_provider: string; p_limit?: number }; Returns: { id: string; rating: number; body: string | null; tags: string[]; reply: string | null; replied_at: Timestamp | null; created_at: Timestamp; reviewer: string; service_name: string | null; mine: boolean }[] };
      provider_ratings: { Args: { p_providers: string[] }; Returns: { provider_id: string; average: number; count: number }[] };
      my_reviewable_visits: { Args: Record<string, never>; Returns: { appointment_id: string; provider_id: string; business_name: string | null; service_name: string; starts_at: Timestamp; review_id: string | null; rating: number | null; body: string | null; tags: string[] | null }[] };
      admin_hide_review: { Args: { p_id: string; p_hide: boolean; p_reason: string }; Returns: undefined };
      admin_list_reviews: { Args: { p_hidden?: boolean | null }; Returns: { id: string; created_at: Timestamp; business_name: string | null; reviewer: string | null; rating: number; body: string | null; reply: string | null; hidden_at: Timestamp | null; hidden_reason: string | null }[] };
      submit_license: { Args: { p_state: string; p_type: string; p_number: string; p_photo_path?: string | null; p_insured?: boolean }; Returns: string };
      admin_list_license_submissions: { Args: { p_status?: string | null }; Returns: { id: string; provider_id: string; business_name: string | null; display_name: string | null; state: string; license_type: string; license_number: string; photo_path: string | null; insured: boolean; status: 'pending' | 'approved' | 'rejected'; staff_note: string | null; created_at: Timestamp; verified: boolean }[] };
      admin_review_license: { Args: { p_id: string; p_approve: boolean; p_note: string }; Returns: undefined };
      appointment_details: { Args: { p_appointment: string }; Returns: { address_line: string | null; arrival_note: string | null; prep_note: string | null; client_confirmed_at: Timestamp | null; record_shared: boolean }[] };
      my_studio_details: { Args: Record<string, never>; Returns: { address_line: string | null; arrival_note: string | null }[] };
      confirm_attendance: { Args: { p_appointment: string }; Returns: undefined };
      accept_new_time: { Args: { p_appointment: string; p_starts_at: string }; Returns: undefined };
      request_before_after: { Args: { p_client: string; p_before: string; p_after: string; p_caption?: string | null; p_appointment?: string | null }; Returns: string };
      decide_before_after: { Args: { p_id: string; p_approve: boolean }; Returns: undefined };
      before_after_people: { Args: { p_ids: string[] }; Returns: { id: string; provider_name: string; client_name: string }[] };
      run_my_rebook_campaign: { Args: Record<string, never>; Returns: number };
      run_rebook_campaigns: { Args: Record<string, never>; Returns: number };
      my_rebook_campaign_stats: { Args: { p_since?: Timestamp }; Returns: { sent: number; booked: number }[] };
      provider_client_stats: { Args: Record<string, never>; Returns: { client_key: string; visits: number; no_shows: number; first_at: Timestamp | null; last_completed_at: Timestamp | null }[] };
      admin_set_feedback_status: { Args: { p_id: string; p_status: 'new' | 'seen' | 'fixed' }; Returns: undefined };
    };
    Enums: { app_role: AppRole; record_section_key: RecordSectionKey; record_author_role: AuthorRole; record_entry_source: EntrySource; record_entry_kind: EntryKind; share_duration: ShareDuration; photo_angle: PhotoAngle; invite_kind: InviteKind; appointment_status: AppointmentStatus };
    CompositeTypes: Record<string, never>;
  };
};

type AppointmentRow = Database['public']['Tables']['appointments']['Row'];
