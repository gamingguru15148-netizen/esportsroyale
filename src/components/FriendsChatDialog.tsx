import { useEffect, useRef, useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { Loader2, SendHorizontal } from "lucide-react";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { PlayerAvatar } from "@/components/PlayerAvatar";
import { useFriendMessages, type FriendProfile } from "@/hooks/useFriends";
import { markFriendMessagesRead, sendFriendMessage } from "@/lib/friends.functions";
import {
  FRIEND_MESSAGE_MAX_LENGTH,
  friendErrorMessage,
  friendMessageSchema,
} from "@/lib/friends";
import { cn } from "@/lib/utils";

type FriendsChatDialogProps = {
  userId: string;
  friend: FriendProfile | null;
  onClose: () => void;
};

function formatMessageTime(iso: string) {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return "";
  const sameDay = date.toDateString() === new Date().toDateString();
  return sameDay
    ? date.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })
    : date.toLocaleString([], {
        month: "short",
        day: "numeric",
        hour: "2-digit",
        minute: "2-digit",
      });
}

export function FriendsChatDialog({ userId, friend, onClose }: FriendsChatDialogProps) {
  const [draft, setDraft] = useState("");
  const [sending, setSending] = useState(false);
  const [error, setError] = useState("");
  const queryClient = useQueryClient();
  const messagesQuery = useFriendMessages(userId, friend?.id ?? null);
  const messages = messagesQuery.data ?? [];
  const bottomRef = useRef<HTMLDivElement | null>(null);
  const markingRef = useRef<string | null>(null);
  const friendId = friend?.id ?? null;

  useEffect(() => {
    setDraft("");
    setError("");
    markingRef.current = null;
  }, [friendId]);

  useEffect(() => {
    if (friendId) bottomRef.current?.scrollIntoView({ block: "end" });
  }, [friendId, messages.length]);

  useEffect(() => {
    if (!friendId) return;
    const hasUnread = messages.some(
      (message) =>
        message.recipient_id === userId && message.sender_id === friendId && !message.read_at,
    );
    if (!hasUnread || markingRef.current === friendId) return;
    markingRef.current = friendId;
    void markFriendMessagesRead({ data: { friendId } })
      .then((res) => {
        if (res.ok) {
          void queryClient.invalidateQueries({ queryKey: ["friend_messages", userId, friendId] });
          void queryClient.invalidateQueries({ queryKey: ["friend_messages_unread", userId] });
        } else {
          markingRef.current = null;
        }
      })
      .catch(() => {
        markingRef.current = null;
      });
  }, [friendId, userId, messages, queryClient]);

  async function handleSend(event: React.FormEvent) {
    event.preventDefault();
    if (!friendId || sending) return;
    const parsed = friendMessageSchema.safeParse({ friendId, body: draft });
    if (!parsed.success) {
      setError(parsed.error.issues[0]?.message ?? "Check your message.");
      return;
    }
    setSending(true);
    setError("");
    try {
      const res = await sendFriendMessage({ data: parsed.data });
      if (!res.ok) {
        setError(res.error);
        return;
      }
      setDraft("");
      void queryClient.invalidateQueries({ queryKey: ["friend_messages", userId, friendId] });
    } catch (err) {
      setError(friendErrorMessage(err));
    } finally {
      setSending(false);
    }
  }

  return (
    <Dialog
      open={Boolean(friend)}
      onOpenChange={(next) => {
        if (!next) onClose();
      }}
    >
      <DialogContent className="flex h-[min(80vh,620px)] max-w-lg flex-col gap-0 overflow-hidden p-0">
        <DialogHeader className="flex flex-row items-center gap-3 space-y-0 border-b border-black/40 px-4 py-3 pr-12 text-left">
          {friend ? (
            <PlayerAvatar
              avatarUrl={friend.avatarUrl}
              name={friend.username}
              ringColor={friend.ringColor}
              className="h-9 w-9 ring-2"
            />
          ) : null}
          <div className="min-w-0">
            <DialogTitle className="truncate font-display text-base font-black tracking-wide">
              {friend?.username ?? "Chat"}
            </DialogTitle>
            <DialogDescription className="text-xs text-muted-foreground">
              Only you and your friend can see these messages.
            </DialogDescription>
          </div>
        </DialogHeader>

        <div className="flex-1 space-y-2 overflow-y-auto px-4 py-3">
          {messagesQuery.isLoading ? (
            <p className="py-8 text-center text-sm text-muted-foreground">Loading messages…</p>
          ) : messagesQuery.isError ? (
            <p className="py-8 text-center text-sm text-destructive">Could not load messages.</p>
          ) : messages.length === 0 ? (
            <p className="py-8 text-center text-sm text-muted-foreground">
              No messages yet. Say hello to {friend?.username ?? "your friend"}!
            </p>
          ) : (
            messages.map((message) => {
              const mine = message.sender_id === userId;
              return (
                <div
                  key={message.id}
                  className={cn("flex", mine ? "justify-end" : "justify-start")}
                >
                  <div
                    className={cn(
                      "max-w-[80%] whitespace-pre-wrap break-words rounded-xl px-3 py-2 text-sm",
                      mine
                        ? "bg-primary text-primary-foreground"
                        : "bg-[#1a6fd6] text-white",
                    )}
                  >
                    {message.body}
                    <div
                      className={cn(
                        "mt-1 text-[10px]",
                        mine ? "text-primary-foreground/70" : "text-white/75",
                      )}
                    >
                      {formatMessageTime(message.created_at)}
                    </div>
                  </div>
                </div>
              );
            })
          )}
          <div ref={bottomRef} />
        </div>

        <form onSubmit={handleSend} className="border-t border-black/40 px-3 py-3">
          {error ? <p className="mb-2 text-xs text-destructive">{error}</p> : null}
          <div className="flex items-center gap-2">
            <Input
              value={draft}
              onChange={(event) => setDraft(event.target.value)}
              placeholder={`Message ${friend?.username ?? "friend"}`}
              maxLength={FRIEND_MESSAGE_MAX_LENGTH}
              aria-label="Message"
              autoComplete="off"
            />
            <Button
              type="submit"
              size="icon"
              disabled={sending || !draft.trim()}
              aria-label="Send message"
            >
              {sending ? (
                <Loader2 className="h-4 w-4 animate-spin" />
              ) : (
                <SendHorizontal className="h-4 w-4" />
              )}
            </Button>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  );
}
