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
      admins: {
        Row: {
          user_id: string
        }
        ComputedFields: never
        Insert: {
          user_id: string
        }
        Update: {
          user_id?: string
        }
        Relationships: []
      }
      ai_checkins: {
        Row: {
          applied_at: string | null
          created_at: string
          facts: NonNullable<Json>
          id: string
          kcal_delta: number
          model: string
          result: NonNullable<Json>
          user_id: string
          week_start: string
        }
        ComputedFields: never
        Insert: {
          applied_at?: string | null
          created_at?: string
          facts: NonNullable<Json>
          id?: string
          kcal_delta?: number
          model: string
          result: NonNullable<Json>
          user_id?: string
          week_start: string
        }
        Update: {
          applied_at?: string | null
          created_at?: string
          facts?: NonNullable<Json>
          id?: string
          kcal_delta?: number
          model?: string
          result?: NonNullable<Json>
          user_id?: string
          week_start?: string
        }
        Relationships: []
      }
      ai_memories: {
        Row: {
          category: string
          content: string
          created_at: string
          id: string
          source: string
          updated_at: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          category: string
          content: string
          created_at?: string
          id?: string
          source?: string
          updated_at?: string
          user_id?: string
        }
        Update: {
          category?: string
          content?: string
          created_at?: string
          id?: string
          source?: string
          updated_at?: string
          user_id?: string
        }
        Relationships: []
      }
      ai_messages: {
        Row: {
          content: string
          created_at: string
          id: string
          role: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          content: string
          created_at?: string
          id?: string
          role: string
          user_id?: string
        }
        Update: {
          content?: string
          created_at?: string
          id?: string
          role?: string
          user_id?: string
        }
        Relationships: []
      }
      ai_peak_plans: {
        Row: {
          contest_id: string
          created_at: string
          facts: NonNullable<Json>
          id: string
          model: string
          on_date: string
          result: NonNullable<Json>
          user_id: string
        }
        ComputedFields: never
        Insert: {
          contest_id: string
          created_at?: string
          facts: NonNullable<Json>
          id?: string
          model: string
          on_date: string
          result: NonNullable<Json>
          user_id?: string
        }
        Update: {
          contest_id?: string
          created_at?: string
          facts?: NonNullable<Json>
          id?: string
          model?: string
          on_date?: string
          result?: NonNullable<Json>
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "ai_peak_plans_contest_id_fkey"
            columns: ["contest_id"]
            isOneToOne: false
            referencedRelation: "contests"
            referencedColumns: ["id"]
          },
        ]
      }
      ai_reports: {
        Row: {
          applied_at: string | null
          created_at: string
          facts: NonNullable<Json>
          id: string
          is_partial: boolean
          kcal_delta: number
          kind: string
          model: string
          period_end: string
          period_start: string
          result: NonNullable<Json>
          user_id: string
        }
        ComputedFields: never
        Insert: {
          applied_at?: string | null
          created_at?: string
          facts: NonNullable<Json>
          id?: string
          is_partial?: boolean
          kcal_delta?: number
          kind: string
          model: string
          period_end: string
          period_start: string
          result: NonNullable<Json>
          user_id?: string
        }
        Update: {
          applied_at?: string | null
          created_at?: string
          facts?: NonNullable<Json>
          id?: string
          is_partial?: boolean
          kcal_delta?: number
          kind?: string
          model?: string
          period_end?: string
          period_start?: string
          result?: NonNullable<Json>
          user_id?: string
        }
        Relationships: []
      }
      ai_usage: {
        Row: {
          cost_usd: number
          created_at: string
          feature: string
          id: string
          input_tokens: number
          model: string
          output_tokens: number
          user_id: string
        }
        ComputedFields: never
        Insert: {
          cost_usd: number
          created_at?: string
          feature: string
          id?: string
          input_tokens: number
          model: string
          output_tokens: number
          user_id?: string
        }
        Update: {
          cost_usd?: number
          created_at?: string
          feature?: string
          id?: string
          input_tokens?: number
          model?: string
          output_tokens?: number
          user_id?: string
        }
        Relationships: []
      }
      contest_checks: {
        Row: {
          contest_id: string
          created_at: string
          on_date: string
          task_key: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          contest_id: string
          created_at?: string
          on_date: string
          task_key: string
          user_id?: string
        }
        Update: {
          contest_id?: string
          created_at?: string
          on_date?: string
          task_key?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "contest_checks_contest_id_user_id_fkey"
            columns: ["contest_id", "user_id"]
            isOneToOne: false
            referencedRelation: "contests"
            referencedColumns: ["id", "user_id"]
          },
        ]
      }
      contest_routines: {
        Row: {
          created_at: string
          daily: boolean
          days_before: number
          id: string
          title: string
          updated_at: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          daily?: boolean
          days_before: number
          id?: string
          title: string
          updated_at?: string
          user_id?: string
        }
        Update: {
          created_at?: string
          daily?: boolean
          days_before?: number
          id?: string
          title?: string
          updated_at?: string
          user_id?: string
        }
        Relationships: []
      }
      contests: {
        Row: {
          category: string | null
          created_at: string
          date: string
          goal: string | null
          id: string
          location: string | null
          name: string
          note: string | null
          reflection: string | null
          result: string | null
          stage_weight_kg: number | null
          target_weight_kg: number | null
          updated_at: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          category?: string | null
          created_at?: string
          date: string
          goal?: string | null
          id?: string
          location?: string | null
          name: string
          note?: string | null
          reflection?: string | null
          result?: string | null
          stage_weight_kg?: number | null
          target_weight_kg?: number | null
          updated_at?: string
          user_id?: string
        }
        Update: {
          category?: string | null
          created_at?: string
          date?: string
          goal?: string | null
          id?: string
          location?: string | null
          name?: string
          note?: string | null
          reflection?: string | null
          result?: string | null
          stage_weight_kg?: number | null
          target_weight_kg?: number | null
          updated_at?: string
          user_id?: string
        }
        Relationships: []
      }
      daily_checkins: {
        Row: {
          bowel: string | null
          created_at: string
          date: string
          energy: number | null
          hunger: number | null
          id: string
          libido: number | null
          mood: number | null
          note: string | null
          pain_areas: string[]
          rhr: number | null
          salt_level: string | null
          sleep: number | null
          temp_c: number | null
          updated_at: string
          user_id: string
          weighed_at: string | null
          weight_kg: number | null
        }
        ComputedFields: never
        Insert: {
          bowel?: string | null
          created_at?: string
          date: string
          energy?: number | null
          hunger?: number | null
          id?: string
          libido?: number | null
          mood?: number | null
          note?: string | null
          pain_areas?: string[]
          rhr?: number | null
          salt_level?: string | null
          sleep?: number | null
          temp_c?: number | null
          updated_at?: string
          user_id?: string
          weighed_at?: string | null
          weight_kg?: number | null
        }
        Update: {
          bowel?: string | null
          created_at?: string
          date?: string
          energy?: number | null
          hunger?: number | null
          id?: string
          libido?: number | null
          mood?: number | null
          note?: string | null
          pain_areas?: string[]
          rhr?: number | null
          salt_level?: string | null
          sleep?: number | null
          temp_c?: number | null
          updated_at?: string
          user_id?: string
          weighed_at?: string | null
          weight_kg?: number | null
        }
        Relationships: []
      }
      day_overrides: {
        Row: {
          created_at: string
          date: string
          day_type: string
          id: string
          updated_at: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          date: string
          day_type: string
          id?: string
          updated_at?: string
          user_id?: string
        }
        Update: {
          created_at?: string
          date?: string
          day_type?: string
          id?: string
          updated_at?: string
          user_id?: string
        }
        Relationships: []
      }
      device_keys: {
        Row: {
          created_at: string
          id: string
          key_hash: string
          label: string
          last_used_at: string | null
          user_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          id?: string
          key_hash: string
          label: string
          last_used_at?: string | null
          user_id?: string
        }
        Update: {
          created_at?: string
          id?: string
          key_hash?: string
          label?: string
          last_used_at?: string | null
          user_id?: string
        }
        Relationships: []
      }
      exercise_notes: {
        Row: {
          created_at: string
          exercise_id: string
          id: string
          note: string
          updated_at: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          exercise_id: string
          id?: string
          note?: string
          updated_at?: string
          user_id?: string
        }
        Update: {
          created_at?: string
          exercise_id?: string
          id?: string
          note?: string
          updated_at?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "exercise_notes_exercise_id_fkey"
            columns: ["exercise_id"]
            isOneToOne: false
            referencedRelation: "exercises"
            referencedColumns: ["id"]
          },
        ]
      }
      exercises: {
        Row: {
          assist_muscles: string[]
          created_at: string
          equipment: string | null
          id: string
          is_custom: boolean
          muscle_groups: string[]
          name_en: string | null
          name_ja: string
          prime_muscles: string[]
          updated_at: string
          user_id: string | null
        }
        ComputedFields: never
        Insert: {
          assist_muscles?: string[]
          created_at?: string
          equipment?: string | null
          id?: string
          is_custom?: boolean
          muscle_groups?: string[]
          name_en?: string | null
          name_ja: string
          prime_muscles?: string[]
          updated_at?: string
          user_id?: string | null
        }
        Update: {
          assist_muscles?: string[]
          created_at?: string
          equipment?: string | null
          id?: string
          is_custom?: boolean
          muscle_groups?: string[]
          name_en?: string | null
          name_ja?: string
          prime_muscles?: string[]
          updated_at?: string
          user_id?: string | null
        }
        Relationships: []
      }
      foods: {
        Row: {
          aliases: string | null
          carb_g: number
          created_at: string
          fat_g: number
          fiber_g: number | null
          food_group: number | null
          id: string
          is_cooked: boolean
          kcal: number
          name: string
          protein_g: number
          sodium_mg: number | null
          source: string
          unit_grams: number | null
          unit_name: string | null
          updated_at: string
          user_id: string | null
        }
        ComputedFields: never
        Insert: {
          aliases?: string | null
          carb_g?: number
          created_at?: string
          fat_g?: number
          fiber_g?: number | null
          food_group?: number | null
          id?: string
          is_cooked?: boolean
          kcal: number
          name: string
          protein_g?: number
          sodium_mg?: number | null
          source?: string
          unit_grams?: number | null
          unit_name?: string | null
          updated_at?: string
          user_id?: string | null
        }
        Update: {
          aliases?: string | null
          carb_g?: number
          created_at?: string
          fat_g?: number
          fiber_g?: number | null
          food_group?: number | null
          id?: string
          is_cooked?: boolean
          kcal?: number
          name?: string
          protein_g?: number
          sodium_mg?: number | null
          source?: string
          unit_grams?: number | null
          unit_name?: string | null
          updated_at?: string
          user_id?: string | null
        }
        Relationships: []
      }
      fridge_items: {
        Row: {
          created_at: string
          food_id: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          food_id: string
          user_id?: string
        }
        Update: {
          created_at?: string
          food_id?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "fridge_items_food_id_fkey"
            columns: ["food_id"]
            isOneToOne: false
            referencedRelation: "foods"
            referencedColumns: ["id"]
          },
        ]
      }
      gyms: {
        Row: {
          created_at: string
          id: string
          name: string
          updated_at: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          id?: string
          name: string
          updated_at?: string
          user_id?: string
        }
        Update: {
          created_at?: string
          id?: string
          name?: string
          updated_at?: string
          user_id?: string
        }
        Relationships: []
      }
      health_days: {
        Row: {
          active_kcal: number | null
          date: string
          received_at: string
          rhr: number | null
          sleep_min: number | null
          steps: number | null
          user_id: string
          weight_kg: number | null
        }
        ComputedFields: never
        Insert: {
          active_kcal?: number | null
          date: string
          received_at?: string
          rhr?: number | null
          sleep_min?: number | null
          steps?: number | null
          user_id: string
          weight_kg?: number | null
        }
        Update: {
          active_kcal?: number | null
          date?: string
          received_at?: string
          rhr?: number | null
          sleep_min?: number | null
          steps?: number | null
          user_id?: string
          weight_kg?: number | null
        }
        Relationships: []
      }
      meal_log_items: {
        Row: {
          created_at: string
          food_id: string
          grams: number
          id: string
          meal_log_id: string
          updated_at: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          food_id: string
          grams: number
          id?: string
          meal_log_id: string
          updated_at?: string
          user_id?: string
        }
        Update: {
          created_at?: string
          food_id?: string
          grams?: number
          id?: string
          meal_log_id?: string
          updated_at?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "meal_log_items_food_id_fkey"
            columns: ["food_id"]
            isOneToOne: false
            referencedRelation: "foods"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "meal_log_items_meal_log_id_fkey"
            columns: ["meal_log_id", "user_id"]
            isOneToOne: false
            referencedRelation: "meal_logs"
            referencedColumns: ["id", "user_id"]
          },
        ]
      }
      meal_logs: {
        Row: {
          created_at: string
          date: string
          eaten_at: string | null
          id: string
          slot: string
          template_id: string | null
          title: string | null
          updated_at: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          date: string
          eaten_at?: string | null
          id?: string
          slot: string
          template_id?: string | null
          title?: string | null
          updated_at?: string
          user_id?: string
        }
        Update: {
          created_at?: string
          date?: string
          eaten_at?: string | null
          id?: string
          slot?: string
          template_id?: string | null
          title?: string | null
          updated_at?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "meal_logs_template_fkey"
            columns: ["template_id", "user_id"]
            isOneToOne: false
            referencedRelation: "meal_templates"
            referencedColumns: ["id", "user_id"]
          },
        ]
      }
      meal_template_items: {
        Row: {
          created_at: string
          food_id: string
          grams: number
          id: string
          template_id: string
          updated_at: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          food_id: string
          grams: number
          id?: string
          template_id: string
          updated_at?: string
          user_id?: string
        }
        Update: {
          created_at?: string
          food_id?: string
          grams?: number
          id?: string
          template_id?: string
          updated_at?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "meal_template_items_food_id_fkey"
            columns: ["food_id"]
            isOneToOne: false
            referencedRelation: "foods"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "meal_template_items_template_id_fkey"
            columns: ["template_id", "user_id"]
            isOneToOne: false
            referencedRelation: "meal_templates"
            referencedColumns: ["id", "user_id"]
          },
        ]
      }
      meal_templates: {
        Row: {
          created_at: string
          group_name: string | null
          id: string
          name: string
          order_idx: number
          updated_at: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          group_name?: string | null
          id?: string
          name: string
          order_idx?: number
          updated_at?: string
          user_id?: string
        }
        Update: {
          created_at?: string
          group_name?: string | null
          id?: string
          name?: string
          order_idx?: number
          updated_at?: string
          user_id?: string
        }
        Relationships: []
      }
      muscle_set_targets: {
        Row: {
          created_at: string
          key: string
          max_sets: number
          min_sets: number
          updated_at: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          key: string
          max_sets: number
          min_sets: number
          updated_at?: string
          user_id?: string
        }
        Update: {
          created_at?: string
          key?: string
          max_sets?: number
          min_sets?: number
          updated_at?: string
          user_id?: string
        }
        Relationships: []
      }
      nutrition_targets: {
        Row: {
          carb_g: number
          created_at: string
          day_type: string
          effective_from: string
          fat_g: number
          id: string
          kcal: number
          protein_g: number
          updated_at: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          carb_g: number
          created_at?: string
          day_type: string
          effective_from: string
          fat_g: number
          id?: string
          kcal: number
          protein_g: number
          updated_at?: string
          user_id?: string
        }
        Update: {
          carb_g?: number
          created_at?: string
          day_type?: string
          effective_from?: string
          fat_g?: number
          id?: string
          kcal?: number
          protein_g?: number
          updated_at?: string
          user_id?: string
        }
        Relationships: []
      }
      pantry_items: {
        Row: {
          created_at: string
          expires_on: string | null
          food_id: string
          grams_available: number
          id: string
          updated_at: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          expires_on?: string | null
          food_id: string
          grams_available: number
          id?: string
          updated_at?: string
          user_id?: string
        }
        Update: {
          created_at?: string
          expires_on?: string | null
          food_id?: string
          grams_available?: number
          id?: string
          updated_at?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "pantry_items_food_id_fkey"
            columns: ["food_id"]
            isOneToOne: false
            referencedRelation: "foods"
            referencedColumns: ["id"]
          },
        ]
      }
      pose_comparisons: {
        Row: {
          after_id: string
          before_id: string
          created_at: string
          id: string
          result: NonNullable<Json>
          user_id: string
        }
        ComputedFields: never
        Insert: {
          after_id: string
          before_id: string
          created_at?: string
          id?: string
          result: NonNullable<Json>
          user_id?: string
        }
        Update: {
          after_id?: string
          before_id?: string
          created_at?: string
          id?: string
          result?: NonNullable<Json>
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "pose_comparisons_after_fkey"
            columns: ["after_id", "user_id"]
            isOneToOne: false
            referencedRelation: "pose_photos"
            referencedColumns: ["id", "user_id"]
          },
          {
            foreignKeyName: "pose_comparisons_before_fkey"
            columns: ["before_id", "user_id"]
            isOneToOne: false
            referencedRelation: "pose_photos"
            referencedColumns: ["id", "user_id"]
          },
        ]
      }
      pose_photos: {
        Row: {
          created_at: string
          height: number | null
          id: string
          note: string | null
          path: string
          pose: string
          setup: string | null
          tags: string[]
          taken_on: string
          updated_at: string
          user_id: string
          width: number | null
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          height?: number | null
          id?: string
          note?: string | null
          path: string
          pose: string
          setup?: string | null
          tags?: string[]
          taken_on: string
          updated_at?: string
          user_id?: string
          width?: number | null
        }
        Update: {
          created_at?: string
          height?: number | null
          id?: string
          note?: string | null
          path?: string
          pose?: string
          setup?: string | null
          tags?: string[]
          taken_on?: string
          updated_at?: string
          user_id?: string
          width?: number | null
        }
        Relationships: []
      }
      preps: {
        Row: {
          contest_date: string
          contest_name: string
          created_at: string
          id: string
          is_active: boolean
          phase_split: Json | null
          reverse_plan: Json | null
          start_date: string
          start_weight_kg: number
          target_weight_kg: number
          updated_at: string
          user_id: string
          weekly_rate_pct: number
          why_text: string | null
        }
        ComputedFields: never
        Insert: {
          contest_date: string
          contest_name: string
          created_at?: string
          id?: string
          is_active?: boolean
          phase_split?: Json | null
          reverse_plan?: Json | null
          start_date?: string
          start_weight_kg: number
          target_weight_kg: number
          updated_at?: string
          user_id?: string
          weekly_rate_pct: number
          why_text?: string | null
        }
        Update: {
          contest_date?: string
          contest_name?: string
          created_at?: string
          id?: string
          is_active?: boolean
          phase_split?: Json | null
          reverse_plan?: Json | null
          start_date?: string
          start_weight_kg?: number
          target_weight_kg?: number
          updated_at?: string
          user_id?: string
          weekly_rate_pct?: number
          why_text?: string | null
        }
        Relationships: []
      }
      profiles: {
        Row: {
          ai_enabled: boolean
          ai_memory_suggest: boolean
          birth_year: number | null
          created_at: string
          display_name: string | null
          height_cm: number | null
          meal_slots: string[]
          muted_exercises: string[]
          onboarded_at: string | null
          plateau_alerts: boolean
          pose_ai_consented_at: string | null
          sex: string | null
          show_rir: boolean
          track_libido: boolean
          training_phase: string
          unit_pref: string
          updated_at: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          ai_enabled?: boolean
          ai_memory_suggest?: boolean
          birth_year?: number | null
          created_at?: string
          display_name?: string | null
          height_cm?: number | null
          meal_slots?: string[]
          muted_exercises?: string[]
          onboarded_at?: string | null
          plateau_alerts?: boolean
          pose_ai_consented_at?: string | null
          sex?: string | null
          show_rir?: boolean
          track_libido?: boolean
          training_phase?: string
          unit_pref?: string
          updated_at?: string
          user_id?: string
        }
        Update: {
          ai_enabled?: boolean
          ai_memory_suggest?: boolean
          birth_year?: number | null
          created_at?: string
          display_name?: string | null
          height_cm?: number | null
          meal_slots?: string[]
          muted_exercises?: string[]
          onboarded_at?: string | null
          plateau_alerts?: boolean
          pose_ai_consented_at?: string | null
          sex?: string | null
          show_rir?: boolean
          track_libido?: boolean
          training_phase?: string
          unit_pref?: string
          updated_at?: string
          user_id?: string
        }
        Relationships: []
      }
      routine_exercises: {
        Row: {
          created_at: string
          exercise_id: string
          id: string
          order_idx: number
          rest_sec: number | null
          routine_id: string
          target_reps: number | null
          target_rir: number | null
          target_sets: number | null
          updated_at: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          exercise_id: string
          id?: string
          order_idx?: number
          rest_sec?: number | null
          routine_id: string
          target_reps?: number | null
          target_rir?: number | null
          target_sets?: number | null
          updated_at?: string
          user_id?: string
        }
        Update: {
          created_at?: string
          exercise_id?: string
          id?: string
          order_idx?: number
          rest_sec?: number | null
          routine_id?: string
          target_reps?: number | null
          target_rir?: number | null
          target_sets?: number | null
          updated_at?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "routine_exercises_exercise_id_fkey"
            columns: ["exercise_id"]
            isOneToOne: false
            referencedRelation: "exercises"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "routine_exercises_routine_id_fkey"
            columns: ["routine_id", "user_id"]
            isOneToOne: false
            referencedRelation: "routines"
            referencedColumns: ["id", "user_id"]
          },
        ]
      }
      routines: {
        Row: {
          created_at: string
          id: string
          name: string
          order_idx: number
          updated_at: string
          user_id: string
          weekdays: number[]
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          id?: string
          name: string
          order_idx?: number
          updated_at?: string
          user_id?: string
          weekdays?: number[]
        }
        Update: {
          created_at?: string
          id?: string
          name?: string
          order_idx?: number
          updated_at?: string
          user_id?: string
          weekdays?: number[]
        }
        Relationships: []
      }
      season_phases: {
        Row: {
          created_at: string
          end_date: string
          id: string
          kind: string
          note: string | null
          start_date: string
          updated_at: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          end_date: string
          id?: string
          kind: string
          note?: string | null
          start_date: string
          updated_at?: string
          user_id?: string
        }
        Update: {
          created_at?: string
          end_date?: string
          id?: string
          kind?: string
          note?: string | null
          start_date?: string
          updated_at?: string
          user_id?: string
        }
        Relationships: []
      }
      weekly_checkins: {
        Row: {
          created_at: string
          hooper_fatigue: number | null
          hooper_sleep: number | null
          hooper_soreness: number | null
          hooper_stress: number | null
          id: string
          photo_ids: string[]
          updated_at: string
          user_id: string
          waist_cm: number | null
          week_start: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          hooper_fatigue?: number | null
          hooper_sleep?: number | null
          hooper_soreness?: number | null
          hooper_stress?: number | null
          id?: string
          photo_ids?: string[]
          updated_at?: string
          user_id?: string
          waist_cm?: number | null
          week_start: string
        }
        Update: {
          created_at?: string
          hooper_fatigue?: number | null
          hooper_sleep?: number | null
          hooper_soreness?: number | null
          hooper_stress?: number | null
          id?: string
          photo_ids?: string[]
          updated_at?: string
          user_id?: string
          waist_cm?: number | null
          week_start?: string
        }
        Relationships: []
      }
      workout_sets: {
        Row: {
          bodyweight_kg: number | null
          created_at: string
          done_at: string | null
          exercise_id: string
          id: string
          is_pr: boolean
          load_mode: string | null
          reps: number | null
          rir: number | null
          set_no: number
          set_type: string
          updated_at: string
          user_id: string
          weight_kg: number | null
          workout_id: string
        }
        ComputedFields: never
        Insert: {
          bodyweight_kg?: number | null
          created_at?: string
          done_at?: string | null
          exercise_id: string
          id?: string
          is_pr?: boolean
          load_mode?: string | null
          reps?: number | null
          rir?: number | null
          set_no: number
          set_type?: string
          updated_at?: string
          user_id?: string
          weight_kg?: number | null
          workout_id: string
        }
        Update: {
          bodyweight_kg?: number | null
          created_at?: string
          done_at?: string | null
          exercise_id?: string
          id?: string
          is_pr?: boolean
          load_mode?: string | null
          reps?: number | null
          rir?: number | null
          set_no?: number
          set_type?: string
          updated_at?: string
          user_id?: string
          weight_kg?: number | null
          workout_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "workout_sets_exercise_id_fkey"
            columns: ["exercise_id"]
            isOneToOne: false
            referencedRelation: "exercises"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "workout_sets_workout_id_fkey"
            columns: ["workout_id", "user_id"]
            isOneToOne: false
            referencedRelation: "workouts"
            referencedColumns: ["id", "user_id"]
          },
        ]
      }
      workouts: {
        Row: {
          created_at: string
          ended_at: string | null
          gym_id: string | null
          id: string
          joint: number | null
          load_feel: number | null
          pain_areas: string[]
          pump: number | null
          routine_id: string | null
          soreness: number | null
          started_at: string
          updated_at: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          ended_at?: string | null
          gym_id?: string | null
          id?: string
          joint?: number | null
          load_feel?: number | null
          pain_areas?: string[]
          pump?: number | null
          routine_id?: string | null
          soreness?: number | null
          started_at?: string
          updated_at?: string
          user_id?: string
        }
        Update: {
          created_at?: string
          ended_at?: string | null
          gym_id?: string | null
          id?: string
          joint?: number | null
          load_feel?: number | null
          pain_areas?: string[]
          pump?: number | null
          routine_id?: string | null
          soreness?: number | null
          started_at?: string
          updated_at?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "workouts_gym_fkey"
            columns: ["gym_id", "user_id"]
            isOneToOne: false
            referencedRelation: "gyms"
            referencedColumns: ["id", "user_id"]
          },
          {
            foreignKeyName: "workouts_routine_id_fkey"
            columns: ["routine_id", "user_id"]
            isOneToOne: false
            referencedRelation: "routines"
            referencedColumns: ["id", "user_id"]
          },
        ]
      }
    }
    Views: {
      v_weekly_report: {
        Row: {
          avg_hunger: number | null
          avg_kcal: number | null
          avg_mood: number | null
          avg_sleep: number | null
          avg_weight: number | null
          delta_kg: number | null
          total_sets: number | null
          user_id: string | null
          week_start: string | null
        }
        ComputedFields: never
        Relationships: []
      }
      v_weekly_volume: {
        Row: {
          muscle_group: string | null
          sets: number | null
          user_id: string | null
          week_start: string | null
        }
        ComputedFields: never
        Relationships: []
      }
      v_weight_trend: {
        Row: {
          date: string | null
          trend_kg: number | null
          user_id: string | null
          weight_kg: number | null
        }
        ComputedFields: never
        Relationships: []
      }
    }
    Functions: {
      admin_ai_usage: {
        Args: { since: string; until: string }
        Returns: {
          calls: number
          cost_usd: number
          display_name: string
          email: string
          input_tokens: number
          output_tokens: number
          user_id: string
        }[]
      }
      admin_ai_usage_by_feature: {
        Args: { since: string; until: string }
        Returns: {
          calls: number
          cost_usd: number
          feature: string
          input_tokens: number
          model: string
          output_tokens: number
        }[]
      }
      ingest_health: {
        Args: { p_data: Json; p_date: string; p_key: string }
        Returns: Json
      }
    }
    Enums: {
      [_ in never]: never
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
    Enums: {},
  },
} as const
