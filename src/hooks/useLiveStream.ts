import { useEffect } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { LIVE_STREAM_URL_PATTERN, type LiveStreamSettings } from "@/lib/live-stream";

export const LIVE_STREAM_QUERY_KEY = ["app_settings", "live_stream"] as const;
const LIVE_STREAM_CHANNEL = "live-stream-updates";

export function useLiveStream() {
  const queryClient = useQueryClient();
  const query = useQuery<LiveStreamSettings>({
    queryKey: LIVE_STREAM_QUERY_KEY,
    queryFn: async () => {
      const { data, error } = await supabase
        .from("app_settings")
        .select("live_stream_active,live_stream_url")
        .eq("id", 1)
        .maybeSingle();
      if (error) throw error;
      const row = data as { live_stream_active?: boolean; live_stream_url?: string | null } | null;
      const url = row?.live_stream_url?.trim() || null;
      const isLive =
        Boolean(row?.live_stream_active) && Boolean(url && LIVE_STREAM_URL_PATTERN.test(url));
      return { isLive, url };
    },
    staleTime: 10_000,
    refetchInterval: 20_000,
    refetchOnWindowFocus: true,
  });

  useEffect(() => {
    const refresh = () => {
      void queryClient.invalidateQueries({ queryKey: LIVE_STREAM_QUERY_KEY });
    };
    const channel = supabase
      .channel(LIVE_STREAM_CHANNEL)
      .on("postgres_changes", { event: "*", schema: "public", table: "app_settings" }, refresh)
      .subscribe();
    return () => {
      void supabase.removeChannel(channel);
    };
  }, [queryClient]);

  return query;
}

export async function announceLiveStreamChanged() {
  const channel = supabase.channel(LIVE_STREAM_CHANNEL);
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
