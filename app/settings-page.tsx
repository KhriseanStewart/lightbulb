"use client";

import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import type { User } from "@/lib/accounts";
import { Group, PageHeading, Row } from "./account-shell";
import { messageOf } from "./api";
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
      {error && <p role="alert" className="text-destructive">{error}</p>}
      <Group>
        <Row title="Start page" description="What you see when the app opens">
          <Select items={startViews} value={profile.startView} onValueChange={(value) => { setError(""); if (value) update({ startView: value as User["startView"] }).catch((reason) => setError(messageOf(reason))); }}>
            <SelectTrigger aria-label="Start page" className="min-w-36 px-3.5 data-[size=default]:h-10"><SelectValue /></SelectTrigger>
            <SelectContent>{startViews.map((view) => <SelectItem key={view.value} value={view.value} className="min-h-10 px-2.5">{view.label}</SelectItem>)}</SelectContent>
          </Select>
        </Row>
        <Row title="My List" description={`${plural(list.length, "title")} saved`}>
          {confirming && <Button variant="ghost" className="h-10 px-4" onClick={() => setConfirming(false)}>Cancel</Button>}
          <Button variant={confirming ? "destructive" : "secondary"} className="h-10 px-4" disabled={!list.length} onClick={() => { if (confirming) clearList(); setConfirming(!confirming); }}>{confirming ? `Remove ${plural(list.length, "title")}` : "Clear list"}</Button>
        </Row>
      </Group>
    </>
  );
}
