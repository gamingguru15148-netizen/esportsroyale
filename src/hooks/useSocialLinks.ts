import { useEffect } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { filterActiveSocialLinks, type SocialLink } from "@/lib/social-links";

export const SOCIAL_LINKS_QUERY_KEY = ["social_links", "active"] as const;
const SOCIAL_LINKS_CHANNEL = "social-links-updates";

export function useSocialLinks() {
  const queryClient = useQueryClient();
  const query = useQuery({
    queryKey: SOCIAL_LINKS_QUERY_KEY,
    queryFn: async () => {
      const { data, error } = await supabase
        .from("social_links")
        .select("id,platform,label,subtitle,url,display_order,is_active,created_at,updated_at")
        .order("display_order", { ascending: true })
        .order("created_at", { ascending: true });
      if (error) throw error;
      return filterActiveSocialLinks((data ?? []) as SocialLink[]);
    },
    staleTime: 10_000,
    refetchInterval: 20_000,
    refetchOnWindowFocus: true,
  });

  useEffect(() => {
    const refresh = () => {
      void queryClient.invalidateQueries({ queryKey: SOCIAL_LINKS_QUERY_KEY });
    };
    const channel = supabase
      .channel(SOCIAL_LINKS_CHANNEL)
      .on("postgres_changes", { event: "*", schema: "public", table: "social_links" }, refresh)
      .on("broadcast", { event: "changed" }, refresh)
      .subscribe();
    return () => {
      void supabase.removeChannel(channel);
    };
  }, [queryClient]);

  return query;
}

export async function announceSocialLinksChanged() {
  const channel = supabase.channel(SOCIAL_LINKS_CHANNEL);
  await new Promise<void>((resolve) => {
    const timer = setTimeout(resolve, 1200);
    channel.subscribe((status) => {
      if (status === "SUBSCRIBED" || status === "CHANNEL_ERROR" || status === "TIMED_OUT") {
        clearTimeout(timer);
        resolve();
      }
    });
  });
  try {
    await channel.send({ type: "broadcast", event: "changed", payload: { at: Date.now() } });
  } catch {
    // Polling refreshes players if broadcast is unavailable.
  }
  void supabase.removeChannel(channel);
}
