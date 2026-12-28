export type Json = string | number | boolean | null | { [key: string]: Json | undefined } | Json[];

export type Database = {
  // Allows to automatically instantiate createClient with right options
  // instead of createClient<Database, { PostgrestVersion: 'XX' }>(URL, KEY)
  __InternalSupabase: {
    PostgrestVersion: "14.18";
  };
  public: {
    Tables: {
      action_attempts: {
        Row: {
          action: string;
          created_at: string;
          id: string;
          user_id: string;
        };
        ComputedFields: never;
        Insert: {
          action: string;
          created_at?: string;
          id?: string;
          user_id: string;
        };
        Update: {
          action?: string;
          created_at?: string;
          id?: string;
          user_id?: string;
        };
        Relationships: [];
      };
      admin_audit_log: {
        Row: {
          action: string;
          admin_id: string;
          created_at: string;
          details: NonNullable<Json>;
          id: string;
          target_id: string | null;
          target_type: string | null;
        };
        ComputedFields: never;
        Insert: {
          action: string;
          admin_id: string;
          created_at?: string;
          details?: NonNullable<Json>;
          id?: string;
          target_id?: string | null;
          target_type?: string | null;
        };
        Update: {
          action?: string;
          admin_id?: string;
          created_at?: string;
          details?: NonNullable<Json>;
          id?: string;
          target_id?: string | null;
          target_type?: string | null;
        };
        Relationships: [];
      };
      app_settings: {
        Row: {
          announcement: string | null;
          id: number;
          live_stream_active: boolean;
          live_stream_url: string | null;
          min_deposit: number;
          min_withdraw: number;
          referral_bonus: number;
          rupees_per_coin: number;
          support_email: string | null;
          support_whatsapp: string | null;
          terms: string | null;
          updated_at: string;
          upi_id: string | null;
          upi_qr_url: string | null;
        };
        ComputedFields: never;
        Insert: {
          announcement?: string | null;
          id?: number;
          live_stream_active?: boolean;
          live_stream_url?: string | null;
          min_deposit?: number;
          min_withdraw?: number;
          referral_bonus?: number;
          rupees_per_coin?: number;
          support_email?: string | null;
          support_whatsapp?: string | null;
          terms?: string | null;
          updated_at?: string;
          upi_id?: string | null;
          upi_qr_url?: string | null;
        };
        Update: {
          announcement?: string | null;
          id?: number;
          live_stream_active?: boolean;
          live_stream_url?: string | null;
          min_deposit?: number;
          min_withdraw?: number;
          referral_bonus?: number;
          rupees_per_coin?: number;
          support_email?: string | null;
          support_whatsapp?: string | null;
          terms?: string | null;
          updated_at?: string;
          upi_id?: string | null;
          upi_qr_url?: string | null;
        };
        Relationships: [];
      };
      banners: {
        Row: {
          created_at: string;
          cta_link: string | null;
          cta_text: string | null;
          display_order: number;
          end_date: string | null;
          id: string;
          image_url: string;
          is_active: boolean;
          start_date: string | null;
          title: string;
          updated_at: string;
        };
        ComputedFields: never;
        Insert: {
          created_at?: string;
          cta_link?: string | null;
          cta_text?: string | null;
          display_order?: number;
          end_date?: string | null;
          id?: string;
          image_url: string;
          is_active?: boolean;
          start_date?: string | null;
          title: string;
          updated_at?: string;
        };
        Update: {
          created_at?: string;
          cta_link?: string | null;
          cta_text?: string | null;
          display_order?: number;
          end_date?: string | null;
          id?: string;
          image_url?: string;
          is_active?: boolean;
          start_date?: string | null;
          title?: string;
          updated_at?: string;
        };
        Relationships: [];
      };
      challenge_audit_log: {
        Row: {
          action: string;
          challenge_id: string | null;
          created_at: string;
          details: Json;
          id: string;
          user_id: string;
        };
        ComputedFields: never;
        Insert: {
          action: string;
          challenge_id?: string | null;
          created_at?: string;
          details?: Json;
          id?: string;
          user_id: string;
        };
        Update: {
          action?: string;
          challenge_id?: string | null;
          created_at?: string;
          details?: Json;
          id?: string;
          user_id?: string;
        };
        Relationships: [];
      };
      challenge_room_details: {
        Row: {
          challenge_id: string;
          room_id: string;
          room_password: string;
          updated_by: string | null;
          updated_at: string;
        };
        Insert: {
          challenge_id: string;
          room_id: string;
          room_password: string;
          updated_by?: string | null;
          updated_at?: string;
        };
        Update: {
          challenge_id?: string;
          room_id?: string;
          room_password?: string;
          updated_by?: string | null;
          updated_at?: string;
        };
        Relationships: [];
      };
      challenge_participants: {
        Row: {
          challenge_id: string;
          entry_fee_paid: number;
          id: string;
          idempotency_key: string;
          joined_at: string;
          prize_won: number;
          refunded_at: string | null;
          result_recorded: boolean;
          user_id: string;
        };
        ComputedFields: never;
        Insert: {
          challenge_id: string;
          entry_fee_paid: number;
          id?: string;
          idempotency_key: string;
          joined_at?: string;
          prize_won?: number;
          refunded_at?: string | null;
          result_recorded?: boolean;
          user_id: string;
        };
        Update: {
          challenge_id?: string;
          entry_fee_paid?: number;
          id?: string;
          idempotency_key?: string;
          joined_at?: string;
          prize_won?: number;
          refunded_at?: string | null;
          result_recorded?: boolean;
          user_id?: string;
        };
        Relationships: [];
      };
      challenges: {
        Row: {
          cancel_idempotency_key: string | null;
          cancelled_at: string | null;
          cancelled_by: string | null;
          completed_at: string | null;
          completed_by: string | null;
          created_at: string;
          creator_id: string;
          entry_fee: number;
          format: string;
          headshot_only: boolean;
          id: string;
          idempotency_key: string;
          mode: string;
          prize: number;
          result_idempotency_key: string | null;
          status: string;
          updated_at: string;
        };
        ComputedFields: never;
        Insert: {
          cancel_idempotency_key?: string | null;
          cancelled_at?: string | null;
          cancelled_by?: string | null;
          completed_at?: string | null;
          completed_by?: string | null;
          created_at?: string;
          creator_id: string;
          entry_fee: number;
          format: string;
          headshot_only: boolean;
          id?: string;
          idempotency_key?: string;
          mode: string;
          prize: number;
          result_idempotency_key?: string | null;
          status?: string;
          updated_at?: string;
        };
        Update: {
          cancel_idempotency_key?: string | null;
          cancelled_at?: string | null;
          cancelled_by?: string | null;
          completed_at?: string | null;
          completed_by?: string | null;
          created_at?: string;
          creator_id?: string;
          entry_fee?: number;
          format?: string;
          headshot_only?: boolean;
          id?: string;
          idempotency_key?: string;
          mode?: string;
          prize?: number;
          result_idempotency_key?: string | null;
          status?: string;
          updated_at?: string;
        };
        Relationships: [];
      };
      friend_messages: {
        Row: {
          body: string;
          created_at: string;
          id: string;
          read_at: string | null;
          recipient_id: string;
          sender_id: string;
        };
        Insert: {
          body: string;
          created_at?: string;
          id?: string;
          read_at?: string | null;
          recipient_id: string;
          sender_id: string;
        };
        Update: {
          body?: string;
          created_at?: string;
          id?: string;
          read_at?: string | null;
          recipient_id?: string;
          sender_id?: string;
        };
        Relationships: [];
      };
      friend_requests: {
        Row: {
          created_at: string;
          id: string;
          receiver_id: string;
          responded_at: string | null;
          sender_id: string;
          status: string;
        };
        Insert: {
          created_at?: string;
          id?: string;
          receiver_id: string;
          responded_at?: string | null;
          sender_id: string;
          status?: string;
        };
        Update: {
          created_at?: string;
          id?: string;
          receiver_id?: string;
          responded_at?: string | null;
          sender_id?: string;
          status?: string;
        };
        Relationships: [];
      };
      deposits: {
        Row: {
          amount: number;
          bonus_coins: number;
          created_at: string;
          id: string;
          method: string;
          reviewed_at: string | null;
          screenshot_path: string | null;
          spacepay_amount_paise: number | null;
          spacepay_checkout_url: string | null;
          spacepay_payment_id: string | null;
          status: string;
          topup_offer_id: string | null;
          user_id: string;
          utr: string | null;
        };
        ComputedFields: never;
        Insert: {
          amount: number;
          bonus_coins?: number;
          created_at?: string;
          id?: string;
          method?: string;
          reviewed_at?: string | null;
          screenshot_path?: string | null;
          spacepay_amount_paise?: number | null;
          spacepay_checkout_url?: string | null;
          spacepay_payment_id?: string | null;
          status?: string;
          topup_offer_id?: string | null;
          user_id: string;
          utr?: string | null;
        };
        Update: {
          amount?: number;
          bonus_coins?: number;
          created_at?: string;
          id?: string;
          method?: string;
          reviewed_at?: string | null;
          screenshot_path?: string | null;
          spacepay_amount_paise?: number | null;
          spacepay_checkout_url?: string | null;
          spacepay_payment_id?: string | null;
          status?: string;
          topup_offer_id?: string | null;
          user_id?: string;
          utr?: string | null;
        };
        Relationships: [];
      };
      leaderboard_rewards: {
        Row: {
          board: string;
          id: string;
          rank: number;
          reward_coins: number;
        };
        ComputedFields: never;
        Insert: {
          board: string;
          id?: string;
          rank: number;
          reward_coins?: number;
        };
        Update: {
          board?: string;
          id?: string;
          rank?: number;
          reward_coins?: number;
        };
        Relationships: [];
      };
      league_tournaments: {
        Row: {
          created_at: string;
          league_id: string;
          position: number;
          tournament_id: string;
        };
        ComputedFields: never;
        Insert: {
          created_at?: string;
          league_id: string;
          position: number;
          tournament_id: string;
        };
        Update: {
          created_at?: string;
          league_id?: string;
          position?: number;
          tournament_id?: string;
        };
        Relationships: [];
      };
      leagues: {
        Row: {
          banner_image_url: string | null;
          created_at: string;
          description: string | null;
          end_date: string;
          entry_rule: string;
          id: string;
          name: string;
          prize_pool: number;
          season: string;
          start_date: string;
          updated_at: string;
        };
        ComputedFields: never;
        Insert: {
          banner_image_url?: string | null;
          created_at?: string;
          description?: string | null;
          end_date: string;
          entry_rule: string;
          id?: string;
          name: string;
          prize_pool?: number;
          season: string;
          start_date: string;
          updated_at?: string;
        };
        Update: {
          banner_image_url?: string | null;
          created_at?: string;
          description?: string | null;
          end_date?: string;
          entry_rule?: string;
          id?: string;
          name?: string;
          prize_pool?: number;
          season?: string;
          start_date?: string;
          updated_at?: string;
        };
        Relationships: [];
      };
      lucky_draw_entries: {
        Row: {
          draw_id: string;
          entry_fee: number;
          id: string;
          joined_at: string;
          user_id: string;
        };
        ComputedFields: never;
        Insert: {
          draw_id: string;
          entry_fee: number;
          id?: string;
          joined_at?: string;
          user_id: string;
        };
        Update: {
          draw_id?: string;
          entry_fee?: number;
          id?: string;
          joined_at?: string;
          user_id?: string;
        };
        Relationships: [];
      };
      lucky_draw_prizes: {
        Row: {
          created_at: string;
          description: string;
          draw_id: string;
          id: string;
          name: string;
          position: number;
          quantity: number;
        };
        ComputedFields: never;
        Insert: {
          created_at?: string;
          description?: string;
          draw_id: string;
          id?: string;
          name: string;
          position?: number;
          quantity?: number;
        };
        Update: {
          created_at?: string;
          description?: string;
          draw_id?: string;
          id?: string;
          name?: string;
          position?: number;
          quantity?: number;
        };
        Relationships: [];
      };
      lucky_draw_winners: {
        Row: {
          created_at: string;
          draw_id: string;
          entry_id: string;
          id: string;
          prize_id: string | null;
          prize_name: string;
          rank: number;
          user_id: string;
        };
        ComputedFields: never;
        Insert: {
          created_at?: string;
          draw_id: string;
          entry_id: string;
          id?: string;
          prize_id?: string | null;
          prize_name: string;
          rank: number;
          user_id: string;
        };
        Update: {
          created_at?: string;
          draw_id?: string;
          entry_id?: string;
          id?: string;
          prize_id?: string | null;
          prize_name?: string;
          rank?: number;
          user_id?: string;
        };
        Relationships: [];
      };
      lucky_draws: {
        Row: {
          created_at: string;
          created_by: string | null;
          description: string;
          entry_fee: number;
          id: string;
          result_video_url: string | null;
          results_published_at: string | null;
          status: string;
          title: string;
          total_slots: number;
          updated_at: string;
        };
        ComputedFields: never;
        Insert: {
          created_at?: string;
          created_by?: string | null;
          description?: string;
          entry_fee?: number;
          id?: string;
          result_video_url?: string | null;
          results_published_at?: string | null;
          status?: string;
          title: string;
          total_slots: number;
          updated_at?: string;
        };
        Update: {
          created_at?: string;
          created_by?: string | null;
          description?: string;
          entry_fee?: number;
          id?: string;
          result_video_url?: string | null;
          results_published_at?: string | null;
          status?: string;
          title?: string;
          total_slots?: number;
          updated_at?: string;
        };
        Relationships: [];
      };
      notifications: {
        Row: {
          body: string | null;
          created_at: string;
          dedupe_key: string | null;
          id: string;
          read_at: string | null;
          title: string;
          type: string;
          user_id: string;
        };
        ComputedFields: never;
        Insert: {
          body?: string | null;
          created_at?: string;
          dedupe_key?: string | null;
          id?: string;
          read_at?: string | null;
          title: string;
          type?: string;
          user_id: string;
        };
        Update: {
          body?: string | null;
          created_at?: string;
          dedupe_key?: string | null;
          id?: string;
          read_at?: string | null;
          title?: string;
          type?: string;
          user_id?: string;
        };
        Relationships: [];
      };
      phone_otps: {
        Row: {
          attempts: number;
          code: string;
          consumed: boolean;
          created_at: string;
          id: string;
          phone: string;
          sent_at: string;
          user_id: string;
        };
        ComputedFields: never;
        Insert: {
          attempts?: number;
          code: string;
          consumed?: boolean;
          created_at?: string;
          id?: string;
          phone: string;
          sent_at?: string;
          user_id: string;
        };
        Update: {
          attempts?: number;
          code?: string;
          consumed?: boolean;
          created_at?: string;
          id?: string;
          phone?: string;
          sent_at?: string;
          user_id?: string;
        };
        Relationships: [];
      };
      player_stats: {
        Row: {
          total_booyahs: number;
          total_kills: number;
          total_points: number;
          total_wins: number;
          updated_at: string;
          user_id: string;
        };
        ComputedFields: never;
        Insert: {
          total_booyahs?: number;
          total_kills?: number;
          total_points?: number;
          total_wins?: number;
          updated_at?: string;
          user_id: string;
        };
        Update: {
          total_booyahs?: number;
          total_kills?: number;
          total_points?: number;
          total_wins?: number;
          updated_at?: string;
          user_id?: string;
        };
        Relationships: [];
      };
      profiles: {
        Row: {
          avatar_url: string | null;
          ban_reason: string | null;
          banned: boolean;
          coins: number;
          created_at: string;
          email: string | null;
          game_name: string | null;
          game_uid: string | null;
          gender: string | null;
          has_deposited: boolean;
          id: string;
          last_login_at: string | null;
          level_confirmed: boolean;
          phone: string | null;
          phone_verified: boolean;
          phone_verified_at: string | null;
          profile_ring_color: string;
          referral_code: string;
          referred_by: string | null;
          username: string;
        };
        ComputedFields: never;
        Insert: {
          avatar_url?: string | null;
          ban_reason?: string | null;
          banned?: boolean;
          coins?: number;
          created_at?: string;
          email?: string | null;
          game_name?: string | null;
          game_uid?: string | null;
          gender?: string | null;
          has_deposited?: boolean;
          id: string;
          last_login_at?: string | null;
          level_confirmed?: boolean;
          phone?: string | null;
          phone_verified?: boolean;
          phone_verified_at?: string | null;
          profile_ring_color?: string;
          referral_code: string;
          referred_by?: string | null;
          username: string;
        };
        Update: {
          avatar_url?: string | null;
          ban_reason?: string | null;
          banned?: boolean;
          coins?: number;
          created_at?: string;
          email?: string | null;
          game_name?: string | null;
          game_uid?: string | null;
          gender?: string | null;
          has_deposited?: boolean;
          id?: string;
          last_login_at?: string | null;
          level_confirmed?: boolean;
          phone?: string | null;
          phone_verified?: boolean;
          phone_verified_at?: string | null;
          profile_ring_color?: string;
          referral_code?: string;
          referred_by?: string | null;
          username?: string;
        };
        Relationships: [
          {
            foreignKeyName: "profiles_referred_by_fkey";
            columns: ["referred_by"];
            isOneToOne: false;
            referencedRelation: "profiles";
            referencedColumns: ["id"];
          },
        ];
      };
      redeem_claims: {
        Row: {
          amount: number;
          code_id: string;
          created_at: string;
          id: string;
          user_id: string;
        };
        ComputedFields: never;
        Insert: {
          amount?: number;
          code_id: string;
          created_at?: string;
          id?: string;
          user_id: string;
        };
        Update: {
          amount?: number;
          code_id?: string;
          created_at?: string;
          id?: string;
          user_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: "redeem_claims_code_id_fkey";
            columns: ["code_id"];
            isOneToOne: false;
            referencedRelation: "redeem_codes";
            referencedColumns: ["id"];
          },
        ];
      };
      redeem_codes: {
        Row: {
          active: boolean;
          amount: number;
          code: string;
          created_at: string;
          id: string;
          max_claims: number;
          min_deposit: number;
          updated_at: string;
        };
        ComputedFields: never;
        Insert: {
          active?: boolean;
          amount?: number;
          code: string;
          created_at?: string;
          id?: string;
          max_claims?: number;
          min_deposit?: number;
          updated_at?: string;
        };
        Update: {
          active?: boolean;
          amount?: number;
          code?: string;
          created_at?: string;
          id?: string;
          max_claims?: number;
          min_deposit?: number;
          updated_at?: string;
        };
        Relationships: [];
      };
      referrals: {
        Row: {
          created_at: string;
          flag_reason: string | null;
          id: string;
          referred_id: string;
          referrer_id: string;
          rewarded_at: string | null;
          status: string;
        };
        ComputedFields: never;
        Insert: {
          created_at?: string;
          flag_reason?: string | null;
          id?: string;
          referred_id: string;
          referrer_id: string;
          rewarded_at?: string | null;
          status?: string;
        };
        Update: {
          created_at?: string;
          flag_reason?: string | null;
          id?: string;
          referred_id?: string;
          referrer_id?: string;
          rewarded_at?: string | null;
          status?: string;
        };
        Relationships: [
          {
            foreignKeyName: "referrals_referred_id_fkey";
            columns: ["referred_id"];
            isOneToOne: true;
            referencedRelation: "profiles";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "referrals_referrer_id_fkey";
            columns: ["referrer_id"];
            isOneToOne: false;
            referencedRelation: "profiles";
            referencedColumns: ["id"];
          },
        ];
      };
      social_links: {
        Row: {
          created_at: string;
          display_order: number;
          id: string;
          is_active: boolean;
          label: string;
          platform: string;
          subtitle: string | null;
          updated_at: string;
          url: string;
        };
        ComputedFields: never;
        Insert: {
          created_at?: string;
          display_order?: number;
          id?: string;
          is_active?: boolean;
          label: string;
          platform?: string;
          subtitle?: string | null;
          updated_at?: string;
          url: string;
        };
        Update: {
          created_at?: string;
          display_order?: number;
          id?: string;
          is_active?: boolean;
          label?: string;
          platform?: string;
          subtitle?: string | null;
          updated_at?: string;
          url?: string;
        };
        Relationships: [];
      };
      result_submissions: {
        Row: {
          created_at: string;
          id: string;
          image_path: string;
          note: string | null;
          status: string;
          tournament_id: string;
          user_id: string;
        };
        ComputedFields: never;
        Insert: {
          created_at?: string;
          id?: string;
          image_path: string;
          note?: string | null;
          status?: string;
          tournament_id: string;
          user_id: string;
        };
        Update: {
          created_at?: string;
          id?: string;
          image_path?: string;
          note?: string | null;
          status?: string;
          tournament_id?: string;
          user_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: "result_submissions_tournament_id_fkey";
            columns: ["tournament_id"];
            isOneToOne: false;
            referencedRelation: "tournaments";
            referencedColumns: ["id"];
          },
        ];
      };
      room_details: {
        Row: {
          release_at: string | null;
          room_id: string | null;
          room_password: string | null;
          tournament_id: string;
          updated_at: string;
        };
        ComputedFields: never;
        Insert: {
          release_at?: string | null;
          room_id?: string | null;
          room_password?: string | null;
          tournament_id: string;
          updated_at?: string;
        };
        Update: {
          release_at?: string | null;
          room_id?: string | null;
          room_password?: string | null;
          tournament_id?: string;
          updated_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: "room_details_tournament_id_fkey";
            columns: ["tournament_id"];
            isOneToOne: true;
            referencedRelation: "tournaments";
            referencedColumns: ["id"];
          },
        ];
      };
      task_submissions: {
        Row: {
          created_at: string;
          id: string;
          proof: string | null;
          proof_image_path: string | null;
          reviewed_at: string | null;
          status: string;
          task_id: string;
          user_id: string;
        };
        ComputedFields: never;
        Insert: {
          created_at?: string;
          id?: string;
          proof?: string | null;
          proof_image_path?: string | null;
          reviewed_at?: string | null;
          status?: string;
          task_id: string;
          user_id: string;
        };
        Update: {
          created_at?: string;
          id?: string;
          proof?: string | null;
          proof_image_path?: string | null;
          reviewed_at?: string | null;
          status?: string;
          task_id?: string;
          user_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: "task_submissions_task_id_fkey";
            columns: ["task_id"];
            isOneToOne: false;
            referencedRelation: "tasks";
            referencedColumns: ["id"];
          },
        ];
      };
      tasks: {
        Row: {
          active: boolean;
          created_at: string;
          description: string | null;
          example_image_path: string | null;
          id: string;
          link: string | null;
          reward_coins: number;
          steps: string | null;
          title: string;
        };
        ComputedFields: never;
        Insert: {
          active?: boolean;
          created_at?: string;
          description?: string | null;
          example_image_path?: string | null;
          id?: string;
          link?: string | null;
          reward_coins?: number;
          steps?: string | null;
          title: string;
        };
        Update: {
          active?: boolean;
          created_at?: string;
          description?: string | null;
          example_image_path?: string | null;
          id?: string;
          link?: string | null;
          reward_coins?: number;
          steps?: string | null;
          title?: string;
        };
        Relationships: [];
      };
      topup_offers: {
        Row: {
          active: boolean;
          bonus_coins: number;
          created_at: string;
          id: string;
          topup_amount: number;
        };
        ComputedFields: never;
        Insert: {
          active?: boolean;
          bonus_coins: number;
          created_at?: string;
          id?: string;
          topup_amount: number;
        };
        Update: {
          active?: boolean;
          bonus_coins?: number;
          created_at?: string;
          id?: string;
          topup_amount?: number;
        };
        Relationships: [];
      };
      tournament_entries: {
        Row: {
          booyah: boolean;
          coins_won: number;
          game_uid: string | null;
          id: string;
          ingame_name: string;
          joined_at: string;
          kills: number;
          placement: number | null;
          points: number;
          prize_paid_at: string | null;
          result_recorded: boolean;
          result_saved_at: string | null;
          result_saved_by: string | null;
          result_version: number;
          tournament_id: string;
          user_id: string;
        };
        ComputedFields: never;
        Insert: {
          booyah?: boolean;
          coins_won?: number;
          game_uid?: string | null;
          id?: string;
          ingame_name: string;
          joined_at?: string;
          kills?: number;
          placement?: number | null;
          points?: number;
          prize_paid_at?: string | null;
          result_recorded?: boolean;
          result_saved_at?: string | null;
          result_saved_by?: string | null;
          result_version?: number;
          tournament_id: string;
          user_id: string;
        };
        Update: {
          booyah?: boolean;
          coins_won?: number;
          game_uid?: string | null;
          id?: string;
          ingame_name?: string;
          joined_at?: string;
          kills?: number;
          placement?: number | null;
          points?: number;
          prize_paid_at?: string | null;
          result_recorded?: boolean;
          result_saved_at?: string | null;
          result_saved_by?: string | null;
          result_version?: number;
          tournament_id?: string;
          user_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: "tournament_entries_tournament_id_fkey";
            columns: ["tournament_id"];
            isOneToOne: false;
            referencedRelation: "tournaments";
            referencedColumns: ["id"];
          },
        ];
      };
      tournament_prize_payouts: {
        Row: {
          admin_id: string;
          amount: number;
          entry_id: string;
          paid_at: string;
          tournament_id: string;
          user_id: string;
        };
        ComputedFields: never;
        Insert: {
          admin_id: string;
          amount: number;
          entry_id: string;
          paid_at?: string;
          tournament_id: string;
          user_id: string;
        };
        Update: {
          admin_id?: string;
          amount?: number;
          entry_id?: string;
          paid_at?: string;
          tournament_id?: string;
          user_id?: string;
        };
        Relationships: [];
      };
      tournament_result_saves: {
        Row: {
          action: string;
          admin_id: string;
          created_at: string;
          id: string;
          idempotency_key: string;
          response: Json;
          tournament_id: string;
        };
        ComputedFields: never;
        Insert: {
          action: string;
          admin_id: string;
          created_at?: string;
          id?: string;
          idempotency_key: string;
          response?: Json;
          tournament_id: string;
        };
        Update: {
          action?: string;
          admin_id?: string;
          created_at?: string;
          id?: string;
          idempotency_key?: string;
          response?: Json;
          tournament_id?: string;
        };
        Relationships: [];
      };
      tournaments: {
        Row: {
          banner_url: string | null;
          created_at: string;
          entry_fee: number;
          game: string;
          id: string;
          custom_description: string | null;
          map: string | null;
          match_type: string;
          mode: string | null;
          survival_payouts: Json;
          team_mode: string;
          per_kill: number;
          prize_pool: number;
          prizes_paid_at: string | null;
          registration_closes_at: string | null;
          room_id: string | null;
          room_password: string | null;
          rules: string | null;
          start_time: string;
          status: string;
          title: string;
          total_slots: number;
        };
        ComputedFields: never;
        Insert: {
          banner_url?: string | null;
          created_at?: string;
          entry_fee?: number;
          game: string;
          id?: string;
          custom_description?: string | null;
          map?: string | null;
          match_type?: string;
          mode?: string | null;
          survival_payouts?: Json;
          team_mode?: string;
          per_kill?: number;
          prize_pool?: number;
          prizes_paid_at?: string | null;
          registration_closes_at?: string | null;
          room_id?: string | null;
          room_password?: string | null;
          rules?: string | null;
          start_time: string;
          status?: string;
          title: string;
          total_slots?: number;
        };
        Update: {
          banner_url?: string | null;
          created_at?: string;
          entry_fee?: number;
          game?: string;
          id?: string;
          custom_description?: string | null;
          map?: string | null;
          match_type?: string;
          mode?: string | null;
          survival_payouts?: Json;
          team_mode?: string;
          per_kill?: number;
          prize_pool?: number;
          prizes_paid_at?: string | null;
          registration_closes_at?: string | null;
          room_id?: string | null;
          room_password?: string | null;
          rules?: string | null;
          start_time?: string;
          status?: string;
          title?: string;
          total_slots?: number;
        };
        Relationships: [];
      };
      user_roles: {
        Row: {
          id: string;
          role: Database["public"]["Enums"]["app_role"];
          user_id: string;
        };
        ComputedFields: never;
        Insert: {
          id?: string;
          role: Database["public"]["Enums"]["app_role"];
          user_id: string;
        };
        Update: {
          id?: string;
          role?: Database["public"]["Enums"]["app_role"];
          user_id?: string;
        };
        Relationships: [];
      };
      wallet_transactions: {
        Row: {
          amount: number;
          created_at: string;
          description: string | null;
          id: string;
          type: string;
          user_id: string;
        };
        ComputedFields: never;
        Insert: {
          amount: number;
          created_at?: string;
          description?: string | null;
          id?: string;
          type: string;
          user_id: string;
        };
        Update: {
          amount?: number;
          created_at?: string;
          description?: string | null;
          id?: string;
          type?: string;
          user_id?: string;
        };
        Relationships: [];
      };
      withdrawals: {
        Row: {
          amount: number;
          created_at: string;
          id: string;
          reviewed_at: string | null;
          status: string;
          upi_id: string;
          user_id: string;
        };
        ComputedFields: never;
        Insert: {
          amount: number;
          created_at?: string;
          id?: string;
          reviewed_at?: string | null;
          status?: string;
          upi_id: string;
          user_id: string;
        };
        Update: {
          amount?: number;
          created_at?: string;
          id?: string;
          reviewed_at?: string | null;
          status?: string;
          upi_id?: string;
          user_id?: string;
        };
        Relationships: [];
      };
    };
    Views: {
      [_ in never]: never;
    };
    Functions: {
      add_coins: {
        Args: {
          _amount: number;
          _description: string;
          _type: string;
          _user_id: string;
        };
        Returns: number;
      };
      my_winnings_balance: {
        Args: Record<PropertyKey, never>;
        Returns: number;
      };
      create_challenge_atomic: {
        Args: {
          _entry_fee: number;
          _format: string;
          _headshot_only: boolean;
          _idempotency_key: string;
          _mode: string;
          _user_id: string;
        };
        Returns: Json;
      };
      join_challenge_atomic: {
        Args: {
          _challenge_id: string;
          _idempotency_key: string;
          _user_id: string;
        };
        Returns: Json;
      };
      delete_league_admin: {
        Args: { _admin_id: string; _league_id: string };
        Returns: Json;
      };
      save_league_admin: {
        Args: {
          _admin_id: string;
          _banner_image_url: string | null;
          _description: string | null;
          _end_date: string;
          _entry_rule: string;
          _league_id: string | null;
          _name: string;
          _prize_pool: number;
          _season: string;
          _start_date: string;
          _tournament_ids: string[];
        };
        Returns: Json;
      };
      set_league_tournaments_admin: {
        Args: { _admin_id: string; _league_id: string; _tournament_ids: string[] };
        Returns: Json;
      };
      save_social_link_admin: {
        Args: {
          _admin_id: string;
          _display_order: number;
          _is_active: boolean;
          _label: string;
          _link_id: string | null;
          _platform: string;
          _subtitle: string | null;
          _url: string;
        };
        Returns: Json;
      };
      delete_social_link_admin: {
        Args: { _admin_id: string; _link_id: string };
        Returns: Json;
      };
      set_social_link_order_admin: {
        Args: { _admin_id: string; _link_ids: string[] };
        Returns: Json;
      };
      save_challenge_room: {
        Args: {
          _admin_id: string;
          _challenge_id: string;
          _room_id: string;
          _room_password: string;
        };
        Returns: Json;
      };
      complete_challenge_atomic: {
        Args: {
          _admin_id: string;
          _challenge_id: string;
          _idempotency_key: string;
          _winner_ids: string[];
        };
        Returns: Json;
      };
      cancel_challenge_atomic: {
        Args: {
          _actor_id: string;
          _challenge_id: string;
          _idempotency_key: string;
          _reason: string | null;
        };
        Returns: Json;
      };
      finish_registration: {
        Args: {
          _email: string;
          _phone: string;
          _referral_code: string;
          _referrer_id?: string;
          _user_id: string;
          _username: string;
        };
        Returns: undefined;
      };
      get_my_profile: {
        Args: Record<PropertyKey, never>;
        Returns: {
          avatar_url: string | null;
          ban_reason: string | null;
          banned: boolean;
          coins: number;
          created_at: string;
          email: string | null;
          game_name: string | null;
          game_uid: string | null;
          gender: string | null;
          has_deposited: boolean;
          id: string;
          last_login_at: string | null;
          level_confirmed: boolean;
          phone: string | null;
          phone_verified: boolean;
          phone_verified_at: string | null;
          profile_ring_color: string;
          referral_code: string;
          referred_by: string | null;
          username: string;
        }[];
        SetofOptions: {
          from: "*";
          to: "profiles";
          isOneToOne: false;
          isSetofReturn: true;
        };
      };
      get_my_profile_stats: {
        Args: Record<PropertyKey, never>;
        Returns: Json;
      };
      has_role: {
        Args: {
          _role: Database["public"]["Enums"]["app_role"];
          _user_id: string;
        };
        Returns: boolean;
      };
      hit_rate_limit: {
        Args: {
          _action: string;
          _max: number;
          _user_id: string;
          _window_minutes: number;
        };
        Returns: boolean;
      };
      delete_lucky_draw_atomic: {
        Args: { _admin_id: string; _draw_id: string };
        Returns: Json;
      };
      join_lucky_draw_atomic: {
        Args: { _draw_id: string; _user_id: string };
        Returns: Json;
      };
      join_tournament_atomic: {
        Args: { _tournament_id: string; _user_id: string };
        Returns: Json;
      };
      publish_lucky_draw_results_atomic: {
        Args: { _admin_id: string; _draw_id: string; _video_url: string; _winners: Json };
        Returns: Json;
      };
      save_lucky_draw_atomic: {
        Args: {
          _admin_id: string;
          _description: string;
          _draw_id: string | null;
          _entry_fee: number;
          _prizes: Json;
          _title: string;
          _total_slots: number;
        };
        Returns: Json;
      };
      set_lucky_draw_status_atomic: {
        Args: { _admin_id: string; _draw_id: string; _status: string };
        Returns: Json;
      };
      notify: {
        Args: {
          _body: string;
          _key?: string;
          _title: string;
          _type: string;
          _user_id: string;
        };
        Returns: undefined;
      };
      pay_referral: { Args: { _referral_id: string }; Returns: Json };
      pay_tournament_prizes: {
        Args: { _admin_id: string; _tournament_id: string };
        Returns: Json;
      };
      publish_tournament_prizes_atomic: {
        Args: { _admin_id: string; _idempotency_key: string; _tournament_id: string };
        Returns: Json;
      };
      recompute_player_stats: {
        Args: { _user_id: string };
        Returns: undefined;
      };
      confirm_spacepay_deposit: {
        Args: { _deposit_id: string; _paid_paise?: number | null; _payment_id: string };
        Returns: Json;
      };
      fail_spacepay_deposit: {
        Args: { _deposit_id: string; _payment_id: string; _status?: string };
        Returns: Json;
      };
      review_deposit_atomic: {
        Args: { _admin_id: string; _approve: boolean; _deposit_id: string };
        Returns: Json;
      };
      review_task_submission_atomic: {
        Args: { _admin_id: string; _approve: boolean; _submission_id: string };
        Returns: Json;
      };
      review_withdrawal_atomic: {
        Args: { _admin_id: string; _approve: boolean; _withdrawal_id: string };
        Returns: Json;
      };
      save_tournament_results_atomic: {
        Args: {
          _admin_id: string;
          _idempotency_key: string;
          _results: Json;
          _tournament_id: string;
        };
        Returns: Json;
      };
      process_referral_on_deposit: {
        Args: { _amount: number; _user_id: string };
        Returns: string;
      };
      redeem_code_atomic: {
        Args: { _code: string; _user_id: string };
        Returns: Json;
      };
      request_withdrawal_atomic: {
        Args: { _amount: number; _upi: string; _user_id: string };
        Returns: Json;
      };
      save_tournament_with_room: {
        Args: { _admin_id: string; _id: string; _room: Json; _tournament: Json };
        Returns: string;
      };
      send_friend_request: {
        Args: { _target_id: string; _user_id: string };
        Returns: Json;
      };
      send_friend_message: {
        Args: { _body: string; _recipient_id: string; _user_id: string };
        Returns: Json;
      };
      respond_friend_request: {
        Args: { _accept: boolean; _request_id: string; _user_id: string };
        Returns: Json;
      };
      remove_friend: {
        Args: { _other_id: string; _user_id: string };
        Returns: Json;
      };
      mark_friend_messages_read: {
        Args: { _friend_id: string; _user_id: string };
        Returns: Json;
      };
    };
    Enums: {
      app_role: "admin" | "user";
    };
    CompositeTypes: {
      [_ in never]: never;
    };
  };
};

type DatabaseWithoutInternals = Omit<Database, "__InternalSupabase">;

type DefaultSchema = DatabaseWithoutInternals[Extract<keyof Database, "public">];

export type Tables<
  DefaultSchemaTableNameOrOptions extends
    | keyof (DefaultSchema["Tables"] & DefaultSchema["Views"])
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals;
  }
    ? keyof (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] &
        DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Views"])
    : never = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals;
}
  ? (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] &
      DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Views"])[TableName] extends {
      Row: infer R;
    }
    ? R
    : never
  : DefaultSchemaTableNameOrOptions extends keyof (DefaultSchema["Tables"] & DefaultSchema["Views"])
    ? (DefaultSchema["Tables"] & DefaultSchema["Views"])[DefaultSchemaTableNameOrOptions] extends {
        Row: infer R;
      }
      ? R
      : never
    : never;

export type TablesInsert<
  DefaultSchemaTableNameOrOptions extends
    | keyof DefaultSchema["Tables"]
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals;
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals;
}
  ? DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"][TableName] extends {
      Insert: infer I;
    }
    ? I
    : never
  : DefaultSchemaTableNameOrOptions extends keyof DefaultSchema["Tables"]
    ? DefaultSchema["Tables"][DefaultSchemaTableNameOrOptions] extends {
        Insert: infer I;
      }
      ? I
      : never
    : never;

export type TablesUpdate<
  DefaultSchemaTableNameOrOptions extends
    | keyof DefaultSchema["Tables"]
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals;
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals;
}
  ? DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"][TableName] extends {
      Update: infer U;
    }
    ? U
    : never
  : DefaultSchemaTableNameOrOptions extends keyof DefaultSchema["Tables"]
    ? DefaultSchema["Tables"][DefaultSchemaTableNameOrOptions] extends {
        Update: infer U;
      }
      ? U
      : never
    : never;

export type Enums<
  DefaultSchemaEnumNameOrOptions extends
    | keyof DefaultSchema["Enums"]
    | { schema: keyof DatabaseWithoutInternals },
  EnumName extends DefaultSchemaEnumNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals;
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions["schema"]]["Enums"]
    : never = never,
> = DefaultSchemaEnumNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals;
}
  ? DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions["schema"]]["Enums"][EnumName]
  : DefaultSchemaEnumNameOrOptions extends keyof DefaultSchema["Enums"]
    ? DefaultSchema["Enums"][DefaultSchemaEnumNameOrOptions]
    : never;

export type CompositeTypes<
  PublicCompositeTypeNameOrOptions extends
    | keyof DefaultSchema["CompositeTypes"]
    | { schema: keyof DatabaseWithoutInternals },
  CompositeTypeName extends PublicCompositeTypeNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals;
  }
    ? keyof DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"]
    : never = never,
> = PublicCompositeTypeNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals;
}
  ? DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"][CompositeTypeName]
  : PublicCompositeTypeNameOrOptions extends keyof DefaultSchema["CompositeTypes"]
    ? DefaultSchema["CompositeTypes"][PublicCompositeTypeNameOrOptions]
    : never;

export const Constants = {
  public: {
    Enums: {
      app_role: ["admin", "user"],
    },
  },
} as const;
