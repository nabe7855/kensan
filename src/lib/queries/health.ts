"use client";

import { useQuery } from "@tanstack/react-query";
import { getSupabase } from "@/lib/supabase/client";

export type DeviceKey = {
  id: string;
  label: string;
  created_at: string;
  last_used_at: string | null;
};
export type HealthDay = {
  date: string;
  steps: number | null;
  sleep_min: number | null;
  active_kcal: number | null;
  rhr: number | null;
  weight_kg: number | null;
  received_at: string;
};

export const healthKeys = {
  keys: ["device-keys"] as const,
  days: ["health-days"] as const,
};

export function useDeviceKeys() {
  return useQuery({
    queryKey: healthKeys.keys,
    queryFn: async (): Promise<DeviceKey[]> => {
      const { data, error } = await getSupabase()
        .from("device_keys")
        .select("id, label, created_at, last_used_at")
        .order("created_at", { ascending: false });
      if (error) throw error;
      return data;
    },
  });
}

/** The latest days the phone sent, newest first. */
export function useHealthDays() {
  return useQuery({
    queryKey: healthKeys.days,
    queryFn: async (): Promise<HealthDay[]> => {
      const { data, error } = await getSupabase()
        .from("health_days")
        .select("date, steps, sleep_min, active_kcal, rhr, weight_kg, received_at")
        .order("date", { ascending: false })
        .limit(7);
      if (error) throw error;
      return data;
    },
  });
}
