export type Json =
  | string
  | number
  | boolean
  | null
  | { [key: string]: Json | undefined }
  | Json[]

export type Database = {
  // Allows to automatically instantiate createClient with right options
  // instead of createClient<Database, { PostgrestVersion: 'XX' }>(URL, KEY)
  __InternalSupabase: {
    PostgrestVersion: "14.18"
  }
  public: {
    Tables: {
      account_setup_assets: {
        Row: {
          created_at: string
          image_b64: string
          kind: string
          run_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          image_b64: string
          kind: string
          run_id: string
        }
        Update: {
          created_at?: string
          image_b64?: string
          kind?: string
          run_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "account_setup_assets_run_id_fkey"
            columns: ["run_id"]
            isOneToOne: false
            referencedRelation: "account_setup_runs"
            referencedColumns: ["id"]
          },
        ]
      }
      account_setup_runs: {
        Row: {
          applied: Json | null
          applied_at: string | null
          applied_by: string | null
          auto: Json | null
          created_at: string
          created_by: string | null
          design: Json | null
          designed_at: string | null
          error: string | null
          id: string
          inputs: NonNullable<Json>
          instruction: string | null
          location: NonNullable<Json>
          logo: NonNullable<Json>
          logo_b64: string | null
          merchant_id: string
          owner_card_id: string | null
          owner_enrolled_at: string | null
          owner_token: string | null
          photos: NonNullable<Json>
          revision: number
          source: string
          status: string
          test_push: Json | null
          thread_id: string | null
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          applied?: Json | null
          applied_at?: string | null
          applied_by?: string | null
          auto?: Json | null
          created_at?: string
          created_by?: string | null
          design?: Json | null
          designed_at?: string | null
          error?: string | null
          id?: string
          inputs?: NonNullable<Json>
          instruction?: string | null
          location?: NonNullable<Json>
          logo?: NonNullable<Json>
          logo_b64?: string | null
          merchant_id: string
          owner_card_id?: string | null
          owner_enrolled_at?: string | null
          owner_token?: string | null
          photos?: NonNullable<Json>
          revision?: number
          source?: string
          status?: string
          test_push?: Json | null
          thread_id?: string | null
          updated_at?: string
        }
        Update: {
          applied?: Json | null
          applied_at?: string | null
          applied_by?: string | null
          auto?: Json | null
          created_at?: string
          created_by?: string | null
          design?: Json | null
          designed_at?: string | null
          error?: string | null
          id?: string
          inputs?: NonNullable<Json>
          instruction?: string | null
          location?: NonNullable<Json>
          logo?: NonNullable<Json>
          logo_b64?: string | null
          merchant_id?: string
          owner_card_id?: string | null
          owner_enrolled_at?: string | null
          owner_token?: string | null
          photos?: NonNullable<Json>
          revision?: number
          source?: string
          status?: string
          test_push?: Json | null
          thread_id?: string | null
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "account_setup_runs_merchant_id_fkey"
            columns: ["merchant_id"]
            isOneToOne: false
            referencedRelation: "merchants"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "account_setup_runs_owner_card_id_fkey"
            columns: ["owner_card_id"]
            isOneToOne: false
            referencedRelation: "loyalty_cards"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "account_setup_runs_thread_id_fkey"
            columns: ["thread_id"]
            isOneToOne: false
            referencedRelation: "ig_sales_threads"
            referencedColumns: ["id"]
          },
        ]
      }
      api_keys: {
        Row: {
          created_at: string
          created_by: string | null
          id: string
          key_hash: string
          last_used_at: string | null
          merchant_id: string
          name: string
          prefix: string
          revoked_at: string | null
          scopes: string[]
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          created_by?: string | null
          id?: string
          key_hash: string
          last_used_at?: string | null
          merchant_id: string
          name: string
          prefix: string
          revoked_at?: string | null
          scopes?: string[]
        }
        Update: {
          created_at?: string
          created_by?: string | null
          id?: string
          key_hash?: string
          last_used_at?: string | null
          merchant_id?: string
          name?: string
          prefix?: string
          revoked_at?: string | null
          scopes?: string[]
        }
        Relationships: [
          {
            foreignKeyName: "api_keys_merchant_id_fkey"
            columns: ["merchant_id"]
            isOneToOne: false
            referencedRelation: "merchants"
            referencedColumns: ["id"]
          },
        ]
      }
      apple_device_registrations: {
        Row: {
          created_at: string
          device_library_identifier: string
          id: string
          pass_id: string
          push_token: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          device_library_identifier: string
          id?: string
          pass_id: string
          push_token: string
        }
        Update: {
          created_at?: string
          device_library_identifier?: string
          id?: string
          pass_id?: string
          push_token?: string
        }
        Relationships: [
          {
            foreignKeyName: "apple_device_registrations_pass_id_fkey"
            columns: ["pass_id"]
            isOneToOne: false
            referencedRelation: "wallet_passes"
            referencedColumns: ["id"]
          },
        ]
      }
      appointments: {
        Row: {
          amount_millimes: number | null
          canceled_by: string | null
          card_id: string | null
          completed_at: string | null
          created_at: string
          created_by: string | null
          customer_id: string
          decided_at: string | null
          ends_at: string
          id: string
          merchant_id: string
          merchant_note: string | null
          note: string | null
          reminded_day_at: string | null
          reminded_hour_at: string | null
          source: string
          starts_at: string
          status: Database["public"]["Enums"]["appointment_status"]
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          amount_millimes?: number | null
          canceled_by?: string | null
          card_id?: string | null
          completed_at?: string | null
          created_at?: string
          created_by?: string | null
          customer_id: string
          decided_at?: string | null
          ends_at: string
          id?: string
          merchant_id: string
          merchant_note?: string | null
          note?: string | null
          reminded_day_at?: string | null
          reminded_hour_at?: string | null
          source?: string
          starts_at: string
          status?: Database["public"]["Enums"]["appointment_status"]
          updated_at?: string
        }
        Update: {
          amount_millimes?: number | null
          canceled_by?: string | null
          card_id?: string | null
          completed_at?: string | null
          created_at?: string
          created_by?: string | null
          customer_id?: string
          decided_at?: string | null
          ends_at?: string
          id?: string
          merchant_id?: string
          merchant_note?: string | null
          note?: string | null
          reminded_day_at?: string | null
          reminded_hour_at?: string | null
          source?: string
          starts_at?: string
          status?: Database["public"]["Enums"]["appointment_status"]
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "appointments_card_id_fkey"
            columns: ["card_id"]
            isOneToOne: false
            referencedRelation: "loyalty_cards"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "appointments_customer_id_fkey"
            columns: ["customer_id"]
            isOneToOne: false
            referencedRelation: "customers"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "appointments_merchant_id_fkey"
            columns: ["merchant_id"]
            isOneToOne: false
            referencedRelation: "merchants"
            referencedColumns: ["id"]
          },
        ]
      }
      assistant_comment_replies: {
        Row: {
          action: string
          author_id: string | null
          author_username: string | null
          channel_id: string
          comment_at: string | null
          comment_id: string
          comment_text: string
          created_at: string
          id: string
          input_tokens: number
          media_id: string | null
          media_permalink: string | null
          merchant_id: string
          output_tokens: number
          reason: string | null
          reply_id: string | null
          reply_text: string | null
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          action: string
          author_id?: string | null
          author_username?: string | null
          channel_id: string
          comment_at?: string | null
          comment_id: string
          comment_text?: string
          created_at?: string
          id?: string
          input_tokens?: number
          media_id?: string | null
          media_permalink?: string | null
          merchant_id: string
          output_tokens?: number
          reason?: string | null
          reply_id?: string | null
          reply_text?: string | null
          updated_at?: string
        }
        Update: {
          action?: string
          author_id?: string | null
          author_username?: string | null
          channel_id?: string
          comment_at?: string | null
          comment_id?: string
          comment_text?: string
          created_at?: string
          id?: string
          input_tokens?: number
          media_id?: string | null
          media_permalink?: string | null
          merchant_id?: string
          output_tokens?: number
          reason?: string | null
          reply_id?: string | null
          reply_text?: string | null
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "assistant_comment_replies_channel_id_fkey"
            columns: ["channel_id"]
            isOneToOne: false
            referencedRelation: "social_channels"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "assistant_comment_replies_merchant_id_fkey"
            columns: ["merchant_id"]
            isOneToOne: false
            referencedRelation: "merchants"
            referencedColumns: ["id"]
          },
        ]
      }
      assistant_poll_settings: {
        Row: {
          comments_enabled: boolean
          comments_enabled_since: string | null
          diagnose_merchant_id: string | null
          diagnose_requested_at: string | null
          enabled: boolean
          enabled_since: string | null
          id: boolean
          last_diagnosis: string | null
          last_diagnosis_at: string | null
          last_run: Json
          last_run_at: string | null
          run_started_at: string | null
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          comments_enabled?: boolean
          comments_enabled_since?: string | null
          diagnose_merchant_id?: string | null
          diagnose_requested_at?: string | null
          enabled?: boolean
          enabled_since?: string | null
          id?: boolean
          last_diagnosis?: string | null
          last_diagnosis_at?: string | null
          last_run?: Json
          last_run_at?: string | null
          run_started_at?: string | null
          updated_at?: string
        }
        Update: {
          comments_enabled?: boolean
          comments_enabled_since?: string | null
          diagnose_merchant_id?: string | null
          diagnose_requested_at?: string | null
          enabled?: boolean
          enabled_since?: string | null
          id?: boolean
          last_diagnosis?: string | null
          last_diagnosis_at?: string | null
          last_run?: Json
          last_run_at?: string | null
          run_started_at?: string | null
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "assistant_poll_settings_diagnose_merchant_id_fkey"
            columns: ["diagnose_merchant_id"]
            isOneToOne: false
            referencedRelation: "merchants"
            referencedColumns: ["id"]
          },
        ]
      }
      assistant_prices: {
        Row: {
          amount_millimes: number
          is_active: boolean
          months: number
          reply_cap: number
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          amount_millimes: number
          is_active?: boolean
          months: number
          reply_cap?: number
          updated_at?: string
        }
        Update: {
          amount_millimes?: number
          is_active?: boolean
          months?: number
          reply_cap?: number
          updated_at?: string
        }
        Relationships: []
      }
      assistant_settings: {
        Row: {
          booking_enabled: boolean
          business_info: string
          enabled: boolean
          merchant_id: string
          monthly_reply_cap: number
          tone: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          booking_enabled?: boolean
          business_info?: string
          enabled?: boolean
          merchant_id: string
          monthly_reply_cap?: number
          tone?: string
          updated_at?: string
        }
        Update: {
          booking_enabled?: boolean
          business_info?: string
          enabled?: boolean
          merchant_id?: string
          monthly_reply_cap?: number
          tone?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "assistant_settings_merchant_id_fkey"
            columns: ["merchant_id"]
            isOneToOne: true
            referencedRelation: "merchants"
            referencedColumns: ["id"]
          },
        ]
      }
      assistant_subscriptions: {
        Row: {
          active_until: string
          merchant_id: string
          months: number | null
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          active_until: string
          merchant_id: string
          months?: number | null
          updated_at?: string
        }
        Update: {
          active_until?: string
          merchant_id?: string
          months?: number | null
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "assistant_subscriptions_merchant_id_fkey"
            columns: ["merchant_id"]
            isOneToOne: true
            referencedRelation: "merchants"
            referencedColumns: ["id"]
          },
        ]
      }
      assistant_usage: {
        Row: {
          input_tokens: number
          merchant_id: string
          month: string
          output_tokens: number
          replies: number
        }
        ComputedFields: never
        Insert: {
          input_tokens?: number
          merchant_id: string
          month: string
          output_tokens?: number
          replies?: number
        }
        Update: {
          input_tokens?: number
          merchant_id?: string
          month?: string
          output_tokens?: number
          replies?: number
        }
        Relationships: [
          {
            foreignKeyName: "assistant_usage_merchant_id_fkey"
            columns: ["merchant_id"]
            isOneToOne: false
            referencedRelation: "merchants"
            referencedColumns: ["id"]
          },
        ]
      }
      audit_logs: {
        Row: {
          action: string
          actor_id: string | null
          actor_type: string
          created_at: string
          details: NonNullable<Json>
          entity_id: string | null
          entity_type: string | null
          id: number
          ip: unknown
          merchant_id: string | null
        }
        ComputedFields: never
        Insert: {
          action: string
          actor_id?: string | null
          actor_type?: string
          created_at?: string
          details?: NonNullable<Json>
          entity_id?: string | null
          entity_type?: string | null
          id?: never
          ip?: unknown
          merchant_id?: string | null
        }
        Update: {
          action?: string
          actor_id?: string | null
          actor_type?: string
          created_at?: string
          details?: NonNullable<Json>
          entity_id?: string | null
          entity_type?: string | null
          id?: never
          ip?: unknown
          merchant_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "audit_logs_merchant_id_fkey"
            columns: ["merchant_id"]
            isOneToOne: false
            referencedRelation: "merchants"
            referencedColumns: ["id"]
          },
        ]
      }
      automations: {
        Row: {
          channel: Database["public"]["Enums"]["campaign_channel"]
          cooldown_days: number
          coupon_id: string | null
          created_at: string
          delay_minutes: number
          enabled: boolean
          id: string
          inactive_days: number
          kind: string
          last_run_at: string | null
          merchant_id: string
          message: string
          total_sent: number
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          channel?: Database["public"]["Enums"]["campaign_channel"]
          cooldown_days?: number
          coupon_id?: string | null
          created_at?: string
          delay_minutes?: number
          enabled?: boolean
          id?: string
          inactive_days?: number
          kind: string
          last_run_at?: string | null
          merchant_id: string
          message: string
          total_sent?: number
          updated_at?: string
        }
        Update: {
          channel?: Database["public"]["Enums"]["campaign_channel"]
          cooldown_days?: number
          coupon_id?: string | null
          created_at?: string
          delay_minutes?: number
          enabled?: boolean
          id?: string
          inactive_days?: number
          kind?: string
          last_run_at?: string | null
          merchant_id?: string
          message?: string
          total_sent?: number
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "automations_coupon_id_fkey"
            columns: ["coupon_id"]
            isOneToOne: false
            referencedRelation: "coupons"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "automations_merchant_id_fkey"
            columns: ["merchant_id"]
            isOneToOne: false
            referencedRelation: "merchants"
            referencedColumns: ["id"]
          },
        ]
      }
      booking_settings: {
        Row: {
          cancel_limit_minutes: number
          capacity: number
          code: string
          enabled: boolean
          hours: NonNullable<Json>
          max_days_ahead: number
          merchant_id: string
          min_notice_minutes: number
          packs: string[]
          program_id: string | null
          slot_minutes: number
          step_minutes: number
          updated_at: string
          welcome_text: string | null
        }
        ComputedFields: never
        Insert: {
          cancel_limit_minutes?: number
          capacity?: number
          code?: string
          enabled?: boolean
          hours?: NonNullable<Json>
          max_days_ahead?: number
          merchant_id: string
          min_notice_minutes?: number
          packs?: string[]
          program_id?: string | null
          slot_minutes?: number
          step_minutes?: number
          updated_at?: string
          welcome_text?: string | null
        }
        Update: {
          cancel_limit_minutes?: number
          capacity?: number
          code?: string
          enabled?: boolean
          hours?: NonNullable<Json>
          max_days_ahead?: number
          merchant_id?: string
          min_notice_minutes?: number
          packs?: string[]
          program_id?: string | null
          slot_minutes?: number
          step_minutes?: number
          updated_at?: string
          welcome_text?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "booking_settings_merchant_id_fkey"
            columns: ["merchant_id"]
            isOneToOne: true
            referencedRelation: "merchants"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "booking_settings_program_id_fkey"
            columns: ["program_id"]
            isOneToOne: false
            referencedRelation: "loyalty_programs"
            referencedColumns: ["id"]
          },
        ]
      }
      campaign_deliveries: {
        Row: {
          campaign_id: string
          created_at: string
          customer_id: string
          error: string | null
          id: string
          merchant_id: string
          sent_at: string | null
          status: string
        }
        ComputedFields: never
        Insert: {
          campaign_id: string
          created_at?: string
          customer_id: string
          error?: string | null
          id?: string
          merchant_id: string
          sent_at?: string | null
          status?: string
        }
        Update: {
          campaign_id?: string
          created_at?: string
          customer_id?: string
          error?: string | null
          id?: string
          merchant_id?: string
          sent_at?: string | null
          status?: string
        }
        Relationships: [
          {
            foreignKeyName: "campaign_deliveries_campaign_id_fkey"
            columns: ["campaign_id"]
            isOneToOne: false
            referencedRelation: "campaigns"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "campaign_deliveries_customer_id_fkey"
            columns: ["customer_id"]
            isOneToOne: false
            referencedRelation: "customers"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "campaign_deliveries_merchant_id_fkey"
            columns: ["merchant_id"]
            isOneToOne: false
            referencedRelation: "merchants"
            referencedColumns: ["id"]
          },
        ]
      }
      campaigns: {
        Row: {
          automation_id: string | null
          channel: Database["public"]["Enums"]["campaign_channel"]
          content: NonNullable<Json>
          coupon_id: string | null
          created_at: string
          created_by: string | null
          id: string
          merchant_id: string
          name: string
          program_id: string | null
          scheduled_at: string | null
          segment: NonNullable<Json>
          sent_at: string | null
          stats: NonNullable<Json>
          status: Database["public"]["Enums"]["campaign_status"]
          subject: string | null
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          automation_id?: string | null
          channel: Database["public"]["Enums"]["campaign_channel"]
          content?: NonNullable<Json>
          coupon_id?: string | null
          created_at?: string
          created_by?: string | null
          id?: string
          merchant_id: string
          name: string
          program_id?: string | null
          scheduled_at?: string | null
          segment?: NonNullable<Json>
          sent_at?: string | null
          stats?: NonNullable<Json>
          status?: Database["public"]["Enums"]["campaign_status"]
          subject?: string | null
          updated_at?: string
        }
        Update: {
          automation_id?: string | null
          channel?: Database["public"]["Enums"]["campaign_channel"]
          content?: NonNullable<Json>
          coupon_id?: string | null
          created_at?: string
          created_by?: string | null
          id?: string
          merchant_id?: string
          name?: string
          program_id?: string | null
          scheduled_at?: string | null
          segment?: NonNullable<Json>
          sent_at?: string | null
          stats?: NonNullable<Json>
          status?: Database["public"]["Enums"]["campaign_status"]
          subject?: string | null
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "campaigns_automation_id_fkey"
            columns: ["automation_id"]
            isOneToOne: false
            referencedRelation: "automations"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "campaigns_coupon_id_fkey"
            columns: ["coupon_id"]
            isOneToOne: false
            referencedRelation: "coupons"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "campaigns_merchant_id_fkey"
            columns: ["merchant_id"]
            isOneToOne: false
            referencedRelation: "merchants"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "campaigns_program_id_fkey"
            columns: ["program_id"]
            isOneToOne: false
            referencedRelation: "loyalty_programs"
            referencedColumns: ["id"]
          },
        ]
      }
      card_designs: {
        Row: {
          accent_color: string
          back_fields: NonNullable<Json>
          background_color: string
          background_glow: boolean
          barcode_format: string
          foreground_color: string
          header_label: string | null
          icon_path: string | null
          label_color: string
          logo_path: string | null
          logo_text: string | null
          merchant_id: string
          program_id: string
          progress_colors: Json | null
          progress_style: string | null
          season_ends: string | null
          season_message: string | null
          season_starts: string | null
          season_state: string | null
          season_theme: string | null
          secondary_fields: NonNullable<Json>
          stamp_icon: string
          stamp_image_path: string | null
          strip_path: string | null
          template_id: string | null
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          accent_color?: string
          back_fields?: NonNullable<Json>
          background_color?: string
          background_glow?: boolean
          barcode_format?: string
          foreground_color?: string
          header_label?: string | null
          icon_path?: string | null
          label_color?: string
          logo_path?: string | null
          logo_text?: string | null
          merchant_id: string
          program_id: string
          progress_colors?: Json | null
          progress_style?: string | null
          season_ends?: string | null
          season_message?: string | null
          season_starts?: string | null
          season_state?: string | null
          season_theme?: string | null
          secondary_fields?: NonNullable<Json>
          stamp_icon?: string
          stamp_image_path?: string | null
          strip_path?: string | null
          template_id?: string | null
          updated_at?: string
        }
        Update: {
          accent_color?: string
          back_fields?: NonNullable<Json>
          background_color?: string
          background_glow?: boolean
          barcode_format?: string
          foreground_color?: string
          header_label?: string | null
          icon_path?: string | null
          label_color?: string
          logo_path?: string | null
          logo_text?: string | null
          merchant_id?: string
          program_id?: string
          progress_colors?: Json | null
          progress_style?: string | null
          season_ends?: string | null
          season_message?: string | null
          season_starts?: string | null
          season_state?: string | null
          season_theme?: string | null
          secondary_fields?: NonNullable<Json>
          stamp_icon?: string
          stamp_image_path?: string | null
          strip_path?: string | null
          template_id?: string | null
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "card_designs_merchant_id_fkey"
            columns: ["merchant_id"]
            isOneToOne: false
            referencedRelation: "merchants"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "card_designs_program_id_fkey"
            columns: ["program_id"]
            isOneToOne: true
            referencedRelation: "loyalty_programs"
            referencedColumns: ["id"]
          },
        ]
      }
      contact_messages: {
        Row: {
          business: string | null
          created_at: string
          email: string
          handled_at: string | null
          id: string
          locale: string | null
          message: string
          name: string
          phone: string | null
        }
        ComputedFields: never
        Insert: {
          business?: string | null
          created_at?: string
          email: string
          handled_at?: string | null
          id?: string
          locale?: string | null
          message: string
          name: string
          phone?: string | null
        }
        Update: {
          business?: string | null
          created_at?: string
          email?: string
          handled_at?: string | null
          id?: string
          locale?: string | null
          message?: string
          name?: string
          phone?: string | null
        }
        Relationships: []
      }
      conversation_messages: {
        Row: {
          author: string
          body: string
          conversation_id: string
          created_at: string
          direction: string
          external_id: string | null
          id: string
          merchant_id: string
        }
        ComputedFields: never
        Insert: {
          author: string
          body: string
          conversation_id: string
          created_at?: string
          direction: string
          external_id?: string | null
          id?: string
          merchant_id: string
        }
        Update: {
          author?: string
          body?: string
          conversation_id?: string
          created_at?: string
          direction?: string
          external_id?: string | null
          id?: string
          merchant_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "conversation_messages_conversation_id_fkey"
            columns: ["conversation_id"]
            isOneToOne: false
            referencedRelation: "conversations"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "conversation_messages_merchant_id_fkey"
            columns: ["merchant_id"]
            isOneToOne: false
            referencedRelation: "merchants"
            referencedColumns: ["id"]
          },
        ]
      }
      conversations: {
        Row: {
          answered_inbound_at: string | null
          channel_id: string
          contact_name: string | null
          created_at: string
          customer_id: string | null
          external_user_id: string
          handoff_reason: string | null
          id: string
          last_inbound_at: string | null
          last_message_at: string
          merchant_id: string
          platform: string
          status: string
          unread: number
        }
        ComputedFields: never
        Insert: {
          answered_inbound_at?: string | null
          channel_id: string
          contact_name?: string | null
          created_at?: string
          customer_id?: string | null
          external_user_id: string
          handoff_reason?: string | null
          id?: string
          last_inbound_at?: string | null
          last_message_at?: string
          merchant_id: string
          platform: string
          status?: string
          unread?: number
        }
        Update: {
          answered_inbound_at?: string | null
          channel_id?: string
          contact_name?: string | null
          created_at?: string
          customer_id?: string | null
          external_user_id?: string
          handoff_reason?: string | null
          id?: string
          last_inbound_at?: string | null
          last_message_at?: string
          merchant_id?: string
          platform?: string
          status?: string
          unread?: number
        }
        Relationships: [
          {
            foreignKeyName: "conversations_channel_id_fkey"
            columns: ["channel_id"]
            isOneToOne: false
            referencedRelation: "social_channels"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "conversations_customer_id_fkey"
            columns: ["customer_id"]
            isOneToOne: false
            referencedRelation: "customers"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "conversations_merchant_id_fkey"
            columns: ["merchant_id"]
            isOneToOne: false
            referencedRelation: "merchants"
            referencedColumns: ["id"]
          },
        ]
      }
      coupon_redemptions: {
        Row: {
          card_id: string | null
          coupon_id: string
          created_at: string
          customer_id: string | null
          id: string
          idempotency_key: string
          location_id: string | null
          merchant_id: string
          redeemed_by: string | null
        }
        ComputedFields: never
        Insert: {
          card_id?: string | null
          coupon_id: string
          created_at?: string
          customer_id?: string | null
          id?: string
          idempotency_key: string
          location_id?: string | null
          merchant_id: string
          redeemed_by?: string | null
        }
        Update: {
          card_id?: string | null
          coupon_id?: string
          created_at?: string
          customer_id?: string | null
          id?: string
          idempotency_key?: string
          location_id?: string | null
          merchant_id?: string
          redeemed_by?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "coupon_redemptions_card_id_fkey"
            columns: ["card_id"]
            isOneToOne: false
            referencedRelation: "loyalty_cards"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "coupon_redemptions_coupon_id_fkey"
            columns: ["coupon_id"]
            isOneToOne: false
            referencedRelation: "coupons"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "coupon_redemptions_customer_id_fkey"
            columns: ["customer_id"]
            isOneToOne: false
            referencedRelation: "customers"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "coupon_redemptions_location_id_fkey"
            columns: ["location_id"]
            isOneToOne: false
            referencedRelation: "locations"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "coupon_redemptions_merchant_id_fkey"
            columns: ["merchant_id"]
            isOneToOne: false
            referencedRelation: "merchants"
            referencedColumns: ["id"]
          },
        ]
      }
      coupons: {
        Row: {
          accent_color: string | null
          background_color: string | null
          code: string
          created_at: string
          description: string | null
          ends_at: string | null
          foreground_color: string | null
          id: string
          kind: Database["public"]["Enums"]["coupon_kind"]
          label_color: string | null
          logo_path: string | null
          logo_text: string | null
          max_redemptions: number | null
          merchant_id: string
          min_purchase_millimes: number | null
          name: string
          per_customer_limit: number
          program_id: string | null
          redemptions_count: number
          starts_at: string | null
          status: Database["public"]["Enums"]["coupon_status"]
          strip_path: string | null
          terms: string | null
          updated_at: string
          value: number | null
        }
        ComputedFields: never
        Insert: {
          accent_color?: string | null
          background_color?: string | null
          code: string
          created_at?: string
          description?: string | null
          ends_at?: string | null
          foreground_color?: string | null
          id?: string
          kind: Database["public"]["Enums"]["coupon_kind"]
          label_color?: string | null
          logo_path?: string | null
          logo_text?: string | null
          max_redemptions?: number | null
          merchant_id: string
          min_purchase_millimes?: number | null
          name: string
          per_customer_limit?: number
          program_id?: string | null
          redemptions_count?: number
          starts_at?: string | null
          status?: Database["public"]["Enums"]["coupon_status"]
          strip_path?: string | null
          terms?: string | null
          updated_at?: string
          value?: number | null
        }
        Update: {
          accent_color?: string | null
          background_color?: string | null
          code?: string
          created_at?: string
          description?: string | null
          ends_at?: string | null
          foreground_color?: string | null
          id?: string
          kind?: Database["public"]["Enums"]["coupon_kind"]
          label_color?: string | null
          logo_path?: string | null
          logo_text?: string | null
          max_redemptions?: number | null
          merchant_id?: string
          min_purchase_millimes?: number | null
          name?: string
          per_customer_limit?: number
          program_id?: string | null
          redemptions_count?: number
          starts_at?: string | null
          status?: Database["public"]["Enums"]["coupon_status"]
          strip_path?: string | null
          terms?: string | null
          updated_at?: string
          value?: number | null
        }
        Relationships: [
          {
            foreignKeyName: "coupons_merchant_id_fkey"
            columns: ["merchant_id"]
            isOneToOne: false
            referencedRelation: "merchants"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "coupons_program_id_fkey"
            columns: ["program_id"]
            isOneToOne: false
            referencedRelation: "loyalty_programs"
            referencedColumns: ["id"]
          },
        ]
      }
      customer_feedback: {
        Row: {
          card_id: string | null
          contact: string | null
          created_at: string
          customer_id: string | null
          id: string
          merchant_id: string
          message: string
          rating: number | null
          source: string
          status: string
        }
        ComputedFields: never
        Insert: {
          card_id?: string | null
          contact?: string | null
          created_at?: string
          customer_id?: string | null
          id?: string
          merchant_id: string
          message: string
          rating?: number | null
          source?: string
          status?: string
        }
        Update: {
          card_id?: string | null
          contact?: string | null
          created_at?: string
          customer_id?: string | null
          id?: string
          merchant_id?: string
          message?: string
          rating?: number | null
          source?: string
          status?: string
        }
        Relationships: [
          {
            foreignKeyName: "customer_feedback_card_id_fkey"
            columns: ["card_id"]
            isOneToOne: false
            referencedRelation: "loyalty_cards"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "customer_feedback_customer_id_fkey"
            columns: ["customer_id"]
            isOneToOne: false
            referencedRelation: "customers"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "customer_feedback_merchant_id_fkey"
            columns: ["merchant_id"]
            isOneToOne: false
            referencedRelation: "merchants"
            referencedColumns: ["id"]
          },
        ]
      }
      customers: {
        Row: {
          birthday: string | null
          consent_at: string | null
          created_at: string
          deleted_at: string | null
          email: string | null
          email_unsubscribed_at: string | null
          enrolled_location_id: string | null
          first_name: string
          gender: string | null
          id: string
          last_name: string | null
          last_visit_at: string | null
          locale: string
          marketing_consent: boolean
          merchant_id: string
          no_show_count: number
          notes: string | null
          phone: string | null
          purchases_count: number
          source: string
          tags: string[]
          total_spent_millimes: number
          total_visits: number
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          birthday?: string | null
          consent_at?: string | null
          created_at?: string
          deleted_at?: string | null
          email?: string | null
          email_unsubscribed_at?: string | null
          enrolled_location_id?: string | null
          first_name: string
          gender?: string | null
          id?: string
          last_name?: string | null
          last_visit_at?: string | null
          locale?: string
          marketing_consent?: boolean
          merchant_id: string
          no_show_count?: number
          notes?: string | null
          phone?: string | null
          purchases_count?: number
          source?: string
          tags?: string[]
          total_spent_millimes?: number
          total_visits?: number
          updated_at?: string
        }
        Update: {
          birthday?: string | null
          consent_at?: string | null
          created_at?: string
          deleted_at?: string | null
          email?: string | null
          email_unsubscribed_at?: string | null
          enrolled_location_id?: string | null
          first_name?: string
          gender?: string | null
          id?: string
          last_name?: string | null
          last_visit_at?: string | null
          locale?: string
          marketing_consent?: boolean
          merchant_id?: string
          no_show_count?: number
          notes?: string | null
          phone?: string | null
          purchases_count?: number
          source?: string
          tags?: string[]
          total_spent_millimes?: number
          total_visits?: number
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "customers_enrolled_location_id_fkey"
            columns: ["enrolled_location_id"]
            isOneToOne: false
            referencedRelation: "locations"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "customers_merchant_id_fkey"
            columns: ["merchant_id"]
            isOneToOne: false
            referencedRelation: "merchants"
            referencedColumns: ["id"]
          },
        ]
      }
      enrollment_links: {
        Row: {
          code: string
          collect_birthday: boolean
          created_at: string
          expires_at: string | null
          id: string
          is_active: boolean
          location_id: string | null
          max_uses: number | null
          merchant_id: string
          name: string
          program_id: string
          require_email: boolean
          require_phone: boolean
          updated_at: string
          uses: number
        }
        ComputedFields: never
        Insert: {
          code?: string
          collect_birthday?: boolean
          created_at?: string
          expires_at?: string | null
          id?: string
          is_active?: boolean
          location_id?: string | null
          max_uses?: number | null
          merchant_id: string
          name?: string
          program_id: string
          require_email?: boolean
          require_phone?: boolean
          updated_at?: string
          uses?: number
        }
        Update: {
          code?: string
          collect_birthday?: boolean
          created_at?: string
          expires_at?: string | null
          id?: string
          is_active?: boolean
          location_id?: string | null
          max_uses?: number | null
          merchant_id?: string
          name?: string
          program_id?: string
          require_email?: boolean
          require_phone?: boolean
          updated_at?: string
          uses?: number
        }
        Relationships: [
          {
            foreignKeyName: "enrollment_links_location_id_fkey"
            columns: ["location_id"]
            isOneToOne: false
            referencedRelation: "locations"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "enrollment_links_merchant_id_fkey"
            columns: ["merchant_id"]
            isOneToOne: false
            referencedRelation: "merchants"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "enrollment_links_program_id_fkey"
            columns: ["program_id"]
            isOneToOne: false
            referencedRelation: "loyalty_programs"
            referencedColumns: ["id"]
          },
        ]
      }
      equipment: {
        Row: {
          created_at: string
          expense_entry_id: string | null
          id: string
          merchant_id: string
          name: string
          notes: string | null
          purchase_price_millimes: number
          purchased_on: string | null
          serial_number: string | null
          status: string
          supplier: string | null
          updated_at: string
          warranty_until: string | null
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          expense_entry_id?: string | null
          id?: string
          merchant_id: string
          name: string
          notes?: string | null
          purchase_price_millimes?: number
          purchased_on?: string | null
          serial_number?: string | null
          status?: string
          supplier?: string | null
          updated_at?: string
          warranty_until?: string | null
        }
        Update: {
          created_at?: string
          expense_entry_id?: string | null
          id?: string
          merchant_id?: string
          name?: string
          notes?: string | null
          purchase_price_millimes?: number
          purchased_on?: string | null
          serial_number?: string | null
          status?: string
          supplier?: string | null
          updated_at?: string
          warranty_until?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "equipment_expense_entry_id_fkey"
            columns: ["expense_entry_id"]
            isOneToOne: false
            referencedRelation: "finance_entries"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "equipment_merchant_id_fkey"
            columns: ["merchant_id"]
            isOneToOne: false
            referencedRelation: "merchants"
            referencedColumns: ["id"]
          },
        ]
      }
      finance_entries: {
        Row: {
          amount_millimes: number
          attachment_path: string | null
          category: string
          created_at: string
          created_by: string | null
          customer_id: string | null
          due_on: string | null
          id: string
          kind: string
          label: string | null
          merchant_id: string
          method: string | null
          note: string | null
          occurred_on: string
          paid_on: string | null
          recurring_id: string | null
          salary_kind: string | null
          salary_month: string | null
          source: string
          source_id: string | null
          staff_id: string | null
          status: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          amount_millimes: number
          attachment_path?: string | null
          category: string
          created_at?: string
          created_by?: string | null
          customer_id?: string | null
          due_on?: string | null
          id?: string
          kind: string
          label?: string | null
          merchant_id: string
          method?: string | null
          note?: string | null
          occurred_on: string
          paid_on?: string | null
          recurring_id?: string | null
          salary_kind?: string | null
          salary_month?: string | null
          source?: string
          source_id?: string | null
          staff_id?: string | null
          status?: string
          updated_at?: string
        }
        Update: {
          amount_millimes?: number
          attachment_path?: string | null
          category?: string
          created_at?: string
          created_by?: string | null
          customer_id?: string | null
          due_on?: string | null
          id?: string
          kind?: string
          label?: string | null
          merchant_id?: string
          method?: string | null
          note?: string | null
          occurred_on?: string
          paid_on?: string | null
          recurring_id?: string | null
          salary_kind?: string | null
          salary_month?: string | null
          source?: string
          source_id?: string | null
          staff_id?: string | null
          status?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "finance_entries_customer_id_fkey"
            columns: ["customer_id"]
            isOneToOne: false
            referencedRelation: "customers"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "finance_entries_merchant_id_fkey"
            columns: ["merchant_id"]
            isOneToOne: false
            referencedRelation: "merchants"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "finance_entries_recurring_id_fkey"
            columns: ["recurring_id"]
            isOneToOne: false
            referencedRelation: "finance_recurring"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "finance_entries_staff_id_fkey"
            columns: ["staff_id"]
            isOneToOne: false
            referencedRelation: "finance_staff"
            referencedColumns: ["id"]
          },
        ]
      }
      finance_recurring: {
        Row: {
          active: boolean
          amount_millimes: number
          category: string
          created_at: string
          day_of_month: number
          id: string
          label: string
          last_month: string | null
          merchant_id: string
        }
        ComputedFields: never
        Insert: {
          active?: boolean
          amount_millimes: number
          category: string
          created_at?: string
          day_of_month: number
          id?: string
          label: string
          last_month?: string | null
          merchant_id: string
        }
        Update: {
          active?: boolean
          amount_millimes?: number
          category?: string
          created_at?: string
          day_of_month?: number
          id?: string
          label?: string
          last_month?: string | null
          merchant_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "finance_recurring_merchant_id_fkey"
            columns: ["merchant_id"]
            isOneToOne: false
            referencedRelation: "merchants"
            referencedColumns: ["id"]
          },
        ]
      }
      finance_attendance: {
        Row: {
          clock_in: string
          clock_out: string | null
          created_at: string
          id: string
          merchant_id: string
          staff_id: string
          work_date: string
        }
        ComputedFields: never
        Insert: {
          clock_in: string
          clock_out?: string | null
          created_at?: string
          id?: string
          merchant_id: string
          staff_id: string
          work_date: string
        }
        Update: {
          clock_in?: string
          clock_out?: string | null
          created_at?: string
          id?: string
          merchant_id?: string
          staff_id?: string
          work_date?: string
        }
        Relationships: [
          {
            foreignKeyName: "finance_attendance_merchant_id_fkey"
            columns: ["merchant_id"]
            isOneToOne: false
            referencedRelation: "merchants"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "finance_attendance_staff_id_fkey"
            columns: ["staff_id"]
            isOneToOne: false
            referencedRelation: "finance_staff"
            referencedColumns: ["id"]
          },
        ]
      }
      finance_staff: {
        Row: {
          created_at: string
          daily_hours: number
          pointage: boolean
          rest_weekday: number | null
          end_date: string | null
          full_name: string
          id: string
          job_title: string | null
          merchant_id: string
          monthly_salary_millimes: number
          notes: string | null
          pay_day: number
          phone: string | null
          start_date: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          daily_hours?: number
          pointage?: boolean
          rest_weekday?: number | null
          end_date?: string | null
          full_name: string
          id?: string
          job_title?: string | null
          merchant_id: string
          monthly_salary_millimes: number
          notes?: string | null
          pay_day?: number
          phone?: string | null
          start_date: string
          updated_at?: string
        }
        Update: {
          created_at?: string
          daily_hours?: number
          pointage?: boolean
          rest_weekday?: number | null
          end_date?: string | null
          full_name?: string
          id?: string
          job_title?: string | null
          merchant_id?: string
          monthly_salary_millimes?: number
          notes?: string | null
          pay_day?: number
          phone?: string | null
          start_date?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "finance_staff_merchant_id_fkey"
            columns: ["merchant_id"]
            isOneToOne: false
            referencedRelation: "merchants"
            referencedColumns: ["id"]
          },
        ]
      }
      fraud_signals: {
        Row: {
          actor_id: string | null
          card_id: string | null
          created_at: string
          customer_id: string | null
          details: NonNullable<Json>
          id: string
          merchant_id: string
          reviewed_at: string | null
          reviewed_by: string | null
          rule: string
          severity: string
        }
        ComputedFields: never
        Insert: {
          actor_id?: string | null
          card_id?: string | null
          created_at?: string
          customer_id?: string | null
          details?: NonNullable<Json>
          id?: string
          merchant_id: string
          reviewed_at?: string | null
          reviewed_by?: string | null
          rule: string
          severity?: string
        }
        Update: {
          actor_id?: string | null
          card_id?: string | null
          created_at?: string
          customer_id?: string | null
          details?: NonNullable<Json>
          id?: string
          merchant_id?: string
          reviewed_at?: string | null
          reviewed_by?: string | null
          rule?: string
          severity?: string
        }
        Relationships: [
          {
            foreignKeyName: "fraud_signals_card_id_fkey"
            columns: ["card_id"]
            isOneToOne: false
            referencedRelation: "loyalty_cards"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "fraud_signals_customer_id_fkey"
            columns: ["customer_id"]
            isOneToOne: false
            referencedRelation: "customers"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "fraud_signals_merchant_id_fkey"
            columns: ["merchant_id"]
            isOneToOne: false
            referencedRelation: "merchants"
            referencedColumns: ["id"]
          },
        ]
      }
      gift_cards: {
        Row: {
          amount_millimes: number | null
          claimed_at: string | null
          created_at: string
          created_by: string | null
          customer_id: string | null
          email_error: string | null
          email_sent_at: string | null
          expires_at: string | null
          holder_name: string | null
          holder_phone: string | null
          id: string
          merchant_id: string
          message: string | null
          public_token: string
          recipient_email: string
          recipient_name: string | null
          resend_count: number
          sender_name: string | null
          serial: string
          status: string
          title: string
          updated_at: string
          used_at: string | null
          used_by: string | null
          used_key: string | null
          used_location_id: string | null
        }
        ComputedFields: never
        Insert: {
          amount_millimes?: number | null
          claimed_at?: string | null
          created_at?: string
          created_by?: string | null
          customer_id?: string | null
          email_error?: string | null
          email_sent_at?: string | null
          expires_at?: string | null
          holder_name?: string | null
          holder_phone?: string | null
          id?: string
          merchant_id: string
          message?: string | null
          public_token?: string
          recipient_email: string
          recipient_name?: string | null
          resend_count?: number
          sender_name?: string | null
          serial?: string
          status?: string
          title: string
          updated_at?: string
          used_at?: string | null
          used_by?: string | null
          used_key?: string | null
          used_location_id?: string | null
        }
        Update: {
          amount_millimes?: number | null
          claimed_at?: string | null
          created_at?: string
          created_by?: string | null
          customer_id?: string | null
          email_error?: string | null
          email_sent_at?: string | null
          expires_at?: string | null
          holder_name?: string | null
          holder_phone?: string | null
          id?: string
          merchant_id?: string
          message?: string | null
          public_token?: string
          recipient_email?: string
          recipient_name?: string | null
          resend_count?: number
          sender_name?: string | null
          serial?: string
          status?: string
          title?: string
          updated_at?: string
          used_at?: string | null
          used_by?: string | null
          used_key?: string | null
          used_location_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "gift_cards_customer_id_fkey"
            columns: ["customer_id"]
            isOneToOne: false
            referencedRelation: "customers"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "gift_cards_merchant_id_fkey"
            columns: ["merchant_id"]
            isOneToOne: false
            referencedRelation: "merchants"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "gift_cards_used_location_id_fkey"
            columns: ["used_location_id"]
            isOneToOne: false
            referencedRelation: "locations"
            referencedColumns: ["id"]
          },
        ]
      }
      ig_comment_replies: {
        Row: {
          comment_id: string
          commented_at: string
          created_at: string
          decided_at: string | null
          due_at: string
          error: string | null
          from_id: string | null
          media_caption: string | null
          media_id: string
          media_permalink: string | null
          model: string | null
          private_message_id: string | null
          private_reply: string | null
          public_reply: string | null
          public_reply_id: string | null
          reason: string | null
          replied_at: string | null
          status: string
          text: string
          updated_at: string
          username: string | null
        }
        Insert: {
          comment_id: string
          commented_at: string
          created_at?: string
          decided_at?: string | null
          due_at: string
          error?: string | null
          from_id?: string | null
          media_caption?: string | null
          media_id: string
          media_permalink?: string | null
          model?: string | null
          private_message_id?: string | null
          private_reply?: string | null
          public_reply?: string | null
          public_reply_id?: string | null
          reason?: string | null
          replied_at?: string | null
          status?: string
          text: string
          updated_at?: string
          username?: string | null
        }
        Update: {
          comment_id?: string
          commented_at?: string
          created_at?: string
          decided_at?: string | null
          due_at?: string
          error?: string | null
          from_id?: string | null
          media_caption?: string | null
          media_id?: string
          media_permalink?: string | null
          model?: string | null
          private_message_id?: string | null
          private_reply?: string | null
          public_reply?: string | null
          public_reply_id?: string | null
          reason?: string | null
          replied_at?: string | null
          status?: string
          text?: string
          updated_at?: string
          username?: string | null
        }
        Relationships: []
      }
      ig_publish_queue: {
        Row: {
          attempts: number
          caption: string
          container_id: string | null
          cover_path: string | null
          created_at: string
          error: string | null
          id: string
          media_id: string | null
          name: string
          permalink: string | null
          publish_at: string
          published_at: string | null
          started_at: string | null
          status: string
          updated_at: string
          video_path: string
        }
        ComputedFields: never
        Insert: {
          attempts?: number
          caption: string
          container_id?: string | null
          cover_path?: string | null
          created_at?: string
          error?: string | null
          id?: string
          media_id?: string | null
          name: string
          permalink?: string | null
          publish_at: string
          published_at?: string | null
          started_at?: string | null
          status?: string
          updated_at?: string
          video_path: string
        }
        Update: {
          attempts?: number
          caption?: string
          container_id?: string | null
          cover_path?: string | null
          created_at?: string
          error?: string | null
          id?: string
          media_id?: string | null
          name?: string
          permalink?: string | null
          publish_at?: string
          published_at?: string | null
          started_at?: string | null
          status?: string
          updated_at?: string
          video_path?: string
        }
        Relationships: []
      }
      ig_sales_calls: {
        Row: {
          created_at: string
          id: number
          input_tokens: number
          model: string
          ok: boolean | null
          output_tokens: number
          thread_id: string | null
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          id?: never
          input_tokens?: number
          model: string
          ok?: boolean | null
          output_tokens?: number
          thread_id?: string | null
        }
        Update: {
          created_at?: string
          id?: never
          input_tokens?: number
          model?: string
          ok?: boolean | null
          output_tokens?: number
          thread_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "ig_sales_calls_thread_id_fkey"
            columns: ["thread_id"]
            isOneToOne: false
            referencedRelation: "ig_sales_threads"
            referencedColumns: ["id"]
          },
        ]
      }
      ig_sales_drafts: {
        Row: {
          answers_message_ids: string[]
          answers_text: string | null
          auto_attempted_at: string | null
          auto_sent: boolean
          created_at: string
          draft_text: string
          error: string | null
          handoff: boolean
          handoff_reason: string | null
          id: string
          input_tokens: number
          kind: string
          model: string
          output_tokens: number
          sent_at: string | null
          sent_by: string | null
          sent_message_id: string | null
          sent_text: string | null
          setup_run_id: string | null
          status: string
          thread_id: string
        }
        ComputedFields: never
        Insert: {
          answers_message_ids?: string[]
          answers_text?: string | null
          auto_attempted_at?: string | null
          auto_sent?: boolean
          created_at?: string
          draft_text: string
          error?: string | null
          handoff?: boolean
          handoff_reason?: string | null
          id?: string
          input_tokens?: number
          kind?: string
          model: string
          output_tokens?: number
          sent_at?: string | null
          sent_by?: string | null
          sent_message_id?: string | null
          sent_text?: string | null
          setup_run_id?: string | null
          status?: string
          thread_id: string
        }
        Update: {
          answers_message_ids?: string[]
          answers_text?: string | null
          auto_attempted_at?: string | null
          auto_sent?: boolean
          created_at?: string
          draft_text?: string
          error?: string | null
          handoff?: boolean
          handoff_reason?: string | null
          id?: string
          input_tokens?: number
          kind?: string
          model?: string
          output_tokens?: number
          sent_at?: string | null
          sent_by?: string | null
          sent_message_id?: string | null
          sent_text?: string | null
          setup_run_id?: string | null
          status?: string
          thread_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "ig_sales_drafts_setup_run_id_fkey"
            columns: ["setup_run_id"]
            isOneToOne: false
            referencedRelation: "account_setup_runs"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "ig_sales_drafts_thread_id_fkey"
            columns: ["thread_id"]
            isOneToOne: false
            referencedRelation: "ig_sales_threads"
            referencedColumns: ["id"]
          },
        ]
      }
      ig_sales_settings: {
        Row: {
          auto_since: string | null
          concierge_auto: boolean
          connect_requested_at: string | null
          daily_cap: number
          diagnose_requested_at: string | null
          enabled: boolean
          hourly_cap: number
          id: boolean
          last_diagnosis: string | null
          last_diagnosis_at: string | null
          last_poll_error: string | null
          comments_enabled: boolean
          comments_hourly_cap: number
          comments_last_error: string | null
          comments_last_polled_at: string | null
          last_polled_at: string | null
          last_webhook_at: string | null
          mode: string
          model: string
          retry_draft_id: string | null
          updated_at: string
          updated_by: string | null
          webhook_poll_at: string | null
        }
        ComputedFields: never
        Insert: {
          auto_since?: string | null
          concierge_auto?: boolean
          connect_requested_at?: string | null
          daily_cap?: number
          diagnose_requested_at?: string | null
          enabled?: boolean
          hourly_cap?: number
          id?: boolean
          last_diagnosis?: string | null
          last_diagnosis_at?: string | null
          last_poll_error?: string | null
          comments_enabled?: boolean
          comments_hourly_cap?: number
          comments_last_error?: string | null
          comments_last_polled_at?: string | null
          last_polled_at?: string | null
          last_webhook_at?: string | null
          mode?: string
          model?: string
          retry_draft_id?: string | null
          updated_at?: string
          updated_by?: string | null
          webhook_poll_at?: string | null
        }
        Update: {
          auto_since?: string | null
          concierge_auto?: boolean
          connect_requested_at?: string | null
          daily_cap?: number
          diagnose_requested_at?: string | null
          enabled?: boolean
          hourly_cap?: number
          id?: boolean
          last_diagnosis?: string | null
          last_diagnosis_at?: string | null
          last_poll_error?: string | null
          comments_enabled?: boolean
          comments_hourly_cap?: number
          comments_last_error?: string | null
          comments_last_polled_at?: string | null
          last_polled_at?: string | null
          last_webhook_at?: string | null
          mode?: string
          model?: string
          retry_draft_id?: string | null
          updated_at?: string
          updated_by?: string | null
          webhook_poll_at?: string | null
        }
        Relationships: []
      }
      ig_sales_threads: {
        Row: {
          conversation_id: string
          conversation_updated_at: string | null
          created_at: string
          customer_igsid: string
          customer_username: string | null
          handoff_reason: string | null
          id: string
          last_customer_message_at: string | null
          last_handled_message_id: string | null
          last_message_at: string | null
          last_message_id: string | null
          media: NonNullable<Json>
          merchant_id: string | null
          merchant_linked_at: string | null
          messages: NonNullable<Json>
          old_reply_at: string | null
          signup_code: string
          status: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          conversation_id: string
          conversation_updated_at?: string | null
          created_at?: string
          customer_igsid: string
          customer_username?: string | null
          handoff_reason?: string | null
          id?: string
          last_customer_message_at?: string | null
          last_handled_message_id?: string | null
          last_message_at?: string | null
          last_message_id?: string | null
          media?: NonNullable<Json>
          merchant_id?: string | null
          merchant_linked_at?: string | null
          messages?: NonNullable<Json>
          old_reply_at?: string | null
          signup_code?: string
          status?: string
          updated_at?: string
        }
        Update: {
          conversation_id?: string
          conversation_updated_at?: string | null
          created_at?: string
          customer_igsid?: string
          customer_username?: string | null
          handoff_reason?: string | null
          id?: string
          last_customer_message_at?: string | null
          last_handled_message_id?: string | null
          last_message_at?: string | null
          last_message_id?: string | null
          media?: NonNullable<Json>
          merchant_id?: string | null
          merchant_linked_at?: string | null
          messages?: NonNullable<Json>
          old_reply_at?: string | null
          signup_code?: string
          status?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "ig_sales_threads_merchant_id_fkey"
            columns: ["merchant_id"]
            isOneToOne: false
            referencedRelation: "merchants"
            referencedColumns: ["id"]
          },
        ]
      }
      installment_plans: {
        Row: {
          created_at: string
          created_by: string | null
          customer_id: string
          id: string
          merchant_id: string
          note: string | null
          status: string
          title: string
          total_millimes: number
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          created_by?: string | null
          customer_id: string
          id?: string
          merchant_id: string
          note?: string | null
          status?: string
          title: string
          total_millimes: number
          updated_at?: string
        }
        Update: {
          created_at?: string
          created_by?: string | null
          customer_id?: string
          id?: string
          merchant_id?: string
          note?: string | null
          status?: string
          title?: string
          total_millimes?: number
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "installment_plans_customer_id_fkey"
            columns: ["customer_id"]
            isOneToOne: false
            referencedRelation: "customers"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "installment_plans_merchant_id_fkey"
            columns: ["merchant_id"]
            isOneToOne: false
            referencedRelation: "merchants"
            referencedColumns: ["id"]
          },
        ]
      }
      installments: {
        Row: {
          amount_millimes: number
          created_at: string
          customer_id: string
          due_date: string
          id: string
          last_reminder_days: number | null
          merchant_id: string
          paid_at: string | null
          plan_id: string
          reminded_0_at: string | null
          reminded_1_at: string | null
          reminded_10_at: string | null
          reminded_7_at: string | null
          seq: number
        }
        ComputedFields: never
        Insert: {
          amount_millimes: number
          created_at?: string
          customer_id: string
          due_date: string
          id?: string
          last_reminder_days?: number | null
          merchant_id: string
          paid_at?: string | null
          plan_id: string
          reminded_0_at?: string | null
          reminded_1_at?: string | null
          reminded_10_at?: string | null
          reminded_7_at?: string | null
          seq: number
        }
        Update: {
          amount_millimes?: number
          created_at?: string
          customer_id?: string
          due_date?: string
          id?: string
          last_reminder_days?: number | null
          merchant_id?: string
          paid_at?: string | null
          plan_id?: string
          reminded_0_at?: string | null
          reminded_1_at?: string | null
          reminded_10_at?: string | null
          reminded_7_at?: string | null
          seq?: number
        }
        Relationships: [
          {
            foreignKeyName: "installments_customer_id_fkey"
            columns: ["customer_id"]
            isOneToOne: false
            referencedRelation: "customers"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "installments_merchant_id_fkey"
            columns: ["merchant_id"]
            isOneToOne: false
            referencedRelation: "merchants"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "installments_plan_id_fkey"
            columns: ["plan_id"]
            isOneToOne: false
            referencedRelation: "installment_plans"
            referencedColumns: ["id"]
          },
        ]
      }
      integrations: {
        Row: {
          config: NonNullable<Json>
          created_at: string
          id: string
          last_error: string | null
          last_verified_at: string | null
          merchant_id: string | null
          provider: string
          secret_ciphertext: string | null
          secret_hints: NonNullable<Json>
          status: Database["public"]["Enums"]["integration_status"]
          updated_at: string
          updated_by: string | null
        }
        ComputedFields: never
        Insert: {
          config?: NonNullable<Json>
          created_at?: string
          id?: string
          last_error?: string | null
          last_verified_at?: string | null
          merchant_id?: string | null
          provider: string
          secret_ciphertext?: string | null
          secret_hints?: NonNullable<Json>
          status?: Database["public"]["Enums"]["integration_status"]
          updated_at?: string
          updated_by?: string | null
        }
        Update: {
          config?: NonNullable<Json>
          created_at?: string
          id?: string
          last_error?: string | null
          last_verified_at?: string | null
          merchant_id?: string | null
          provider?: string
          secret_ciphertext?: string | null
          secret_hints?: NonNullable<Json>
          status?: Database["public"]["Enums"]["integration_status"]
          updated_at?: string
          updated_by?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "integrations_merchant_id_fkey"
            columns: ["merchant_id"]
            isOneToOne: false
            referencedRelation: "merchants"
            referencedColumns: ["id"]
          },
        ]
      }
      invitations: {
        Row: {
          accepted_at: string | null
          created_at: string
          email: string
          expires_at: string
          id: string
          invited_by: string | null
          location_ids: string[] | null
          merchant_id: string
          revoked_at: string | null
          role_id: string
          token_hash: string
        }
        ComputedFields: never
        Insert: {
          accepted_at?: string | null
          created_at?: string
          email: string
          expires_at?: string
          id?: string
          invited_by?: string | null
          location_ids?: string[] | null
          merchant_id: string
          revoked_at?: string | null
          role_id: string
          token_hash: string
        }
        Update: {
          accepted_at?: string | null
          created_at?: string
          email?: string
          expires_at?: string
          id?: string
          invited_by?: string | null
          location_ids?: string[] | null
          merchant_id?: string
          revoked_at?: string | null
          role_id?: string
          token_hash?: string
        }
        Relationships: [
          {
            foreignKeyName: "invitations_merchant_id_fkey"
            columns: ["merchant_id"]
            isOneToOne: false
            referencedRelation: "merchants"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "invitations_role_id_fkey"
            columns: ["role_id"]
            isOneToOne: false
            referencedRelation: "roles"
            referencedColumns: ["id"]
          },
        ]
      }
      invoices: {
        Row: {
          created_at: string
          currency: string
          due_at: string | null
          id: string
          issued_at: string
          kind: string
          line_items: NonNullable<Json>
          merchant_id: string
          number: string
          paid_at: string | null
          period_end: string | null
          period_start: string | null
          status: Database["public"]["Enums"]["invoice_status"]
          subscription_id: string | null
          subtotal_millimes: number
          tax_millimes: number
          total_millimes: number
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          currency?: string
          due_at?: string | null
          id?: string
          issued_at?: string
          kind?: string
          line_items?: NonNullable<Json>
          merchant_id: string
          number: string
          paid_at?: string | null
          period_end?: string | null
          period_start?: string | null
          status?: Database["public"]["Enums"]["invoice_status"]
          subscription_id?: string | null
          subtotal_millimes: number
          tax_millimes?: number
          total_millimes: number
        }
        Update: {
          created_at?: string
          currency?: string
          due_at?: string | null
          id?: string
          issued_at?: string
          kind?: string
          line_items?: NonNullable<Json>
          merchant_id?: string
          number?: string
          paid_at?: string | null
          period_end?: string | null
          period_start?: string | null
          status?: Database["public"]["Enums"]["invoice_status"]
          subscription_id?: string | null
          subtotal_millimes?: number
          tax_millimes?: number
          total_millimes?: number
        }
        Relationships: [
          {
            foreignKeyName: "invoices_merchant_id_fkey"
            columns: ["merchant_id"]
            isOneToOne: false
            referencedRelation: "merchants"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "invoices_subscription_id_fkey"
            columns: ["subscription_id"]
            isOneToOne: false
            referencedRelation: "subscriptions"
            referencedColumns: ["id"]
          },
        ]
      }
      issued_coupons: {
        Row: {
          campaign_id: string | null
          card_id: string | null
          coupon_id: string
          created_at: string
          customer_id: string
          expires_at: string | null
          id: string
          issued_by: string | null
          merchant_id: string
          public_token: string
          redemption_id: string | null
          reminded_at: string | null
          serial: string
          status: string
          updated_at: string
          used_at: string | null
          used_by: string | null
        }
        ComputedFields: never
        Insert: {
          campaign_id?: string | null
          card_id?: string | null
          coupon_id: string
          created_at?: string
          customer_id: string
          expires_at?: string | null
          id?: string
          issued_by?: string | null
          merchant_id: string
          public_token?: string
          redemption_id?: string | null
          reminded_at?: string | null
          serial?: string
          status?: string
          updated_at?: string
          used_at?: string | null
          used_by?: string | null
        }
        Update: {
          campaign_id?: string | null
          card_id?: string | null
          coupon_id?: string
          created_at?: string
          customer_id?: string
          expires_at?: string | null
          id?: string
          issued_by?: string | null
          merchant_id?: string
          public_token?: string
          redemption_id?: string | null
          reminded_at?: string | null
          serial?: string
          status?: string
          updated_at?: string
          used_at?: string | null
          used_by?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "issued_coupons_campaign_id_fkey"
            columns: ["campaign_id"]
            isOneToOne: false
            referencedRelation: "campaigns"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "issued_coupons_card_id_fkey"
            columns: ["card_id"]
            isOneToOne: false
            referencedRelation: "loyalty_cards"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "issued_coupons_coupon_id_fkey"
            columns: ["coupon_id"]
            isOneToOne: false
            referencedRelation: "coupons"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "issued_coupons_customer_id_fkey"
            columns: ["customer_id"]
            isOneToOne: false
            referencedRelation: "customers"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "issued_coupons_merchant_id_fkey"
            columns: ["merchant_id"]
            isOneToOne: false
            referencedRelation: "merchants"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "issued_coupons_redemption_id_fkey"
            columns: ["redemption_id"]
            isOneToOne: false
            referencedRelation: "coupon_redemptions"
            referencedColumns: ["id"]
          },
        ]
      }
      location_campaigns: {
        Row: {
          coupon_id: string | null
          created_at: string
          created_by: string | null
          ends_at: string
          id: string
          last_published_at: string | null
          location_ids: string[]
          merchant_id: string
          message: string
          name: string
          passes_updated: number
          program_ids: string[] | null
          starts_at: string
          status: Database["public"]["Enums"]["location_campaign_status"]
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          coupon_id?: string | null
          created_at?: string
          created_by?: string | null
          ends_at: string
          id?: string
          last_published_at?: string | null
          location_ids: string[]
          merchant_id: string
          message: string
          name: string
          passes_updated?: number
          program_ids?: string[] | null
          starts_at: string
          status?: Database["public"]["Enums"]["location_campaign_status"]
          updated_at?: string
        }
        Update: {
          coupon_id?: string | null
          created_at?: string
          created_by?: string | null
          ends_at?: string
          id?: string
          last_published_at?: string | null
          location_ids?: string[]
          merchant_id?: string
          message?: string
          name?: string
          passes_updated?: number
          program_ids?: string[] | null
          starts_at?: string
          status?: Database["public"]["Enums"]["location_campaign_status"]
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "location_campaigns_coupon_id_fkey"
            columns: ["coupon_id"]
            isOneToOne: false
            referencedRelation: "coupons"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "location_campaigns_merchant_id_fkey"
            columns: ["merchant_id"]
            isOneToOne: false
            referencedRelation: "merchants"
            referencedColumns: ["id"]
          },
        ]
      }
      locations: {
        Row: {
          address: string | null
          city: string | null
          created_at: string
          geo_enabled: boolean
          geo_message: string | null
          geo_radius_m: number
          id: string
          is_active: boolean
          latitude: number | null
          longitude: number | null
          merchant_id: string
          name: string
          nfc_reader_id: string | null
          phone: string | null
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          address?: string | null
          city?: string | null
          created_at?: string
          geo_enabled?: boolean
          geo_message?: string | null
          geo_radius_m?: number
          id?: string
          is_active?: boolean
          latitude?: number | null
          longitude?: number | null
          merchant_id: string
          name: string
          nfc_reader_id?: string | null
          phone?: string | null
          updated_at?: string
        }
        Update: {
          address?: string | null
          city?: string | null
          created_at?: string
          geo_enabled?: boolean
          geo_message?: string | null
          geo_radius_m?: number
          id?: string
          is_active?: boolean
          latitude?: number | null
          longitude?: number | null
          merchant_id?: string
          name?: string
          nfc_reader_id?: string | null
          phone?: string | null
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "locations_merchant_id_fkey"
            columns: ["merchant_id"]
            isOneToOne: false
            referencedRelation: "merchants"
            referencedColumns: ["id"]
          },
        ]
      }
      loyalty_cards: {
        Row: {
          balance: number
          created_at: string
          customer_id: string
          id: string
          last_activity_at: string | null
          lifetime_earned: number
          lifetime_redeemed: number
          merchant_id: string
          program_id: string
          public_token: string
          referral_code: string
          rewards_earned: number
          serial: string
          status: Database["public"]["Enums"]["card_status"]
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          balance?: number
          created_at?: string
          customer_id: string
          id?: string
          last_activity_at?: string | null
          lifetime_earned?: number
          lifetime_redeemed?: number
          merchant_id: string
          program_id: string
          public_token?: string
          referral_code?: string
          rewards_earned?: number
          serial?: string
          status?: Database["public"]["Enums"]["card_status"]
          updated_at?: string
        }
        Update: {
          balance?: number
          created_at?: string
          customer_id?: string
          id?: string
          last_activity_at?: string | null
          lifetime_earned?: number
          lifetime_redeemed?: number
          merchant_id?: string
          program_id?: string
          public_token?: string
          referral_code?: string
          rewards_earned?: number
          serial?: string
          status?: Database["public"]["Enums"]["card_status"]
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "loyalty_cards_customer_id_fkey"
            columns: ["customer_id"]
            isOneToOne: false
            referencedRelation: "customers"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "loyalty_cards_merchant_id_fkey"
            columns: ["merchant_id"]
            isOneToOne: false
            referencedRelation: "merchants"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "loyalty_cards_program_id_fkey"
            columns: ["program_id"]
            isOneToOne: false
            referencedRelation: "loyalty_programs"
            referencedColumns: ["id"]
          },
        ]
      }
      loyalty_programs: {
        Row: {
          cooldown_minutes: number
          created_at: string
          description: string | null
          id: string
          max_earn_per_day: number
          max_earn_per_transaction: number
          merchant_id: string
          name: string
          points_expire_days: number | null
          points_per_unit: number | null
          referral_enabled: boolean
          referral_reward: number
          reward_title: string | null
          settings: NonNullable<Json>
          stamps_required: number | null
          status: Database["public"]["Enums"]["program_status"]
          terms: string | null
          type: Database["public"]["Enums"]["program_type"]
          updated_at: string
          welcome_bonus: number
        }
        ComputedFields: never
        Insert: {
          cooldown_minutes?: number
          created_at?: string
          description?: string | null
          id?: string
          max_earn_per_day?: number
          max_earn_per_transaction?: number
          merchant_id: string
          name: string
          points_expire_days?: number | null
          points_per_unit?: number | null
          referral_enabled?: boolean
          referral_reward?: number
          reward_title?: string | null
          settings?: NonNullable<Json>
          stamps_required?: number | null
          status?: Database["public"]["Enums"]["program_status"]
          terms?: string | null
          type: Database["public"]["Enums"]["program_type"]
          updated_at?: string
          welcome_bonus?: number
        }
        Update: {
          cooldown_minutes?: number
          created_at?: string
          description?: string | null
          id?: string
          max_earn_per_day?: number
          max_earn_per_transaction?: number
          merchant_id?: string
          name?: string
          points_expire_days?: number | null
          points_per_unit?: number | null
          referral_enabled?: boolean
          referral_reward?: number
          reward_title?: string | null
          settings?: NonNullable<Json>
          stamps_required?: number | null
          status?: Database["public"]["Enums"]["program_status"]
          terms?: string | null
          type?: Database["public"]["Enums"]["program_type"]
          updated_at?: string
          welcome_bonus?: number
        }
        Relationships: [
          {
            foreignKeyName: "loyalty_programs_merchant_id_fkey"
            columns: ["merchant_id"]
            isOneToOne: false
            referencedRelation: "merchants"
            referencedColumns: ["id"]
          },
        ]
      }
      loyalty_transactions: {
        Row: {
          amount: number
          balance_after: number
          card_id: string
          created_at: string
          customer_id: string
          id: string
          idempotency_key: string
          kind: Database["public"]["Enums"]["ledger_kind"]
          location_id: string | null
          merchant_id: string
          metadata: NonNullable<Json>
          note: string | null
          performed_by: string | null
          program_id: string
          purchase_amount_millimes: number | null
          reversed_transaction_id: string | null
          reward_id: string | null
          source: string
        }
        ComputedFields: never
        Insert: {
          amount: number
          balance_after: number
          card_id: string
          created_at?: string
          customer_id: string
          id?: string
          idempotency_key: string
          kind: Database["public"]["Enums"]["ledger_kind"]
          location_id?: string | null
          merchant_id: string
          metadata?: NonNullable<Json>
          note?: string | null
          performed_by?: string | null
          program_id: string
          purchase_amount_millimes?: number | null
          reversed_transaction_id?: string | null
          reward_id?: string | null
          source?: string
        }
        Update: {
          amount?: number
          balance_after?: number
          card_id?: string
          created_at?: string
          customer_id?: string
          id?: string
          idempotency_key?: string
          kind?: Database["public"]["Enums"]["ledger_kind"]
          location_id?: string | null
          merchant_id?: string
          metadata?: NonNullable<Json>
          note?: string | null
          performed_by?: string | null
          program_id?: string
          purchase_amount_millimes?: number | null
          reversed_transaction_id?: string | null
          reward_id?: string | null
          source?: string
        }
        Relationships: [
          {
            foreignKeyName: "loyalty_transactions_card_id_fkey"
            columns: ["card_id"]
            isOneToOne: false
            referencedRelation: "loyalty_cards"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "loyalty_transactions_customer_id_fkey"
            columns: ["customer_id"]
            isOneToOne: false
            referencedRelation: "customers"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "loyalty_transactions_location_id_fkey"
            columns: ["location_id"]
            isOneToOne: false
            referencedRelation: "locations"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "loyalty_transactions_merchant_id_fkey"
            columns: ["merchant_id"]
            isOneToOne: false
            referencedRelation: "merchants"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "loyalty_transactions_program_id_fkey"
            columns: ["program_id"]
            isOneToOne: false
            referencedRelation: "loyalty_programs"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "loyalty_transactions_reversed_transaction_id_fkey"
            columns: ["reversed_transaction_id"]
            isOneToOne: false
            referencedRelation: "loyalty_transactions"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "loyalty_tx_reward_fk"
            columns: ["reward_id"]
            isOneToOne: false
            referencedRelation: "rewards"
            referencedColumns: ["id"]
          },
        ]
      }
      menu_calls: {
        Row: {
          created_at: string
          done: boolean
          done_at: string | null
          done_by: string | null
          id: string
          kind: string
          merchant_id: string
          table_no: number
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          done?: boolean
          done_at?: string | null
          done_by?: string | null
          id?: string
          kind: string
          merchant_id: string
          table_no: number
        }
        Update: {
          created_at?: string
          done?: boolean
          done_at?: string | null
          done_by?: string | null
          id?: string
          kind?: string
          merchant_id?: string
          table_no?: number
        }
        Relationships: [
          {
            foreignKeyName: "menu_calls_merchant_id_fkey"
            columns: ["merchant_id"]
            isOneToOne: false
            referencedRelation: "merchants"
            referencedColumns: ["id"]
          },
        ]
      }
      menu_dishes: {
        Row: {
          allergens: string[]
          available: boolean
          category: string
          created_at: string
          description: NonNullable<Json>
          id: string
          image_url: string | null
          ios_model_url: string | null
          kcal: number | null
          key: string
          merchant_id: string
          model_url: string | null
          name: NonNullable<Json>
          options: NonNullable<Json>
          popular: boolean
          prep_minutes: number
          price_millimes: number
          sort: number
          spicy: number
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          allergens?: string[]
          available?: boolean
          category: string
          created_at?: string
          description?: NonNullable<Json>
          id?: string
          image_url?: string | null
          ios_model_url?: string | null
          kcal?: number | null
          key: string
          merchant_id: string
          model_url?: string | null
          name: NonNullable<Json>
          options?: NonNullable<Json>
          popular?: boolean
          prep_minutes?: number
          price_millimes: number
          sort?: number
          spicy?: number
          updated_at?: string
        }
        Update: {
          allergens?: string[]
          available?: boolean
          category?: string
          created_at?: string
          description?: NonNullable<Json>
          id?: string
          image_url?: string | null
          ios_model_url?: string | null
          kcal?: number | null
          key?: string
          merchant_id?: string
          model_url?: string | null
          name?: NonNullable<Json>
          options?: NonNullable<Json>
          popular?: boolean
          prep_minutes?: number
          price_millimes?: number
          sort?: number
          spicy?: number
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "menu_dishes_merchant_id_fkey"
            columns: ["merchant_id"]
            isOneToOne: false
            referencedRelation: "merchants"
            referencedColumns: ["id"]
          },
        ]
      }
      menu_driver_positions: {
        Row: {
          accuracy_m: number | null
          driver_id: string
          lat: number
          lng: number
          merchant_id: string
          order_id: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          accuracy_m?: number | null
          driver_id: string
          lat: number
          lng: number
          merchant_id: string
          order_id: string
          updated_at?: string
        }
        Update: {
          accuracy_m?: number | null
          driver_id?: string
          lat?: number
          lng?: number
          merchant_id?: string
          order_id?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "menu_driver_positions_merchant_id_fkey"
            columns: ["merchant_id"]
            isOneToOne: false
            referencedRelation: "merchants"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "menu_driver_positions_order_id_fkey"
            columns: ["order_id"]
            isOneToOne: true
            referencedRelation: "menu_orders"
            referencedColumns: ["id"]
          },
        ]
      }
      menu_order_items: {
        Row: {
          dish_id: string | null
          dish_key: string
          id: string
          merchant_id: string
          name: NonNullable<Json>
          options: NonNullable<Json>
          order_id: string
          position: number
          qty: number
          unit_price_millimes: number
        }
        ComputedFields: never
        Insert: {
          dish_id?: string | null
          dish_key: string
          id?: string
          merchant_id: string
          name: NonNullable<Json>
          options?: NonNullable<Json>
          order_id: string
          position?: number
          qty: number
          unit_price_millimes: number
        }
        Update: {
          dish_id?: string | null
          dish_key?: string
          id?: string
          merchant_id?: string
          name?: NonNullable<Json>
          options?: NonNullable<Json>
          order_id?: string
          position?: number
          qty?: number
          unit_price_millimes?: number
        }
        Relationships: [
          {
            foreignKeyName: "menu_order_items_dish_id_fkey"
            columns: ["dish_id"]
            isOneToOne: false
            referencedRelation: "menu_dishes"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "menu_order_items_merchant_id_fkey"
            columns: ["merchant_id"]
            isOneToOne: false
            referencedRelation: "merchants"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "menu_order_items_order_id_fkey"
            columns: ["order_id"]
            isOneToOne: false
            referencedRelation: "menu_orders"
            referencedColumns: ["id"]
          },
        ]
      }
      menu_orders: {
        Row: {
          accepted_at: string | null
          address: string | null
          address_notes: string | null
          assigned_at: string | null
          cancelled_at: string | null
          closed_at: string | null
          collected_millimes: number | null
          commission_millimes: number
          commission_rate: number
          confirmed_at: string | null
          created_at: string
          customer_name: string | null
          customer_phone: string | null
          delivery_fee_millimes: number
          distance_km: number | null
          driver_compensation_millimes: number
          driver_fee_share_millimes: number
          driver_id: string | null
          driver_paid_at: string | null
          driver_paid_millimes: number | null
          driver_refund_millimes: number
          driver_refunded_at: string | null
          fail_note: string | null
          fail_reason: string | null
          failed_loss_millimes: number
          food_millimes: number | null
          handled_by: string | null
          id: string
          kind: string
          lang: string | null
          lat: number | null
          lng: number | null
          merchant_id: string
          merchant_loss_millimes: number
          notes: string | null
          number: number
          out_at: string | null
          paid_at: string | null
          ready_at: string | null
          reject_reason: string | null
          served_at: string | null
          status: string
          table_no: number | null
          total_millimes: number
          tracking_token: string | null
          updated_at: string
          vayro_loss_millimes: number
        }
        ComputedFields: never
        Insert: {
          accepted_at?: string | null
          address?: string | null
          address_notes?: string | null
          assigned_at?: string | null
          cancelled_at?: string | null
          closed_at?: string | null
          collected_millimes?: number | null
          commission_millimes?: number
          commission_rate?: number
          confirmed_at?: string | null
          created_at?: string
          customer_name?: string | null
          customer_phone?: string | null
          delivery_fee_millimes?: number
          distance_km?: number | null
          driver_compensation_millimes?: number
          driver_fee_share_millimes?: number
          driver_id?: string | null
          driver_paid_at?: string | null
          driver_paid_millimes?: number | null
          driver_refund_millimes?: number
          driver_refunded_at?: string | null
          fail_note?: string | null
          fail_reason?: string | null
          failed_loss_millimes?: number
          food_millimes?: number | null
          handled_by?: string | null
          id?: string
          kind?: string
          lang?: string | null
          lat?: number | null
          lng?: number | null
          merchant_id: string
          merchant_loss_millimes?: number
          notes?: string | null
          number: number
          out_at?: string | null
          paid_at?: string | null
          ready_at?: string | null
          reject_reason?: string | null
          served_at?: string | null
          status?: string
          table_no?: number | null
          total_millimes: number
          tracking_token?: string | null
          updated_at?: string
          vayro_loss_millimes?: number
        }
        Update: {
          accepted_at?: string | null
          address?: string | null
          address_notes?: string | null
          assigned_at?: string | null
          cancelled_at?: string | null
          closed_at?: string | null
          collected_millimes?: number | null
          commission_millimes?: number
          commission_rate?: number
          confirmed_at?: string | null
          created_at?: string
          customer_name?: string | null
          customer_phone?: string | null
          delivery_fee_millimes?: number
          distance_km?: number | null
          driver_compensation_millimes?: number
          driver_fee_share_millimes?: number
          driver_id?: string | null
          driver_paid_at?: string | null
          driver_paid_millimes?: number | null
          driver_refund_millimes?: number
          driver_refunded_at?: string | null
          fail_note?: string | null
          fail_reason?: string | null
          failed_loss_millimes?: number
          food_millimes?: number | null
          handled_by?: string | null
          id?: string
          kind?: string
          lang?: string | null
          lat?: number | null
          lng?: number | null
          merchant_id?: string
          merchant_loss_millimes?: number
          notes?: string | null
          number?: number
          out_at?: string | null
          paid_at?: string | null
          ready_at?: string | null
          reject_reason?: string | null
          served_at?: string | null
          status?: string
          table_no?: number | null
          total_millimes?: number
          tracking_token?: string | null
          updated_at?: string
          vayro_loss_millimes?: number
        }
        Relationships: [
          {
            foreignKeyName: "menu_orders_merchant_id_fkey"
            columns: ["merchant_id"]
            isOneToOne: false
            referencedRelation: "merchants"
            referencedColumns: ["id"]
          },
        ]
      }
      menu_settings: {
        Row: {
          contact_phone: string | null
          created_at: string
          currency: string
          delivery_base_fee_millimes: number | null
          delivery_base_km: number | null
          delivery_enabled: boolean
          delivery_max_km: number
          delivery_per_km_millimes: number | null
          enabled: boolean
          merchant_id: string
          min_order_millimes: number | null
          name: NonNullable<Json>
          online_enabled: boolean
          ordering_enabled: boolean
          pickup_enabled: boolean
          store_lat: number | null
          store_lng: number | null
          tagline: NonNullable<Json>
          theme: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          contact_phone?: string | null
          created_at?: string
          currency?: string
          delivery_base_fee_millimes?: number | null
          delivery_base_km?: number | null
          delivery_enabled?: boolean
          delivery_max_km?: number
          delivery_per_km_millimes?: number | null
          enabled?: boolean
          merchant_id: string
          min_order_millimes?: number | null
          name?: NonNullable<Json>
          online_enabled?: boolean
          ordering_enabled?: boolean
          pickup_enabled?: boolean
          store_lat?: number | null
          store_lng?: number | null
          tagline?: NonNullable<Json>
          theme?: string
          updated_at?: string
        }
        Update: {
          contact_phone?: string | null
          created_at?: string
          currency?: string
          delivery_base_fee_millimes?: number | null
          delivery_base_km?: number | null
          delivery_enabled?: boolean
          delivery_max_km?: number
          delivery_per_km_millimes?: number | null
          enabled?: boolean
          merchant_id?: string
          min_order_millimes?: number | null
          name?: NonNullable<Json>
          online_enabled?: boolean
          ordering_enabled?: boolean
          pickup_enabled?: boolean
          store_lat?: number | null
          store_lng?: number | null
          tagline?: NonNullable<Json>
          theme?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "menu_settings_merchant_id_fkey"
            columns: ["merchant_id"]
            isOneToOne: true
            referencedRelation: "merchants"
            referencedColumns: ["id"]
          },
        ]
      }
      menu_tables: {
        Row: {
          active: boolean
          created_at: string
          id: string
          label: string | null
          merchant_id: string
          number: number
        }
        ComputedFields: never
        Insert: {
          active?: boolean
          created_at?: string
          id?: string
          label?: string | null
          merchant_id: string
          number: number
        }
        Update: {
          active?: boolean
          created_at?: string
          id?: string
          label?: string | null
          merchant_id?: string
          number?: number
        }
        Relationships: [
          {
            foreignKeyName: "menu_tables_merchant_id_fkey"
            columns: ["merchant_id"]
            isOneToOne: false
            referencedRelation: "merchants"
            referencedColumns: ["id"]
          },
        ]
      }
      merchant_members: {
        Row: {
          created_at: string
          id: string
          is_support: boolean
          last_active_at: string | null
          location_ids: string[] | null
          merchant_id: string
          pin_hash: string | null
          role_id: string
          status: Database["public"]["Enums"]["member_status"]
          support_until: string | null
          title: string | null
          updated_at: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          id?: string
          is_support?: boolean
          last_active_at?: string | null
          location_ids?: string[] | null
          merchant_id: string
          pin_hash?: string | null
          role_id: string
          status?: Database["public"]["Enums"]["member_status"]
          support_until?: string | null
          title?: string | null
          updated_at?: string
          user_id: string
        }
        Update: {
          created_at?: string
          id?: string
          is_support?: boolean
          last_active_at?: string | null
          location_ids?: string[] | null
          merchant_id?: string
          pin_hash?: string | null
          role_id?: string
          status?: Database["public"]["Enums"]["member_status"]
          support_until?: string | null
          title?: string | null
          updated_at?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "merchant_members_merchant_id_fkey"
            columns: ["merchant_id"]
            isOneToOne: false
            referencedRelation: "merchants"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "merchant_members_role_id_fkey"
            columns: ["role_id"]
            isOneToOne: false
            referencedRelation: "roles"
            referencedColumns: ["id"]
          },
        ]
      }
      merchants: {
        Row: {
          accent_color: string
          address: string | null
          brand_color: string
          city: string | null
          country: string
          created_at: string
          created_by: string | null
          currency: string
          email: string | null
          id: string
          industry: string | null
          is_demo: boolean
          legal_name: string | null
          locale: string
          logo_path: string | null
          maps_url: string | null
          name: string
          onboarding_completed_at: string | null
          partner_id: string | null
          phone: string | null
          review_url: string | null
          sales_rep_id: string | null
          settings: NonNullable<Json>
          slug: string
          status: Database["public"]["Enums"]["merchant_status"]
          suspended_at: string | null
          suspended_by_partner: boolean
          suspended_reason: string | null
          tax_id: string | null
          timezone: string
          updated_at: string
          website: string | null
        }
        ComputedFields: never
        Insert: {
          accent_color?: string
          address?: string | null
          brand_color?: string
          city?: string | null
          country?: string
          created_at?: string
          created_by?: string | null
          currency?: string
          email?: string | null
          id?: string
          industry?: string | null
          is_demo?: boolean
          legal_name?: string | null
          locale?: string
          logo_path?: string | null
          maps_url?: string | null
          name: string
          onboarding_completed_at?: string | null
          partner_id?: string | null
          phone?: string | null
          review_url?: string | null
          sales_rep_id?: string | null
          settings?: NonNullable<Json>
          slug: string
          status?: Database["public"]["Enums"]["merchant_status"]
          suspended_at?: string | null
          suspended_by_partner?: boolean
          suspended_reason?: string | null
          tax_id?: string | null
          timezone?: string
          updated_at?: string
          website?: string | null
        }
        Update: {
          accent_color?: string
          address?: string | null
          brand_color?: string
          city?: string | null
          country?: string
          created_at?: string
          created_by?: string | null
          currency?: string
          email?: string | null
          id?: string
          industry?: string | null
          is_demo?: boolean
          legal_name?: string | null
          locale?: string
          logo_path?: string | null
          maps_url?: string | null
          name?: string
          onboarding_completed_at?: string | null
          partner_id?: string | null
          phone?: string | null
          review_url?: string | null
          sales_rep_id?: string | null
          settings?: NonNullable<Json>
          slug?: string
          status?: Database["public"]["Enums"]["merchant_status"]
          suspended_at?: string | null
          suspended_by_partner?: boolean
          suspended_reason?: string | null
          tax_id?: string | null
          timezone?: string
          updated_at?: string
          website?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "merchants_partner_id_fkey"
            columns: ["partner_id"]
            isOneToOne: false
            referencedRelation: "partners"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "merchants_sales_rep_id_fkey"
            columns: ["sales_rep_id"]
            isOneToOne: false
            referencedRelation: "sales_reps"
            referencedColumns: ["id"]
          },
        ]
      }
      notifications: {
        Row: {
          body: string | null
          created_at: string
          id: string
          link: string | null
          merchant_id: string | null
          read_at: string | null
          title: string
          type: string
          user_id: string | null
        }
        ComputedFields: never
        Insert: {
          body?: string | null
          created_at?: string
          id?: string
          link?: string | null
          merchant_id?: string | null
          read_at?: string | null
          title: string
          type: string
          user_id?: string | null
        }
        Update: {
          body?: string | null
          created_at?: string
          id?: string
          link?: string | null
          merchant_id?: string | null
          read_at?: string | null
          title?: string
          type?: string
          user_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "notifications_merchant_id_fkey"
            columns: ["merchant_id"]
            isOneToOne: false
            referencedRelation: "merchants"
            referencedColumns: ["id"]
          },
        ]
      }
      partner_activations: {
        Row: {
          created_at: string
          created_by: string | null
          decided_at: string | null
          decided_by: string | null
          id: string
          locations: number
          merchant_id: string
          months: number
          note: string | null
          partner_id: string
          period_end: string | null
          period_start: string | null
          plan_id: string | null
          reference_millimes: number
          sale_millimes: number
          settlement_id: string | null
          share_millimes: number
          status: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          created_by?: string | null
          decided_at?: string | null
          decided_by?: string | null
          id?: string
          locations?: number
          merchant_id: string
          months: number
          note?: string | null
          partner_id: string
          period_end?: string | null
          period_start?: string | null
          plan_id?: string | null
          reference_millimes: number
          sale_millimes: number
          settlement_id?: string | null
          share_millimes: number
          status?: string
        }
        Update: {
          created_at?: string
          created_by?: string | null
          decided_at?: string | null
          decided_by?: string | null
          id?: string
          locations?: number
          merchant_id?: string
          months?: number
          note?: string | null
          partner_id?: string
          period_end?: string | null
          period_start?: string | null
          plan_id?: string | null
          reference_millimes?: number
          sale_millimes?: number
          settlement_id?: string | null
          share_millimes?: number
          status?: string
        }
        Relationships: [
          {
            foreignKeyName: "partner_activations_merchant_id_fkey"
            columns: ["merchant_id"]
            isOneToOne: false
            referencedRelation: "merchants"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "partner_activations_partner_id_fkey"
            columns: ["partner_id"]
            isOneToOne: false
            referencedRelation: "partners"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "partner_activations_plan_id_fkey"
            columns: ["plan_id"]
            isOneToOne: false
            referencedRelation: "partner_plans"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "partner_activations_settlement_id_fkey"
            columns: ["settlement_id"]
            isOneToOne: false
            referencedRelation: "partner_settlements"
            referencedColumns: ["id"]
          },
        ]
      }
      partner_members: {
        Row: {
          created_at: string
          partner_id: string
          role: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          partner_id: string
          role?: string
          user_id: string
        }
        Update: {
          created_at?: string
          partner_id?: string
          role?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "partner_members_partner_id_fkey"
            columns: ["partner_id"]
            isOneToOne: false
            referencedRelation: "partners"
            referencedColumns: ["id"]
          },
        ]
      }
      partner_notices: {
        Row: {
          body: string
          created_at: string
          id: string
          kind: string
          partner_id: string
          read_at: string | null
        }
        ComputedFields: never
        Insert: {
          body: string
          created_at?: string
          id?: string
          kind: string
          partner_id: string
          read_at?: string | null
        }
        Update: {
          body?: string
          created_at?: string
          id?: string
          kind?: string
          partner_id?: string
          read_at?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "partner_notices_partner_id_fkey"
            columns: ["partner_id"]
            isOneToOne: false
            referencedRelation: "partners"
            referencedColumns: ["id"]
          },
        ]
      }
      partner_plans: {
        Row: {
          active: boolean
          display_millimes: number | null
          id: string
          label: string
          months: number
          partner_id: string
          reference_millimes: number
        }
        ComputedFields: never
        Insert: {
          active?: boolean
          display_millimes?: number | null
          id?: string
          label: string
          months: number
          partner_id: string
          reference_millimes: number
        }
        Update: {
          active?: boolean
          display_millimes?: number | null
          id?: string
          label?: string
          months?: number
          partner_id?: string
          reference_millimes?: number
        }
        Relationships: [
          {
            foreignKeyName: "partner_plans_partner_id_fkey"
            columns: ["partner_id"]
            isOneToOne: false
            referencedRelation: "partners"
            referencedColumns: ["id"]
          },
        ]
      }
      partner_settlements: {
        Row: {
          activations: number
          due_at: string
          due_millimes: number
          id: string
          issued_at: string
          number: string
          paid_at: string | null
          partner_id: string
          payment_reference: string | null
          reason: string
          sales_millimes: number
          status: string
        }
        ComputedFields: never
        Insert: {
          activations?: number
          due_at: string
          due_millimes?: number
          id?: string
          issued_at?: string
          number: string
          paid_at?: string | null
          partner_id: string
          payment_reference?: string | null
          reason?: string
          sales_millimes?: number
          status?: string
        }
        Update: {
          activations?: number
          due_at?: string
          due_millimes?: number
          id?: string
          issued_at?: string
          number?: string
          paid_at?: string | null
          partner_id?: string
          payment_reference?: string | null
          reason?: string
          sales_millimes?: number
          status?: string
        }
        Relationships: [
          {
            foreignKeyName: "partner_settlements_partner_id_fkey"
            columns: ["partner_id"]
            isOneToOne: false
            referencedRelation: "partners"
            referencedColumns: ["id"]
          },
        ]
      }
      partners: {
        Row: {
          accent_color: string
          created_at: string
          credit_limit_millimes: number
          domain: string | null
          email_from: string | null
          id: string
          landing_points: string | null
          landing_subtitle: string | null
          landing_title: string | null
          logo_path: string | null
          name: string
          notes: string | null
          primary_color: string
          share_percent: number
          slug: string
          status: string
          support_email: string | null
          support_phone: string | null
          suspended_manually: boolean
          trial_days: number
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          accent_color?: string
          created_at?: string
          credit_limit_millimes?: number
          domain?: string | null
          email_from?: string | null
          id?: string
          landing_points?: string | null
          landing_subtitle?: string | null
          landing_title?: string | null
          logo_path?: string | null
          name: string
          notes?: string | null
          primary_color?: string
          share_percent?: number
          slug: string
          status?: string
          support_email?: string | null
          support_phone?: string | null
          suspended_manually?: boolean
          trial_days?: number
          updated_at?: string
        }
        Update: {
          accent_color?: string
          created_at?: string
          credit_limit_millimes?: number
          domain?: string | null
          email_from?: string | null
          id?: string
          landing_points?: string | null
          landing_subtitle?: string | null
          landing_title?: string | null
          logo_path?: string | null
          name?: string
          notes?: string | null
          primary_color?: string
          share_percent?: number
          slug?: string
          status?: string
          support_email?: string | null
          support_phone?: string | null
          suspended_manually?: boolean
          trial_days?: number
          updated_at?: string
        }
        Relationships: []
      }
      payment_provider_events: {
        Row: {
          created_at: string
          error: string | null
          event_id: string
          id: string
          payload: NonNullable<Json>
          processed_at: string | null
          provider: string
          type: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          error?: string | null
          event_id: string
          id?: string
          payload: NonNullable<Json>
          processed_at?: string | null
          provider: string
          type: string
        }
        Update: {
          created_at?: string
          error?: string | null
          event_id?: string
          id?: string
          payload?: NonNullable<Json>
          processed_at?: string | null
          provider?: string
          type?: string
        }
        Relationships: []
      }
      payments: {
        Row: {
          amount_millimes: number
          created_at: string
          currency: string
          id: string
          invoice_id: string | null
          merchant_id: string
          method: Database["public"]["Enums"]["payment_method"]
          notes: string | null
          provider: string
          received_at: string
          received_by: string | null
          reference: string | null
        }
        ComputedFields: never
        Insert: {
          amount_millimes: number
          created_at?: string
          currency?: string
          id?: string
          invoice_id?: string | null
          merchant_id: string
          method: Database["public"]["Enums"]["payment_method"]
          notes?: string | null
          provider?: string
          received_at?: string
          received_by?: string | null
          reference?: string | null
        }
        Update: {
          amount_millimes?: number
          created_at?: string
          currency?: string
          id?: string
          invoice_id?: string | null
          merchant_id?: string
          method?: Database["public"]["Enums"]["payment_method"]
          notes?: string | null
          provider?: string
          received_at?: string
          received_by?: string | null
          reference?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "payments_invoice_id_fkey"
            columns: ["invoice_id"]
            isOneToOne: false
            referencedRelation: "invoices"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "payments_merchant_id_fkey"
            columns: ["merchant_id"]
            isOneToOne: false
            referencedRelation: "merchants"
            referencedColumns: ["id"]
          },
        ]
      }
      plan_prices: {
        Row: {
          amount_millimes: number
          badge: string | null
          created_at: string
          currency: string
          id: string
          interval_months: number
          is_active: boolean
          label: string | null
          period: Database["public"]["Enums"]["billing_period"]
          plan_id: string
        }
        ComputedFields: never
        Insert: {
          amount_millimes: number
          badge?: string | null
          created_at?: string
          currency?: string
          id?: string
          interval_months: number
          is_active?: boolean
          label?: string | null
          period: Database["public"]["Enums"]["billing_period"]
          plan_id: string
        }
        Update: {
          amount_millimes?: number
          badge?: string | null
          created_at?: string
          currency?: string
          id?: string
          interval_months?: number
          is_active?: boolean
          label?: string | null
          period?: Database["public"]["Enums"]["billing_period"]
          plan_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "plan_prices_plan_id_fkey"
            columns: ["plan_id"]
            isOneToOne: false
            referencedRelation: "plans"
            referencedColumns: ["id"]
          },
        ]
      }
      plans: {
        Row: {
          created_at: string
          description: string | null
          features: NonNullable<Json>
          id: string
          is_active: boolean
          is_public: boolean
          key: string
          limits: NonNullable<Json>
          name: string
          sort: number
          trial_days: number
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          description?: string | null
          features?: NonNullable<Json>
          id?: string
          is_active?: boolean
          is_public?: boolean
          key: string
          limits?: NonNullable<Json>
          name: string
          sort?: number
          trial_days?: number
          updated_at?: string
        }
        Update: {
          created_at?: string
          description?: string | null
          features?: NonNullable<Json>
          id?: string
          is_active?: boolean
          is_public?: boolean
          key?: string
          limits?: NonNullable<Json>
          name?: string
          sort?: number
          trial_days?: number
          updated_at?: string
        }
        Relationships: []
      }
      platform_admins: {
        Row: {
          created_at: string
          role: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          role?: string
          user_id: string
        }
        Update: {
          created_at?: string
          role?: string
          user_id?: string
        }
        Relationships: []
      }
      platform_settings: {
        Row: {
          key: string
          updated_at: string
          updated_by: string | null
          value: NonNullable<Json>
        }
        ComputedFields: never
        Insert: {
          key: string
          updated_at?: string
          updated_by?: string | null
          value: NonNullable<Json>
        }
        Update: {
          key?: string
          updated_at?: string
          updated_by?: string | null
          value?: NonNullable<Json>
        }
        Relationships: []
      }
      products: {
        Row: {
          active: boolean
          buy_price_millimes: number
          created_at: string
          id: string
          low_stock_threshold: number
          merchant_id: string
          name: string
          reference: string | null
          sell_price_millimes: number
          stock_qty: number
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          active?: boolean
          buy_price_millimes?: number
          created_at?: string
          id?: string
          low_stock_threshold?: number
          merchant_id: string
          name: string
          reference?: string | null
          sell_price_millimes?: number
          stock_qty?: number
          updated_at?: string
        }
        Update: {
          active?: boolean
          buy_price_millimes?: number
          created_at?: string
          id?: string
          low_stock_threshold?: number
          merchant_id?: string
          name?: string
          reference?: string | null
          sell_price_millimes?: number
          stock_qty?: number
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "products_merchant_id_fkey"
            columns: ["merchant_id"]
            isOneToOne: false
            referencedRelation: "merchants"
            referencedColumns: ["id"]
          },
        ]
      }
      profiles: {
        Row: {
          avatar_path: string | null
          created_at: string
          full_name: string | null
          id: string
          last_merchant_id: string | null
          locale: string
          phone: string | null
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          avatar_path?: string | null
          created_at?: string
          full_name?: string | null
          id: string
          last_merchant_id?: string | null
          locale?: string
          phone?: string | null
          updated_at?: string
        }
        Update: {
          avatar_path?: string | null
          created_at?: string
          full_name?: string | null
          id?: string
          last_merchant_id?: string | null
          locale?: string
          phone?: string | null
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "profiles_last_merchant_fk"
            columns: ["last_merchant_id"]
            isOneToOne: false
            referencedRelation: "merchants"
            referencedColumns: ["id"]
          },
        ]
      }
      referrals: {
        Row: {
          completed_at: string | null
          created_at: string
          id: string
          merchant_id: string
          program_id: string
          referred_card_id: string
          referred_customer_id: string
          referrer_card_id: string
          referrer_customer_id: string
          reward: number | null
          status: string
        }
        ComputedFields: never
        Insert: {
          completed_at?: string | null
          created_at?: string
          id?: string
          merchant_id: string
          program_id: string
          referred_card_id: string
          referred_customer_id: string
          referrer_card_id: string
          referrer_customer_id: string
          reward?: number | null
          status?: string
        }
        Update: {
          completed_at?: string | null
          created_at?: string
          id?: string
          merchant_id?: string
          program_id?: string
          referred_card_id?: string
          referred_customer_id?: string
          referrer_card_id?: string
          referrer_customer_id?: string
          reward?: number | null
          status?: string
        }
        Relationships: [
          {
            foreignKeyName: "referrals_merchant_id_fkey"
            columns: ["merchant_id"]
            isOneToOne: false
            referencedRelation: "merchants"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "referrals_program_id_fkey"
            columns: ["program_id"]
            isOneToOne: false
            referencedRelation: "loyalty_programs"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "referrals_referred_card_id_fkey"
            columns: ["referred_card_id"]
            isOneToOne: true
            referencedRelation: "loyalty_cards"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "referrals_referred_customer_id_fkey"
            columns: ["referred_customer_id"]
            isOneToOne: false
            referencedRelation: "customers"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "referrals_referrer_card_id_fkey"
            columns: ["referrer_card_id"]
            isOneToOne: false
            referencedRelation: "loyalty_cards"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "referrals_referrer_customer_id_fkey"
            columns: ["referrer_customer_id"]
            isOneToOne: false
            referencedRelation: "customers"
            referencedColumns: ["id"]
          },
        ]
      }
      review_clicks: {
        Row: {
          created_at: string
          customer_id: string | null
          id: number
          merchant_id: string
          source: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          customer_id?: string | null
          id?: never
          merchant_id: string
          source?: string
        }
        Update: {
          created_at?: string
          customer_id?: string | null
          id?: never
          merchant_id?: string
          source?: string
        }
        Relationships: [
          {
            foreignKeyName: "review_clicks_customer_id_fkey"
            columns: ["customer_id"]
            isOneToOne: false
            referencedRelation: "customers"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "review_clicks_merchant_id_fkey"
            columns: ["merchant_id"]
            isOneToOne: false
            referencedRelation: "merchants"
            referencedColumns: ["id"]
          },
        ]
      }
      reward_redemptions: {
        Row: {
          card_id: string
          code: string
          created_at: string
          customer_id: string
          expires_at: string | null
          id: string
          idempotency_key: string | null
          location_id: string | null
          merchant_id: string
          redeemed_at: string | null
          redeemed_by: string | null
          reward_id: string
          status: Database["public"]["Enums"]["redemption_status"]
          transaction_id: string | null
        }
        ComputedFields: never
        Insert: {
          card_id: string
          code?: string
          created_at?: string
          customer_id: string
          expires_at?: string | null
          id?: string
          idempotency_key?: string | null
          location_id?: string | null
          merchant_id: string
          redeemed_at?: string | null
          redeemed_by?: string | null
          reward_id: string
          status?: Database["public"]["Enums"]["redemption_status"]
          transaction_id?: string | null
        }
        Update: {
          card_id?: string
          code?: string
          created_at?: string
          customer_id?: string
          expires_at?: string | null
          id?: string
          idempotency_key?: string | null
          location_id?: string | null
          merchant_id?: string
          redeemed_at?: string | null
          redeemed_by?: string | null
          reward_id?: string
          status?: Database["public"]["Enums"]["redemption_status"]
          transaction_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "reward_redemptions_card_id_fkey"
            columns: ["card_id"]
            isOneToOne: false
            referencedRelation: "loyalty_cards"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "reward_redemptions_customer_id_fkey"
            columns: ["customer_id"]
            isOneToOne: false
            referencedRelation: "customers"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "reward_redemptions_location_id_fkey"
            columns: ["location_id"]
            isOneToOne: false
            referencedRelation: "locations"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "reward_redemptions_merchant_id_fkey"
            columns: ["merchant_id"]
            isOneToOne: false
            referencedRelation: "merchants"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "reward_redemptions_reward_id_fkey"
            columns: ["reward_id"]
            isOneToOne: false
            referencedRelation: "rewards"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "reward_redemptions_transaction_id_fkey"
            columns: ["transaction_id"]
            isOneToOne: false
            referencedRelation: "loyalty_transactions"
            referencedColumns: ["id"]
          },
        ]
      }
      rewards: {
        Row: {
          cost: number
          created_at: string
          description: string | null
          id: string
          image_path: string | null
          is_active: boolean
          is_milestone: boolean
          merchant_id: string
          name: string
          program_id: string
          sort: number
          stock: number | null
          updated_at: string
          valid_days: number | null
        }
        ComputedFields: never
        Insert: {
          cost: number
          created_at?: string
          description?: string | null
          id?: string
          image_path?: string | null
          is_active?: boolean
          is_milestone?: boolean
          merchant_id: string
          name: string
          program_id: string
          sort?: number
          stock?: number | null
          updated_at?: string
          valid_days?: number | null
        }
        Update: {
          cost?: number
          created_at?: string
          description?: string | null
          id?: string
          image_path?: string | null
          is_active?: boolean
          is_milestone?: boolean
          merchant_id?: string
          name?: string
          program_id?: string
          sort?: number
          stock?: number | null
          updated_at?: string
          valid_days?: number | null
        }
        Relationships: [
          {
            foreignKeyName: "rewards_merchant_id_fkey"
            columns: ["merchant_id"]
            isOneToOne: false
            referencedRelation: "merchants"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "rewards_program_id_fkey"
            columns: ["program_id"]
            isOneToOne: false
            referencedRelation: "loyalty_programs"
            referencedColumns: ["id"]
          },
        ]
      }
      roles: {
        Row: {
          created_at: string
          description: string | null
          id: string
          is_system: boolean
          key: string
          merchant_id: string
          name: string
          permissions: string[]
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          description?: string | null
          id?: string
          is_system?: boolean
          key: string
          merchant_id: string
          name: string
          permissions?: string[]
          updated_at?: string
        }
        Update: {
          created_at?: string
          description?: string | null
          id?: string
          is_system?: boolean
          key?: string
          merchant_id?: string
          name?: string
          permissions?: string[]
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "roles_merchant_id_fkey"
            columns: ["merchant_id"]
            isOneToOne: false
            referencedRelation: "merchants"
            referencedColumns: ["id"]
          },
        ]
      }
      sale_items: {
        Row: {
          id: string
          name: string
          product_id: string | null
          qty: number
          sale_id: string
          unit_cost_millimes: number
          unit_price_millimes: number
        }
        ComputedFields: never
        Insert: {
          id?: string
          name: string
          product_id?: string | null
          qty: number
          sale_id: string
          unit_cost_millimes?: number
          unit_price_millimes: number
        }
        Update: {
          id?: string
          name?: string
          product_id?: string | null
          qty?: number
          sale_id?: string
          unit_cost_millimes?: number
          unit_price_millimes?: number
        }
        Relationships: [
          {
            foreignKeyName: "sale_items_product_id_fkey"
            columns: ["product_id"]
            isOneToOne: false
            referencedRelation: "products"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "sale_items_sale_id_fkey"
            columns: ["sale_id"]
            isOneToOne: false
            referencedRelation: "sales"
            referencedColumns: ["id"]
          },
        ]
      }
      sales: {
        Row: {
          created_at: string
          created_by: string | null
          customer_id: string | null
          customer_name: string | null
          id: string
          invoice_number: string | null
          invoiced_at: string | null
          merchant_id: string
          method: string
          note: string | null
          number: string
          sold_on: string
          status: string
          total_millimes: number
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          created_by?: string | null
          customer_id?: string | null
          customer_name?: string | null
          id?: string
          invoice_number?: string | null
          invoiced_at?: string | null
          merchant_id: string
          method?: string
          note?: string | null
          number: string
          sold_on: string
          status?: string
          total_millimes: number
        }
        Update: {
          created_at?: string
          created_by?: string | null
          customer_id?: string | null
          customer_name?: string | null
          id?: string
          invoice_number?: string | null
          invoiced_at?: string | null
          merchant_id?: string
          method?: string
          note?: string | null
          number?: string
          sold_on?: string
          status?: string
          total_millimes?: number
        }
        Relationships: [
          {
            foreignKeyName: "sales_customer_id_fkey"
            columns: ["customer_id"]
            isOneToOne: false
            referencedRelation: "customers"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "sales_merchant_id_fkey"
            columns: ["merchant_id"]
            isOneToOne: false
            referencedRelation: "merchants"
            referencedColumns: ["id"]
          },
        ]
      }
      sales_payouts: {
        Row: {
          bonus_millimes: number
          commissions_millimes: number
          id: string
          month: string
          new_customers: number
          paid_at: string
          paid_by: string | null
          rep_id: string
          salary_millimes: number
          total_millimes: number
        }
        ComputedFields: never
        Insert: {
          bonus_millimes: number
          commissions_millimes: number
          id?: string
          month: string
          new_customers: number
          paid_at?: string
          paid_by?: string | null
          rep_id: string
          salary_millimes: number
          total_millimes: number
        }
        Update: {
          bonus_millimes?: number
          commissions_millimes?: number
          id?: string
          month?: string
          new_customers?: number
          paid_at?: string
          paid_by?: string | null
          rep_id?: string
          salary_millimes?: number
          total_millimes?: number
        }
        Relationships: [
          {
            foreignKeyName: "sales_payouts_rep_id_fkey"
            columns: ["rep_id"]
            isOneToOne: false
            referencedRelation: "sales_reps"
            referencedColumns: ["id"]
          },
        ]
      }
      sales_reps: {
        Row: {
          base_salary_millimes: number
          code: string
          created_at: string
          demo_merchant_id: string | null
          email: string
          end_date: string | null
          first_rate: number
          full_name: string
          id: string
          monthly_target: number
          phone: string | null
          renewal_rate: number
          start_date: string
          target_bonus_millimes: number
          user_id: string | null
        }
        ComputedFields: never
        Insert: {
          base_salary_millimes?: number
          code: string
          created_at?: string
          demo_merchant_id?: string | null
          email: string
          end_date?: string | null
          first_rate?: number
          full_name: string
          id?: string
          monthly_target?: number
          phone?: string | null
          renewal_rate?: number
          start_date?: string
          target_bonus_millimes?: number
          user_id?: string | null
        }
        Update: {
          base_salary_millimes?: number
          code?: string
          created_at?: string
          demo_merchant_id?: string | null
          email?: string
          end_date?: string | null
          first_rate?: number
          full_name?: string
          id?: string
          monthly_target?: number
          phone?: string | null
          renewal_rate?: number
          start_date?: string
          target_bonus_millimes?: number
          user_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "sales_reps_demo_merchant_id_fkey"
            columns: ["demo_merchant_id"]
            isOneToOne: true
            referencedRelation: "merchants"
            referencedColumns: ["id"]
          },
        ]
      }
      social_channels: {
        Row: {
          comments_backoff_until: string | null
          comments_checked_at: string | null
          comments_cursor: Json
          comments_error: string | null
          comments_error_at: string | null
          comments_failures: number
          comments_since: string | null
          connected_by: string | null
          created_at: string
          external_id: string
          id: string
          last_error: string | null
          last_polled_at: string | null
          merchant_id: string
          name: string
          page_id: string
          platform: string
          poll_backoff_until: string | null
          poll_cursor: string | null
          poll_error: string | null
          poll_error_at: string | null
          poll_failures: number
          poll_since: string | null
          status: string
          subscribe_attempted_at: string | null
          subscription_checked_at: string | null
          subscription_status: string | null
          token_ciphertext: string | null
          token_source: string
          username: string | null
        }
        ComputedFields: never
        Insert: {
          comments_backoff_until?: string | null
          comments_checked_at?: string | null
          comments_cursor?: Json
          comments_error?: string | null
          comments_error_at?: string | null
          comments_failures?: number
          comments_since?: string | null
          connected_by?: string | null
          created_at?: string
          external_id: string
          id?: string
          last_error?: string | null
          last_polled_at?: string | null
          merchant_id: string
          name?: string
          page_id: string
          platform: string
          poll_backoff_until?: string | null
          poll_cursor?: string | null
          poll_error?: string | null
          poll_error_at?: string | null
          poll_failures?: number
          poll_since?: string | null
          status?: string
          subscribe_attempted_at?: string | null
          subscription_checked_at?: string | null
          subscription_status?: string | null
          token_ciphertext?: string | null
          token_source?: string
          username?: string | null
        }
        Update: {
          comments_backoff_until?: string | null
          comments_checked_at?: string | null
          comments_cursor?: Json
          comments_error?: string | null
          comments_error_at?: string | null
          comments_failures?: number
          comments_since?: string | null
          connected_by?: string | null
          created_at?: string
          external_id?: string
          id?: string
          last_error?: string | null
          last_polled_at?: string | null
          merchant_id?: string
          name?: string
          page_id?: string
          platform?: string
          poll_backoff_until?: string | null
          poll_cursor?: string | null
          poll_error?: string | null
          poll_error_at?: string | null
          poll_failures?: number
          poll_since?: string | null
          status?: string
          subscribe_attempted_at?: string | null
          subscription_checked_at?: string | null
          subscription_status?: string | null
          token_ciphertext?: string | null
          token_source?: string
          username?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "social_channels_merchant_id_fkey"
            columns: ["merchant_id"]
            isOneToOne: false
            referencedRelation: "merchants"
            referencedColumns: ["id"]
          },
        ]
      }
      stock_movements: {
        Row: {
          created_at: string
          created_by: string | null
          id: string
          kind: string
          merchant_id: string
          note: string | null
          product_id: string
          qty: number
          sale_id: string | null
          unit_price_millimes: number | null
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          created_by?: string | null
          id?: string
          kind: string
          merchant_id: string
          note?: string | null
          product_id: string
          qty: number
          sale_id?: string | null
          unit_price_millimes?: number | null
        }
        Update: {
          created_at?: string
          created_by?: string | null
          id?: string
          kind?: string
          merchant_id?: string
          note?: string | null
          product_id?: string
          qty?: number
          sale_id?: string | null
          unit_price_millimes?: number | null
        }
        Relationships: [
          {
            foreignKeyName: "stock_movements_merchant_id_fkey"
            columns: ["merchant_id"]
            isOneToOne: false
            referencedRelation: "merchants"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "stock_movements_product_id_fkey"
            columns: ["product_id"]
            isOneToOne: false
            referencedRelation: "products"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "stock_movements_sale_id_fkey"
            columns: ["sale_id"]
            isOneToOne: false
            referencedRelation: "sales"
            referencedColumns: ["id"]
          },
        ]
      }
      subscriptions: {
        Row: {
          cancel_at_period_end: boolean
          canceled_at: string | null
          created_at: string
          current_period_end: string | null
          current_period_start: string | null
          id: string
          merchant_id: string
          notes: string | null
          plan_id: string
          price_id: string | null
          provider: string
          provider_ref: string | null
          quantity: number
          status: Database["public"]["Enums"]["subscription_status"]
          trial_ends_at: string | null
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          cancel_at_period_end?: boolean
          canceled_at?: string | null
          created_at?: string
          current_period_end?: string | null
          current_period_start?: string | null
          id?: string
          merchant_id: string
          notes?: string | null
          plan_id: string
          price_id?: string | null
          provider?: string
          provider_ref?: string | null
          quantity?: number
          status?: Database["public"]["Enums"]["subscription_status"]
          trial_ends_at?: string | null
          updated_at?: string
        }
        Update: {
          cancel_at_period_end?: boolean
          canceled_at?: string | null
          created_at?: string
          current_period_end?: string | null
          current_period_start?: string | null
          id?: string
          merchant_id?: string
          notes?: string | null
          plan_id?: string
          price_id?: string | null
          provider?: string
          provider_ref?: string | null
          quantity?: number
          status?: Database["public"]["Enums"]["subscription_status"]
          trial_ends_at?: string | null
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "subscriptions_merchant_id_fkey"
            columns: ["merchant_id"]
            isOneToOne: true
            referencedRelation: "merchants"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "subscriptions_plan_id_fkey"
            columns: ["plan_id"]
            isOneToOne: false
            referencedRelation: "plans"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "subscriptions_price_id_fkey"
            columns: ["price_id"]
            isOneToOne: false
            referencedRelation: "plan_prices"
            referencedColumns: ["id"]
          },
        ]
      }
      system_logs: {
        Row: {
          context: NonNullable<Json>
          created_at: string
          id: number
          level: string
          message: string
          source: string
        }
        ComputedFields: never
        Insert: {
          context?: NonNullable<Json>
          created_at?: string
          id?: never
          level: string
          message: string
          source: string
        }
        Update: {
          context?: NonNullable<Json>
          created_at?: string
          id?: never
          level?: string
          message?: string
          source?: string
        }
        Relationships: []
      }
      time_blocks: {
        Row: {
          created_at: string
          created_by: string | null
          ends_at: string
          id: string
          merchant_id: string
          reason: string | null
          starts_at: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          created_by?: string | null
          ends_at: string
          id?: string
          merchant_id: string
          reason?: string | null
          starts_at: string
        }
        Update: {
          created_at?: string
          created_by?: string | null
          ends_at?: string
          id?: string
          merchant_id?: string
          reason?: string | null
          starts_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "time_blocks_merchant_id_fkey"
            columns: ["merchant_id"]
            isOneToOne: false
            referencedRelation: "merchants"
            referencedColumns: ["id"]
          },
        ]
      }
      wallet_passes: {
        Row: {
          auth_token_hash: string | null
          card_id: string | null
          created_at: string
          gift_card_id: string | null
          google_class_id: string | null
          google_object_id: string | null
          id: string
          installed_at: string | null
          issued_coupon_id: string | null
          last_pushed_at: string | null
          last_updated_at: string
          merchant_id: string
          pass_type_identifier: string | null
          platform: Database["public"]["Enums"]["wallet_platform"]
          removed_at: string | null
          serial_number: string
          version: number
        }
        ComputedFields: never
        Insert: {
          auth_token_hash?: string | null
          card_id?: string | null
          created_at?: string
          gift_card_id?: string | null
          google_class_id?: string | null
          google_object_id?: string | null
          id?: string
          installed_at?: string | null
          issued_coupon_id?: string | null
          last_pushed_at?: string | null
          last_updated_at?: string
          merchant_id: string
          pass_type_identifier?: string | null
          platform: Database["public"]["Enums"]["wallet_platform"]
          removed_at?: string | null
          serial_number: string
          version?: number
        }
        Update: {
          auth_token_hash?: string | null
          card_id?: string | null
          created_at?: string
          gift_card_id?: string | null
          google_class_id?: string | null
          google_object_id?: string | null
          id?: string
          installed_at?: string | null
          issued_coupon_id?: string | null
          last_pushed_at?: string | null
          last_updated_at?: string
          merchant_id?: string
          pass_type_identifier?: string | null
          platform?: Database["public"]["Enums"]["wallet_platform"]
          removed_at?: string | null
          serial_number?: string
          version?: number
        }
        Relationships: [
          {
            foreignKeyName: "wallet_passes_card_id_fkey"
            columns: ["card_id"]
            isOneToOne: false
            referencedRelation: "loyalty_cards"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "wallet_passes_gift_card_id_fkey"
            columns: ["gift_card_id"]
            isOneToOne: false
            referencedRelation: "gift_cards"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "wallet_passes_issued_coupon_id_fkey"
            columns: ["issued_coupon_id"]
            isOneToOne: false
            referencedRelation: "issued_coupons"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "wallet_passes_merchant_id_fkey"
            columns: ["merchant_id"]
            isOneToOne: false
            referencedRelation: "merchants"
            referencedColumns: ["id"]
          },
        ]
      }
    }
    Views: {
      [_ in never]: never
    }
    Functions: {
      accept_invitation: { Args: { p_token_hash: string }; Returns: string }
      adjust_stock: {
        Args: { p_new_qty: number; p_note?: string; p_product_id: string }
        Returns: Json
      }
      admin_add_partner_member: {
        Args: { p_email: string; p_partner_id: string; p_role?: string }
        Returns: Json
      }
      admin_close_partner_statement: {
        Args: { p_partner_id: string }
        Returns: Json
      }
      admin_create_partner: {
        Args: {
          p_credit_millimes?: number
          p_domain?: string
          p_name: string
          p_share?: number
          p_slug: string
          p_trial_days?: number
        }
        Returns: string
      }
      admin_decide_partner_price: {
        Args: { p_activation_id: string; p_approve: boolean }
        Returns: Json
      }
      admin_end_support: { Args: { p_merchant_id: string }; Returns: Json }
      admin_enter_partner: { Args: { p_partner_id: string }; Returns: Json }
      admin_extend_trial: {
        Args: { p_days: number; p_merchant_id: string }
        Returns: undefined
      }
      admin_location_marketing: {
        Args: Record<PropertyKey, never>
        Returns: {
          campaigns_active: number
          campaigns_total: number
          geo_locations: number
          last_campaign_at: string
          merchant: string
          merchant_id: string
          wallet_passes: number
        }[]
      }
      admin_mark_partner_paid: {
        Args: { p_reference?: string; p_settlement_id: string }
        Returns: Json
      }
      admin_menu_statements: { Args: { p_month: string }; Returns: Json }
      admin_merchants: {
        Args: {
          p_limit?: number
          p_offset?: number
          p_scope?: string
          p_search?: string
          p_status?: string
        }
        Returns: {
          cards: number
          city: string
          created_at: string
          current_period_end: string
          customers: number
          id: string
          last_activity: string
          name: string
          owner_email: string
          partner_id: string
          partner_name: string
          period: Database["public"]["Enums"]["billing_period"]
          phone: string
          quantity: number
          slug: string
          status: Database["public"]["Enums"]["merchant_status"]
          sub_status: Database["public"]["Enums"]["subscription_status"]
          total_count: number
          trial_ends_at: string
        }[]
      }
      admin_partners: {
        Args: Record<PropertyKey, never>
        Returns: {
          created_at: string
          credit: Json
          domain: string
          id: string
          merchants: number
          name: string
          slug: string
          status: string
        }[]
      }
      admin_pay_sales_month: {
        Args: { p_month: string; p_rep: string }
        Returns: undefined
      }
      admin_record_assistant_payment: {
        Args: {
          p_amount_millimes: number
          p_invoice_id?: string
          p_merchant_id: string
          p_method: Database["public"]["Enums"]["payment_method"]
          p_months: number
          p_reference?: string
        }
        Returns: Json
      }
      admin_record_payment: {
        Args: {
          p_amount_millimes: number
          p_invoice_id?: string
          p_merchant_id: string
          p_method: Database["public"]["Enums"]["payment_method"]
          p_notes?: string
          p_price_id: string
          p_quantity: number
          p_reference?: string
        }
        Returns: Json
      }
      admin_sales_reps: {
        Args: Record<PropertyKey, never>
        Returns: {
          code: string
          commissions_this_month: number
          email: string
          end_date: string
          full_name: string
          id: string
          linked: boolean
          merchants: number
          monthly_target: number
          new_this_month: number
          phone: string
          total_this_month: number
          trials_this_month: number
          unpaid_millimes: number
        }[]
      }
      admin_save_sales_rep: {
        Args: {
          p_bonus_millimes: number
          p_code: string
          p_email: string
          p_end: string
          p_first_rate: number
          p_full_name: string
          p_id: string
          p_phone: string
          p_renewal_rate: number
          p_salary_millimes: number
          p_start: string
          p_target: number
        }
        Returns: string
      }
      admin_set_merchant_sales_rep: {
        Args: { p_merchant_id: string; p_rep: string }
        Returns: undefined
      }
      admin_set_merchant_status: {
        Args: {
          p_merchant_id: string
          p_reason?: string
          p_status: Database["public"]["Enums"]["merchant_status"]
        }
        Returns: undefined
      }
      admin_set_partner_status: {
        Args: { p_active: boolean; p_partner_id: string }
        Returns: undefined
      }
      admin_start_support: {
        Args: { p_hours?: number; p_merchant_id: string }
        Returns: Json
      }
      apply_loyalty_transaction: {
        Args: {
          p_amount: number
          p_card_id: string
          p_idempotency_key: string
          p_kind: Database["public"]["Enums"]["ledger_kind"]
          p_location_id?: string
          p_note?: string
          p_purchase_millimes?: number
          p_source?: string
        }
        Returns: Json
      }
      assistant_active: { Args: { p_merchant_id: string }; Returns: boolean }
      assistant_take_reply: {
        Args: { p_input: number; p_merchant: string; p_output: number }
        Returns: boolean
      }
      attach_sales_rep: {
        Args: { p_code: string; p_merchant_id: string }
        Returns: boolean
      }
      book_appointment: {
        Args: {
          p_card_token?: string
          p_code: string
          p_day: string
          p_first_name: string
          p_last_name: string
          p_locale?: string
          p_note: string
          p_phone: string
          p_time: string
        }
        Returns: Json
      }
      booking_availability: {
        Args: { p_code: string; p_day: string }
        Returns: Json
      }
      campaign_audience_count: {
        Args: {
          p_channel: Database["public"]["Enums"]["campaign_channel"]
          p_merchant_id: string
          p_segment: Json
        }
        Returns: Json
      }
      cancel_gift_card: { Args: { p_id: string }; Returns: Json }
      cancel_issued_coupon: { Args: { p_id: string }; Returns: Json }
      cancel_my_appointment: {
        Args: { p_appointment_id: string; p_card_token: string }
        Returns: Json
      }
      cancel_sale: { Args: { p_sale_id: string }; Returns: Json }
      card_announcement: { Args: { p_card_id: string }; Returns: Json }
      card_claimed_milestones: {
        Args: { p_card_id: string }
        Returns: string[]
      }
      check_rate_limit: {
        Args: { p_key: string; p_max: number; p_window_seconds: number }
        Returns: boolean
      }
      claim_gift_card: {
        Args: {
          p_birthday: string
          p_first_name: string
          p_last_name: string
          p_locale?: string
          p_marketing_consent: boolean
          p_phone: string
          p_token: string
        }
        Returns: Json
      }
      complete_appointment: {
        Args: { p_amount_millimes?: number; p_id: string }
        Returns: Json
      }
      create_appointment: {
        Args: {
          p_customer_id: string
          p_force?: boolean
          p_merchant_id: string
          p_minutes: number
          p_note?: string
          p_starts_at: string
        }
        Returns: Json
      }
      create_gift_card: {
        Args: {
          p_amount_millimes: number
          p_expires_at: string
          p_merchant_id: string
          p_message: string
          p_recipient_email: string
          p_recipient_name: string
          p_sender_name: string
          p_title: string
        }
        Returns: Json
      }
      create_invitation: {
        Args: {
          p_email: string
          p_location_ids?: string[]
          p_merchant_id: string
          p_role_id: string
          p_token_hash: string
        }
        Returns: string
      }
      create_merchant: {
        Args: {
          p_city?: string
          p_industry?: string
          p_locale?: string
          p_name: string
          p_phone?: string
          p_slug: string
        }
        Returns: string
      }
      decide_appointment: {
        Args: {
          p_confirm: boolean
          p_force?: boolean
          p_id: string
          p_message?: string
          p_minutes?: number
          p_starts_at?: string
        }
        Returns: Json
      }
      enroll_customer: {
        Args: {
          p_birthday?: string
          p_email: string
          p_first_name: string
          p_last_name: string
          p_link_code: string
          p_locale?: string
          p_marketing_consent?: boolean
          p_phone: string
          p_referral_code?: string
        }
        Returns: Json
      }
      finance_summary: {
        Args: { p_from: string; p_merchant_id: string; p_to: string }
        Returns: Json
      }
      has_merchant_permission: {
        Args: { mid: string; perm: string }
        Returns: boolean
      }
      ig_sales_take_call: {
        Args: { p_model: string; p_thread: string }
        Returns: number
      }
      invitation_preview: { Args: { p_token_hash: string }; Returns: Json }
      invoice_sale: { Args: { p_sale_id: string }; Returns: Json }
      is_merchant_member: { Args: { mid: string }; Returns: boolean }
      is_platform_admin: { Args: Record<PropertyKey, never>; Returns: boolean }
      is_platform_admin_account: {
        Args: Record<PropertyKey, never>
        Returns: boolean
      }
      issue_campaign_coupon: {
        Args: {
          p_campaign_id: string
          p_card_id: string
          p_valid_days?: number
        }
        Returns: Json
      }
      issue_coupon: {
        Args: { p_card_id: string; p_coupon_id: string; p_valid_days?: number }
        Returns: Json
      }
      location_campaign_stats: {
        Args: { p_campaign_id: string }
        Returns: Json
      }
      menu_assign_driver: {
        Args: { p_driver: string; p_order_id: string }
        Returns: Json
      }
      menu_call_staff: {
        Args: { p_kind: string; p_slug: string; p_table: number }
        Returns: Json
      }
      menu_close_call: { Args: { p_call_id: string }; Returns: Json }
      menu_delivery_quote: {
        Args: { p_lat: number; p_lng: number; p_slug: string }
        Returns: Json
      }
      menu_driver_board: { Args: { p_merchant_id: string }; Returns: Json }
      menu_driver_claim: { Args: { p_order_id: string }; Returns: Json }
      menu_driver_position: {
        Args: {
          p_accuracy?: number
          p_lat: number
          p_lng: number
          p_order_id: string
        }
        Returns: Json
      }
      menu_driver_role: { Args: { p_merchant_id: string }; Returns: string }
      menu_driver_set_status: {
        Args: {
          p_note?: string
          p_order_id: string
          p_reason?: string
          p_status: string
        }
        Returns: Json
      }
      menu_drivers: {
        Args: { p_merchant_id: string }
        Returns: {
          active_orders: number
          email: string
          name: string
          user_id: string
        }[]
      }
      menu_mark_driver_refunded: { Args: { p_order_id: string }; Returns: Json }
      menu_online_set_status: {
        Args: {
          p_note?: string
          p_order_id: string
          p_reason?: string
          p_status: string
        }
        Returns: Json
      }
      menu_online_statement: {
        Args: { p_merchant_id: string; p_month: string }
        Returns: Json
      }
      menu_order_status: { Args: { p_order_id: string }; Returns: Json }
      menu_pay_table: {
        Args: { p_merchant_id: string; p_table: number }
        Returns: Json
      }
      menu_place_online_order: {
        Args: {
          p_address?: string
          p_address_notes?: string
          p_items: Json
          p_kind: string
          p_lang?: string
          p_lat?: number
          p_lng?: number
          p_name: string
          p_notes?: string
          p_phone: string
          p_slug: string
        }
        Returns: Json
      }
      menu_place_order: {
        Args: {
          p_items: Json
          p_lang?: string
          p_notes?: string
          p_slug: string
          p_table: number
        }
        Returns: Json
      }
      menu_public: { Args: { p_slug: string }; Returns: Json }
      menu_save_online_settings: {
        Args: { p: Json; p_merchant_id: string }
        Returns: Json
      }
      menu_set_order_status: {
        Args: { p_order_id: string; p_status: string }
        Returns: Json
      }
      menu_track: { Args: { p_token: string }; Returns: Json }
      merchant_analytics: {
        Args: { p_days?: number; p_merchant_id: string }
        Returns: Json
      }
      merchant_is_entitled: { Args: { p_merchant: string }; Returns: boolean }
      merchant_overview: {
        Args: { p_days?: number; p_merchant_id: string }
        Returns: Json
      }
      merchant_overview_range: {
        Args: {
          p_chart_from?: string
          p_from: string
          p_merchant_id: string
          p_to: string
        }
        Returns: Json
      }
      merchant_request_partner_plan: {
        Args: { p_locations: number; p_merchant_id: string; p_plan_id: string }
        Returns: Json
      }
      merchant_team: {
        Args: { p_merchant_id: string }
        Returns: {
          created_at: string
          email: string
          full_name: string
          last_active_at: string
          location_ids: string[]
          member_id: string
          role_id: string
          role_key: string
          role_name: string
          status: Database["public"]["Enums"]["member_status"]
          user_id: string
        }[]
      }
      my_permissions: { Args: { mid: string }; Returns: string[] }
      my_sales_rep: { Args: Record<PropertyKey, never>; Returns: string }
      partner_activate: {
        Args: {
          p_locations?: number
          p_merchant_id: string
          p_note?: string
          p_plan_id: string
          p_sale_millimes?: number
        }
        Returns: Json
      }
      partner_merchants: {
        Args: { p_partner_id: string }
        Returns: {
          city: string
          created_at: string
          locations_paid: number
          locations_used: number
          merchant_id: string
          name: string
          owner_email: string
          period_end: string
          slug: string
          status: Database["public"]["Enums"]["merchant_status"]
          sub_status: Database["public"]["Enums"]["subscription_status"]
          trial_ends_at: string
        }[]
      }
      partner_overview: { Args: { p_partner_id: string }; Returns: Json }
      partner_public_prices: {
        Args: { p_partner_id: string }
        Returns: {
          id: string
          label: string
          months: number
          price_millimes: number
        }[]
      }
      partner_set_display_price: {
        Args: { p_plan_id: string; p_price_millimes: number }
        Returns: undefined
      }
      partner_start_support: {
        Args: { p_hours?: number; p_merchant_id: string }
        Returns: Json
      }
      pay_salary: {
        Args: {
          p_amount_millimes?: number
          p_method?: string
          p_month: string
          p_paid_on?: string
          p_staff_id: string
        }
        Returns: Json
      }
      platform_overview: {
        Args: { p_days?: number; p_scope?: string }
        Returns: Json
      }
      record_purchase: {
        Args: {
          p_due_on?: string
          p_method?: string
          p_on?: string
          p_paid?: boolean
          p_product_id: string
          p_qty: number
          p_supplier?: string
          p_unit_cost_millimes: number
        }
        Returns: Json
      }
      record_sale: {
        Args: {
          p_customer_id?: string
          p_customer_name?: string
          p_items: Json
          p_merchant_id: string
          p_method?: string
          p_note?: string
          p_sold_on?: string
        }
        Returns: Json
      }
      redeem_coupon: {
        Args: {
          p_card_id: string
          p_code: string
          p_idempotency_key: string
          p_location_id?: string
          p_merchant_id: string
        }
        Returns: Json
      }
      redeem_gift_card: {
        Args: {
          p_idempotency_key: string
          p_location_id?: string
          p_merchant_id: string
          p_phone: string
          p_serial: string
        }
        Returns: Json
      }
      redeem_issued_coupon: {
        Args: {
          p_idempotency_key: string
          p_location_id?: string
          p_merchant_id: string
          p_serial: string
        }
        Returns: Json
      }
      redeem_reward: {
        Args: {
          p_card_id: string
          p_idempotency_key: string
          p_location_id?: string
          p_reward_id: string
          p_source?: string
        }
        Returns: Json
      }
      request_assistant_invoice: {
        Args: { p_merchant_id: string; p_months: number }
        Returns: string
      }
      request_subscription_invoice: {
        Args: { p_merchant_id: string; p_price_id: string; p_quantity?: number }
        Returns: string
      }
      resend_gift_card: {
        Args: { p_email?: string; p_id: string }
        Returns: Json
      }
      reverse_transaction: {
        Args: { p_reason: string; p_transaction_id: string }
        Returns: Json
      }
      review_google: {
        Args: { p_merchant?: string; p_token?: string }
        Returns: string
      }
      review_page: {
        Args: { p_merchant?: string; p_token?: string }
        Returns: Json
      }
      salary_due: {
        Args: { p_month: string; p_staff_id: string }
        Returns: Json
      }
      sales_rep_demo: { Args: Record<PropertyKey, never>; Returns: string }
      sales_rep_lines: {
        Args: { p_rep: string }
        Returns: {
          amount_millimes: number
          commission_millimes: number
          kind: string
          merchant_id: string
          merchant_name: string
          month: string
          payment_id: string
          rate: number
          received_at: string
        }[]
      }
      sales_rep_merchants: {
        Args: { p_rep: string }
        Returns: {
          city: string
          commission_millimes: number
          created_at: string
          merchant_id: string
          name: string
          paid_millimes: number
          period_end: string
          sub_status: Database["public"]["Enums"]["subscription_status"]
          trial_ends_at: string
        }[]
      }
      sales_rep_months: {
        Args: { p_rep: string }
        Returns: {
          bonus_millimes: number
          commissions_millimes: number
          month: string
          new_customers: number
          paid_at: string
          salary_millimes: number
          total_millimes: number
        }[]
      }
      schedule_campaign: {
        Args: { p_campaign_id: string; p_send_at?: string }
        Returns: Json
      }
      set_appointment_status: {
        Args: { p_id: string; p_status: string }
        Returns: Json
      }
      submit_feedback: {
        Args: {
          p_contact: string
          p_merchant: string
          p_message: string
          p_rating: number
          p_token: string
        }
        Returns: Json
      }
      worker_claim_jobs: {
        Args: { p_limit?: number }
        Returns: unknown[]
        SetofOptions: {
          from: "*"
          to: "job_queue"
          isOneToOne: false
          isSetofReturn: true
        }
      }
      worker_finish_job: {
        Args: {
          p_defer_seconds?: number
          p_error?: string
          p_id: number
          p_ok: boolean
        }
        Returns: undefined
      }
    }
    Enums: {
      appointment_status:
        | "pending"
        | "confirmed"
        | "declined"
        | "canceled"
        | "completed"
        | "no_show"
      billing_period: "monthly" | "quarterly" | "semiannual" | "annual"
      campaign_channel: "email" | "wallet" | "sms" | "card"
      campaign_status:
        | "draft"
        | "scheduled"
        | "sending"
        | "sent"
        | "canceled"
        | "failed"
      card_status: "active" | "blocked" | "archived"
      coupon_kind: "percent" | "fixed" | "free_item" | "custom"
      coupon_status: "draft" | "active" | "paused" | "expired" | "archived"
      integration_status: "not_configured" | "configured" | "verified" | "error"
      invoice_status: "draft" | "open" | "paid" | "void"
      job_status: "pending" | "running" | "done" | "failed"
      ledger_kind: "earn" | "redeem" | "adjust" | "expire" | "reverse"
      location_campaign_status:
        | "draft"
        | "scheduled"
        | "active"
        | "paused"
        | "ended"
      member_status: "active" | "invited" | "disabled"
      merchant_status: "active" | "suspended" | "closed"
      payment_method: "cash" | "bank_transfer" | "card" | "cheque" | "other"
      program_status: "draft" | "active" | "paused" | "archived"
      program_type: "stamps" | "points" | "visits"
      redemption_status: "issued" | "redeemed" | "expired" | "canceled"
      subscription_status:
        | "trialing"
        | "active"
        | "past_due"
        | "expired"
        | "canceled"
      wallet_platform: "apple" | "google"
    }
    CompositeTypes: {
      [_ in never]: never
    }
  }
}

type DatabaseWithoutInternals = Omit<Database, "__InternalSupabase">

type DefaultSchema = DatabaseWithoutInternals[Extract<keyof Database, "public">]

export type Tables<
  DefaultSchemaTableNameOrOptions extends
    | keyof (DefaultSchema["Tables"] & DefaultSchema["Views"])
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] &
        DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Views"])
    : never) = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] &
      DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Views"])[TableName] extends {
      Row: infer R
    }
    ? R
    : never
  : DefaultSchemaTableNameOrOptions extends keyof (DefaultSchema["Tables"] &
        DefaultSchema["Views"])
    ? (DefaultSchema["Tables"] &
        DefaultSchema["Views"])[DefaultSchemaTableNameOrOptions] extends {
        Row: infer R
      }
      ? R
      : never
    : never

export type TablesInsert<
  DefaultSchemaTableNameOrOptions extends
    | keyof DefaultSchema["Tables"]
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never) = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"][TableName] extends {
      Insert: infer I
    }
    ? I
    : never
  : DefaultSchemaTableNameOrOptions extends keyof DefaultSchema["Tables"]
    ? DefaultSchema["Tables"][DefaultSchemaTableNameOrOptions] extends {
        Insert: infer I
      }
      ? I
      : never
    : never

export type TablesUpdate<
  DefaultSchemaTableNameOrOptions extends
    | keyof DefaultSchema["Tables"]
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never) = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"][TableName] extends {
      Update: infer U
    }
    ? U
    : never
  : DefaultSchemaTableNameOrOptions extends keyof DefaultSchema["Tables"]
    ? DefaultSchema["Tables"][DefaultSchemaTableNameOrOptions] extends {
        Update: infer U
      }
      ? U
      : never
    : never

export type Enums<
  DefaultSchemaEnumNameOrOptions extends
    | keyof DefaultSchema["Enums"]
    | { schema: keyof DatabaseWithoutInternals },
  EnumName extends (DefaultSchemaEnumNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions["schema"]]["Enums"]
    : never) = never,
> = DefaultSchemaEnumNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions["schema"]]["Enums"][EnumName]
  : DefaultSchemaEnumNameOrOptions extends keyof DefaultSchema["Enums"]
    ? DefaultSchema["Enums"][DefaultSchemaEnumNameOrOptions]
    : never

export type CompositeTypes<
  PublicCompositeTypeNameOrOptions extends
    | keyof DefaultSchema["CompositeTypes"]
    | { schema: keyof DatabaseWithoutInternals },
  CompositeTypeName extends (PublicCompositeTypeNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"]
    : never) = never,
> = PublicCompositeTypeNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"][CompositeTypeName]
  : PublicCompositeTypeNameOrOptions extends keyof DefaultSchema["CompositeTypes"]
    ? DefaultSchema["CompositeTypes"][PublicCompositeTypeNameOrOptions]
    : never

export const Constants = {
  public: {
    Enums: {
      appointment_status: [
        "pending",
        "confirmed",
        "declined",
        "canceled",
        "completed",
        "no_show",
      ],
      billing_period: ["monthly", "quarterly", "semiannual", "annual"],
      campaign_channel: ["email", "wallet", "sms", "card"],
      campaign_status: [
        "draft",
        "scheduled",
        "sending",
        "sent",
        "canceled",
        "failed",
      ],
      card_status: ["active", "blocked", "archived"],
      coupon_kind: ["percent", "fixed", "free_item", "custom"],
      coupon_status: ["draft", "active", "paused", "expired", "archived"],
      integration_status: ["not_configured", "configured", "verified", "error"],
      invoice_status: ["draft", "open", "paid", "void"],
      job_status: ["pending", "running", "done", "failed"],
      ledger_kind: ["earn", "redeem", "adjust", "expire", "reverse"],
      location_campaign_status: [
        "draft",
        "scheduled",
        "active",
        "paused",
        "ended",
      ],
      member_status: ["active", "invited", "disabled"],
      merchant_status: ["active", "suspended", "closed"],
      payment_method: ["cash", "bank_transfer", "card", "cheque", "other"],
      program_status: ["draft", "active", "paused", "archived"],
      program_type: ["stamps", "points", "visits"],
      redemption_status: ["issued", "redeemed", "expired", "canceled"],
      subscription_status: [
        "trialing",
        "active",
        "past_due",
        "expired",
        "canceled",
      ],
      wallet_platform: ["apple", "google"],
    },
  },
} as const
