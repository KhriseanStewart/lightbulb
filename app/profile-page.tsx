"use client";
import { useBrand } from "./brand";

import { type FormEvent, useState } from "react";
import { CheckIcon } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";
import { MIN_PASSWORD, colorNames, roles } from "@/lib/accounts";
import { cn } from "@/lib/utils";
import { type AvatarColor, ProfileAvatar, avatarColors } from "./account";
import { Group, Row } from "./account-shell";
import { api, messageOf } from "./api";
import { useApp } from "./app-context";
import { inputClass } from "./auth-page";

const field = cn(inputClass, "w-64 max-w-full max-sm:w-full");
type Note = { text: string; failed: boolean } | null;
const Notice = ({ note }: { note: Note }) => <p role={note?.failed ? "alert" : "status"} className={cn("text-[15px]", note?.failed ? "text-destructive" : "text-muted-foreground")}>{note?.text}</p>;

export function ProfilePage() {
  const { name: platformName } = useBrand();
  const { profile, updateProfile: update } = useApp();
  const [name, setName] = useState(profile.name);
  const [color, setColor] = useState<AvatarColor>(profile.color);
  const [note, setNote] = useState<Note>(null);
  const [passwordNote, setPasswordNote] = useState<Note>(null);
  const [busy, setBusy] = useState(false);
  const trimmed = name.trim();

  const save = async (event: FormEvent) => {
    event.preventDefault();
    try {
      await update({ name: trimmed, color });
      setName(trimmed);
      setNote({ text: "Saved", failed: false });
    } catch (reason) {
      setNote({ text: messageOf(reason), failed: true });
    }
  };
  const changePassword = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const form = event.currentTarget;
    setBusy(true);
    try {
      await api("/api/me", "PATCH", Object.fromEntries(new FormData(form)));
      if (profile.temporary) { window.location.replace("/home"); return; }
      form.reset();
      setPasswordNote({ text: "Password changed. Your other devices are signed out.", failed: false });
    } catch (reason) {
      setPasswordNote({ text: messageOf(reason), failed: true });
    }
    setBusy(false);
  };

  return (
    <>
      {profile.temporary ? <p role="alert" className="rounded-xl bg-amber-500/15 p-4">Change your temporary password below to unlock {platformName}.</p> : null}
      <header className="flex items-center gap-5">
        <ProfileAvatar profile={{ name, color }} className="size-20 text-3xl" />
        <div className="min-w-0">
          <h1 className="truncate text-3xl font-bold tracking-tight">{trimmed || "Your name"}</h1>
          <p className="mt-0.5 text-muted-foreground">{profile.username}, {roles.find((role) => role.value === profile.role)?.label}</p>
        </div>
      </header>
      <form onSubmit={save}>
        <Group title="Profile" description="People see your name and color on your reviews and requests.">
          <Row title={<label htmlFor="profile-name">Name</label>}><Input id="profile-name" className={field} value={name} maxLength={40} required pattern=".*\S.*" autoComplete="nickname" onChange={(event) => { setName(event.target.value); setNote(null); }} /></Row>
          <Row title={<span id="avatar-color">Avatar color</span>}>
            <ToggleGroup aria-labelledby="avatar-color" spacing={2} className="flex-wrap" value={[color]} onValueChange={(value) => { if (value[0]) { setColor(value[0] as AvatarColor); setNote(null); } }}>
              {colorNames.map((option) => (
                <ToggleGroupItem key={option} value={option} aria-label={option} className="size-9 min-w-9 rounded-full! p-0 text-[#0b0c10] ring-offset-2 ring-offset-card hover:text-[#0b0c10] aria-pressed:ring-2 aria-pressed:ring-foreground" style={{ background: avatarColors[option] }}>{color === option && <CheckIcon className="size-4.5" />}</ToggleGroupItem>
              ))}
            </ToggleGroup>
          </Row>
          <div className="flex items-center justify-between gap-4 px-4 py-3.5 sm:px-5"><Notice note={note} /><Button type="submit" className="h-10 px-5" disabled={!trimmed || (trimmed === profile.name && color === profile.color)}>Save</Button></div>
        </Group>
      </form>
      <form onSubmit={changePassword}>
        <input type="text" name="ignored" value={profile.username} autoComplete="username" readOnly hidden />
        <Group title="Password">
          <Row title={<label htmlFor="current-password">Current password</label>}><Input id="current-password" name="currentPassword" type="password" className={field} required maxLength={200} autoComplete="current-password" /></Row>
          <Row title={<label htmlFor="next-password">New password</label>} description={`At least ${MIN_PASSWORD} characters`}><Input id="next-password" name="newPassword" type="password" className={field} required minLength={MIN_PASSWORD} maxLength={200} autoComplete="new-password" /></Row>
          <div className="flex items-center justify-between gap-4 px-4 py-3.5 sm:px-5"><Notice note={passwordNote} /><Button type="submit" variant="secondary" className="h-10 px-5" disabled={busy}>Change password</Button></div>
        </Group>
      </form>
    </>
  );
}
