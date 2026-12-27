import { z } from "zod";

export const PROFILE_RING_COLORS = [
  { id: "red", label: "Red", variable: "var(--profile-ring-red)" },
  { id: "cyan", label: "Cyan", variable: "var(--profile-ring-cyan)" },
  { id: "green", label: "Green", variable: "var(--profile-ring-green)" },
  { id: "yellow", label: "Yellow", variable: "var(--profile-ring-yellow)" },
  { id: "purple", label: "Purple", variable: "var(--profile-ring-purple)" },
  { id: "orange", label: "Orange", variable: "var(--profile-ring-orange)" },
  { id: "black", label: "Black", variable: "var(--profile-ring-black)" },
  { id: "white", label: "White", variable: "var(--profile-ring-white)" },
] as const;

export type ProfileRingColor = (typeof PROFILE_RING_COLORS)[number]["id"];

export const DEFAULT_PROFILE_RING_COLOR: ProfileRingColor = "yellow";

const RING_COLOR_IDS = PROFILE_RING_COLORS.map((color) => color.id) as [
  ProfileRingColor,
  ...ProfileRingColor[],
];

export function isProfileRingColor(value: unknown): value is ProfileRingColor {
  return typeof value === "string" && (RING_COLOR_IDS as string[]).includes(value);
}

export function normalizeProfileRingColor(value: unknown): ProfileRingColor {
  if (value === "blue") return "cyan";
  return isProfileRingColor(value) ? value : DEFAULT_PROFILE_RING_COLOR;
}

export function profileRingColorVariable(value: unknown): string {
  const id = normalizeProfileRingColor(value);
  return PROFILE_RING_COLORS.find((color) => color.id === id)!.variable;
}

export const GENDER_OPTIONS = [
  { id: "male", label: "Male" },
  { id: "female", label: "Female" },
  { id: "other", label: "Other" },
  { id: "prefer_not_to_say", label: "Prefer not to say" },
] as const;

export type ProfileGender = (typeof GENDER_OPTIONS)[number]["id"];

const GENDER_IDS = GENDER_OPTIONS.map((option) => option.id) as [
  ProfileGender,
  ...ProfileGender[],
];

export function isProfileGender(value: unknown): value is ProfileGender {
  return typeof value === "string" && (GENDER_IDS as string[]).includes(value);
}

export function normalizeProfileGender(value: unknown): ProfileGender | null {
  return isProfileGender(value) ? value : null;
}

export function genderLabel(value: unknown): string | null {
  const id = normalizeProfileGender(value);
  return id ? GENDER_OPTIONS.find((option) => option.id === id)!.label : null;
}

export const profileEditSchema = z.object({
  gender: z.enum(GENDER_IDS).nullable().optional(),
  ringColor: z.enum(RING_COLOR_IDS),
});

export type ProfileEditInput = z.infer<typeof profileEditSchema>;

export function winRatePercent(played: number, won: number): number {
  if (!Number.isFinite(played) || played <= 0) return 0;
  const safeWon = Number.isFinite(won) ? Math.max(0, won) : 0;
  return Math.max(0, Math.min(100, Math.round((safeWon / played) * 100)));
}

export function formatWinRate(played: number, won: number): string {
  return `${winRatePercent(played, won)}%`;
}

export function formatStatNumber(value: number | null | undefined): string {
  const amount = Number.isFinite(value) ? Math.max(0, Math.trunc(value as number)) : 0;
  return amount.toLocaleString("en-IN");
}
