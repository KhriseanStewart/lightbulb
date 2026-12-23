"use client";

import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import type { User } from "@/lib/accounts";
import { Group, PageHeading, Row } from "./account-shell";
import { useBrand } from "./brand";
import { Input } from "@/components/ui/input";
import { api, messageOf } from "./api";
import { useApp } from "./app-context";
import { plural } from "./library";

const startViews = [
  { value: "home", label: "Home" },
  { value: "movie", label: "Movies" },
  { value: "tv", label: "Shows" },
  { value: "list", label: "My List" },
];

export function SettingsPage() {
  const { profile, updateProfile: update, list, clearList } = useApp();
  const [confirming, setConfirming] = useState(false);
  const [error, setError] = useState("");
  return (
    <>
      <PageHeading title="Preferences" description="These follow your account on every device." />
      {error && (
        <p role="alert" className="text-destructive">
          {error}
        </p>
      )}
      <Group>
        <NameSetting scope="personal" />
        {profile.role === "admin" && <NameSetting scope="server" />}
      </Group>
      <Group>
        <Row title="Start page" description="What you see when the app opens">
          <Select
            items={startViews}
            value={profile.startView}
            onValueChange={(value) => {
              setError("");
              if (value) update({ startView: value as User["startView"] }).catch((reason) => setError(messageOf(reason)));
            }}
          >
            <SelectTrigger aria-label="Start page" className="min-w-36 px-3.5 data-[size=default]:h-10">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {startViews.map((view) => (
                <SelectItem key={view.value} value={view.value} className="min-h-10 px-2.5">
                  {view.label}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </Row>
        <Row title="My List" description={`${plural(list.length, "title")} saved`}>
          {confirming && (
            <Button variant="ghost" className="h-10 px-4" onClick={() => setConfirming(false)}>
              Cancel
            </Button>
          )}
          <Button
            variant={confirming ? "destructive" : "secondary"}
            className="h-10 px-4"
            disabled={!list.length}
            onClick={() => {
              if (confirming) clearList();
              setConfirming(!confirming);
            }}
          >
            {confirming ? `Remove ${plural(list.length, "title")}` : "Clear list"}
          </Button>
        </Row>
      </Group>
    </>
  );
}

function NameSetting({ scope }: { scope: "personal" | "server" }) {
  const brand = useBrand();
  const personal = scope === "personal";
  const label = personal ? "My platform name" : "Server name";
  const [value, setValue] = useState(brand[scope]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  async function save(name: string) {
    setBusy(true);
    try {
      await api("/api/branding", "PATCH", { scope, name });
      window.location.reload();
    } catch (reason) {
      setBusy(false);
      setError(messageOf(reason));
    }
  }
  return (
    <Row
      title={label}
      description={
        personal
          ? "Only you see this name. Leave blank to use the server name."
          : "Shown at sign-in and for everyone without a personal name."
      }
    >
      <form
        className="flex max-w-full flex-wrap items-center gap-2"
        onSubmit={(event) => {
          event.preventDefault();
          void save(value);
        }}
      >
        <Input
          aria-label={label}
          className="h-10 w-48 max-w-full"
          maxLength={32}
          value={value}
          placeholder={personal ? brand.server : "LightBlub"}
          onChange={(e) => setValue(e.target.value)}
        />
        <Button type="submit" disabled={busy || value.trim() === brand[scope]}>
          Save
        </Button>
        <Button type="button" variant="ghost" disabled={busy} onClick={() => save("")}>
          Reset
        </Button>
        {error && (
          <p className="w-full text-destructive" role="alert">
            {error}
          </p>
        )}
      </form>
    </Row>
  );
}
