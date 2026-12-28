import { useEffect, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import type { Session } from "@supabase/supabase-js";
import { supabase } from "@/integrations/supabase/client";
import { AVATAR_BUCKET, isDirectAvatarUrl } from "@/lib/avatar";

export type Profile = {
  id: string;
  username: string;
  email: string | null;
  avatar_url: string | null;
  coins: number;
  referral_code: string;
  referred_by: string | null;
  banned: boolean;
  has_deposited: boolean;
  phone: string | null;
  phone_verified: boolean;
  phone_verified_at: string | null;
  game_uid: string | null;
  game_name: string | null;
  gender: string | null;
  profile_ring_color: string;
  level_confirmed: boolean;
  created_at: string;
};

export type ProfileStats = {
  matches_played: number;
  matches_won: number;
  friends: number;
  winnings: number;
};

export function useSession() {
  const [session, setSession] = useState<Session | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    const { data: sub } = supabase.auth.onAuthStateChange((_event, next) => {
      setSession(next);
      setLoading(false);
    });
    supabase.auth.getSession().then(({ data }) => {
      setSession(data.session);
      setLoading(false);
    });
    return () => sub.subscription.unsubscribe();
  }, []);

  return { session, loading, userId: session?.user.id ?? null };
}

export function useProfile() {
  const { userId } = useSession();
  return useQuery({
    queryKey: ["profile", userId],
    enabled: Boolean(userId),
    queryFn: async () => {
      const { data, error } = await supabase.rpc("get_my_profile");
      if (error) throw error;
      return (data as unknown as Profile[] | null)?.[0] ?? null;
    },
  });
}

export function useProfileStats() {
  const { userId } = useSession();
  return useQuery({
    queryKey: ["profile-stats", userId],
    enabled: Boolean(userId),
    queryFn: async () => {
      const { data, error } = await supabase.rpc("get_my_profile_stats");
      if (error) throw error;
      const raw = (data ?? {}) as Partial<ProfileStats>;
      return {
        matches_played: Number(raw.matches_played ?? 0),
        matches_won: Number(raw.matches_won ?? 0),
        friends: Number(raw.friends ?? 0),
        winnings: Number(raw.winnings ?? 0),
      } satisfies ProfileStats;
    },
  });
}

export function useAvatarUrl(avatarUrl: string | null | undefined) {
  const direct = Boolean(avatarUrl && isDirectAvatarUrl(avatarUrl));
  return useQuery({
    queryKey: ["avatar-url", avatarUrl],
    enabled: Boolean(avatarUrl) && !direct,
    staleTime: 1000 * 60 * 45,
    queryFn: async () => {
      if (!avatarUrl) return null;
      const { data, error } = await supabase.storage
        .from(AVATAR_BUCKET)
        .createSignedUrl(avatarUrl, 60 * 60);
      if (error) return null;
      return data?.signedUrl ?? null;
    },
  });
}

export function useAssetUrl(path: string | null | undefined) {
  return useQuery({
    queryKey: ["asset", path],
    enabled: Boolean(path),
    staleTime: 1000 * 60 * 30,
    queryFn: async () => {
      if (!path) return null;
      const { data } = await supabase.storage.from("app-assets").createSignedUrl(path, 60 * 60);
      return data?.signedUrl ?? null;
    },
  });
}

export function useSettings() {
  return useQuery({
    queryKey: ["app_settings"],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("app_settings")
        .select("*")
        .eq("id", 1)
        .maybeSingle();
      if (error) throw error;
      return data;
    },
  });
}

export async function signOutEverywhere() {
  await supabase.auth.signOut();
}

export function useTaskProofUrl(path: string | null | undefined) {
  return useQuery({
    queryKey: ["task-proof", path],
    enabled: Boolean(path),
    staleTime: 1000 * 60 * 30,
    queryFn: async () => {
      if (!path) return null;
      const { data } = await supabase.storage.from("task-proofs").createSignedUrl(path, 60 * 60);
      return data?.signedUrl ?? null;
    },
  });
}

export function useDepositScreenshotUrl(path: string | null | undefined) {
  return useQuery({
    queryKey: ["deposit-screenshot", path],
    enabled: Boolean(path),
    staleTime: 1000 * 60 * 30,
    queryFn: async () => {
      if (!path) return null;
      const { data } = await supabase.storage
        .from("deposit-screenshots")
        .createSignedUrl(path, 60 * 60);
      return data?.signedUrl ?? null;
    },
  });
}
