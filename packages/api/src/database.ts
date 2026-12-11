/**
 * Database types for supabase/migrations (Phase 1 identity, Phase 2 record).
 * Hand-written until a Supabase project exists; then replaced by
 * `supabase gen types typescript` in CI, which fails on drift.
 */
import type { AppRole, RecordSectionKey } from '@ofalltradzz/schemas';

type AuthorRole = 'client' | 'provider';
type EntrySource = 'client' | 'provider' | 'import';
type EntryKind = 'profile' | 'note';

type Timestamp = string;
type Json = string | number | boolean | null | { [key: string]: Json | undefined } | Json[];

type Table<Row, Insert = Partial<Row>, Update = Partial<Row>> = {
  Row: Row;
  Insert: Insert;
  Update: Update;
  Relationships: [];
};

export type Database = {
  public: {
    Tables: {
      profiles: Table<{ id: string; display_name: string | null; avatar_path: string | null; created_at: Timestamp; updated_at: Timestamp }, never, { display_name?: string | null; avatar_path?: string | null }>;
      user_roles: Table<{ user_id: string; role: AppRole; granted_by: string | null; granted_at: Timestamp }, never, never>;
      client_profiles: Table<{ user_id: string; service_interests: string[]; onboarding_completed_at: Timestamp | null; created_at: Timestamp; updated_at: Timestamp }, never, { service_interests?: string[]; onboarding_completed_at?: Timestamp | null }>;
      provider_profiles: Table<{ user_id: string; business_name: string | null; bio: string | null; city: string | null; region: string | null; country: string; is_public: boolean; created_at: Timestamp; updated_at: Timestamp }, never, { business_name?: string | null; bio?: string | null; city?: string | null; region?: string | null; country?: string; is_public?: boolean }>;
      platform_settings: Table<{ key: string; value: Json; description: string; is_public: boolean; updated_at: Timestamp; updated_by: string | null }, { key: string; value: Json; description: string; is_public?: boolean }>;
      feature_flags: Table<{ key: string; enabled: boolean; rollout_percent: number; description: string; updated_at: Timestamp; updated_by: string | null }, { key: string; description: string; enabled?: boolean; rollout_percent?: number }>;
      admin_audit_logs: Table<{ id: number; actor_id: string | null; action: string; target_table: string | null; target_id: string | null; before: Json | null; after: Json | null; reason: string | null; created_at: Timestamp }, never, never>;
      beauty_records: Table<{ id: string; client_id: string; created_at: Timestamp; updated_at: Timestamp }, never, never>;
      record_sections: Table<{ id: string; record_id: string; section_key: RecordSectionKey; is_flagged: boolean; created_at: Timestamp }, never, never>;
      record_entries: Table<{ id: string; section_id: string; client_id: string; kind: EntryKind; author_id: string | null; author_role: AuthorRole; source: EntrySource; verified: boolean; current_version: number; archived_at: Timestamp | null; created_at: Timestamp; updated_at: Timestamp }, never, never>;
      record_entry_versions: Table<{ id: string; entry_id: string; client_id: string; version: number; data: Json; note: string | null; author_id: string | null; author_role: AuthorRole; created_at: Timestamp }, never, never>;
    };
    Views: {
      record_entries_current: { Row: { id: string; client_id: string; section_key: RecordSectionKey; is_flagged: boolean; kind: EntryKind; author_id: string | null; author_role: AuthorRole; source: EntrySource; verified: boolean; current_version: number; data: Json; note: string | null; created_at: Timestamp; updated_at: Timestamp }; Relationships: [] };
    };
    Functions: {
      select_role: { Args: { p_role: AppRole }; Returns: undefined };
      has_app_role: { Args: { p_role: AppRole }; Returns: boolean };
      is_staff: { Args: Record<string, never>; Returns: boolean };
      admin_grant_role: { Args: { p_user: string; p_role: AppRole; p_reason: string }; Returns: undefined };
      admin_revoke_role: { Args: { p_user: string; p_role: AppRole; p_reason: string }; Returns: undefined };
      save_record_entry: { Args: { p_section: RecordSectionKey; p_data: Json; p_note?: string | null; p_entry_id?: string | null; p_kind?: EntryKind }; Returns: string };
      archive_record_entry: { Args: { p_entry_id: string }; Returns: undefined };
    };
    Enums: { app_role: AppRole; record_section_key: RecordSectionKey; record_author_role: AuthorRole; record_entry_source: EntrySource; record_entry_kind: EntryKind };
    CompositeTypes: Record<string, never>;
  };
};
