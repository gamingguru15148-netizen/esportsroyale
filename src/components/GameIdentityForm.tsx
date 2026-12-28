import { useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { saveGameIdentity } from "@/lib/app.functions";
import { gameIdentitySchema, fieldErrors, friendlyError } from "@/lib/account-validation";
import { Button } from "./ui/button";
import { Input } from "./ui/input";
import { Label } from "./ui/label";

export function GameIdentityForm({
  uid = "",
  name = "",
  onSaved,
  label = "Save details",
}: {
  uid?: string;
  name?: string;
  onSaved?: () => void | Promise<void>;
  label?: React.ReactNode;
}) {
  const [gameUid, setUid] = useState(uid);
  const [gameName, setName] = useState(name);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState(false);
  const queryClient = useQueryClient();
  async function save(e: React.FormEvent) {
    e.preventDefault();
    if (busy) return;
    const parsed = gameIdentitySchema.safeParse({ gameUid, gameName });
    if (!parsed.success) {
      setErrors(fieldErrors(parsed.error));
      return;
    }
    setErrors({});
    setBusy(true);
    try {
      const res = await saveGameIdentity({ data: parsed.data });
      if (!res.ok) {
        setErrors({ gameUid: res.error });
        return;
      }
      await queryClient.invalidateQueries({ queryKey: ["profile"] });
      toast.success("Game details saved.");
      await onSaved?.();
    } catch (error) {
      setErrors({ form: friendlyError(error) });
    } finally {
      setBusy(false);
    }
  }
  return (
    <form onSubmit={save} noValidate className="space-y-4">
      <div className="space-y-2">
        <Label htmlFor="game-uid">Game UID</Label>
        <Input
          id="game-uid"
          inputMode="numeric"
          maxLength={15}
          value={gameUid}
          onChange={(e) => setUid(e.target.value.replace(/[^0-9]/g, ""))}
          aria-invalid={Boolean(errors["gameUid"])}
          aria-describedby={errors["gameUid"] ? "game-uid-error" : undefined}
        />
        {errors["gameUid"] && (
          <p id="game-uid-error" className="text-sm text-destructive" role="alert">
            {errors["gameUid"]}
          </p>
        )}
      </div>
      <div className="space-y-2">
        <Label htmlFor="game-name">In-game name</Label>
        <Input
          id="game-name"
          maxLength={20}
          value={gameName}
          onChange={(e) => setName(e.target.value)}
          aria-invalid={Boolean(errors["gameName"])}
          aria-describedby={errors["gameName"] ? "game-name-error" : undefined}
        />
        {errors["gameName"] && (
          <p id="game-name-error" className="text-sm text-destructive" role="alert">
            {errors["gameName"]}
          </p>
        )}
      </div>
      {errors["form"] && (
        <p role="alert" className="text-sm text-destructive">
          {errors["form"]}
        </p>
      )}
      <Button type="submit" className="w-full" disabled={busy}>
        {busy ? "Saving…" : label}
      </Button>
    </form>
  );
}
