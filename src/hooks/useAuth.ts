import { useEffect, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import type { Session } from "@supabase/supabase-js";
import { supabase } from "@/integrations/supabase/client";

export type Profile = {
  id: string;
  username: string;
  avatar_url: string | null;
  coins: number;
  referral_code: string;
  referred_by: string | null;
  banned: boolean;
  has_deposited: boolean;
  phone: string | null;
  phone_verified: boolean;
  phone_verified_at: string | null;
  created_at: string;
};

const PROFILE_COLUMNS =
  "id, username, avatar_url, coins, referral_code, referred_by, banned, has_deposited, phone, phone_verified, phone_verified_at, created_at";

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
      const { data, error } = await supabase
        .from("profiles")
        .select(PROFILE_COLUMNS)
        .eq("id", userId!)
        .maybeSingle();
      if (error) throw error;
      return data as unknown as Profile | null;
    },
  });
}

export function useAvatarUrl(path: string | null | undefined) {
  return useQuery({
    queryKey: ["avatar", path],
    enabled: Boolean(path),
    staleTime: 1000 * 60 * 30,
    queryFn: async () => {
      const { data } = await supabase.storage.from("avatars").createSignedUrl(path!, 60 * 60);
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
      const { data } = await supabase.storage.from("app-assets").createSignedUrl(path!, 60 * 60);
      return data?.signedUrl ?? null;
    },
  });
}

export function useSettings() {
  return useQuery({
    queryKey: ["app_settings"],
    queryFn: async () => {
      const { data, error } = await supabase.from("app_settings").select("*").eq("id", 1).maybeSingle();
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
      const { data } = await supabase.storage.from("task-proofs").createSignedUrl(path!, 60 * 60);
      return data?.signedUrl ?? null;
    },
  });
}
