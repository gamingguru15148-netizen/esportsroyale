import { useEffect } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { filterActiveBanners, type PublicBanner } from "@/lib/banners";

export const BANNERS_QUERY_KEY = ["banners", "active"] as const;
const BANNERS_CHANNEL = "banners-updates";

export function useBanners() {
  const queryClient = useQueryClient();
  const query = useQuery({
    queryKey: BANNERS_QUERY_KEY,
    queryFn: async () => {
      const { data, error } = await supabase
        .from("banners")
        .select("id,image_url,title,cta_text,cta_link,display_order,is_active,start_date,end_date,created_at")
        .order("display_order", { ascending: true })
        .order("created_at", { ascending: true });
      if (error) throw error;
      return filterActiveBanners((data ?? []) as PublicBanner[]);
    },
    staleTime: 10_000,
    refetchInterval: 20_000,
    refetchOnWindowFocus: true,
  });

  useEffect(() => {
    const refresh = () => {
      void queryClient.invalidateQueries({ queryKey: BANNERS_QUERY_KEY });
    };
    const channel = supabase
      .channel(BANNERS_CHANNEL)
      .on(
        "postgres_changes",
        { event: "*", schema: "public", table: "banners" },
        refresh,
      )
      .on("broadcast", { event: "changed" }, refresh)
      .subscribe();
    return () => {
      void supabase.removeChannel(channel);
    };
  }, [queryClient]);

  return query;
}

export async function announceBannersChanged() {
  const channel = supabase.channel(BANNERS_CHANNEL);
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
