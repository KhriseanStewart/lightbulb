"use client";

import { type FormEvent, useEffect, useState } from "react";
import { ClapperboardIcon, TvIcon } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Field, FieldDescription, FieldGroup, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Skeleton } from "@/components/ui/skeleton";
import type { Connection, ConnectionOptions } from "@/lib/accounts";
import { Group, PageHeading, Row } from "./account-shell";
import { api, messageOf } from "./api";
import { inputClass } from "./auth-page";

const facts = {
  radarr: { name: "Radarr", purpose: "Movie requests go here", icon: ClapperboardIcon },
  sonarr: { name: "Sonarr", purpose: "Show requests go here", icon: TvIcon },
};

export function ConnectionsPage() {
  const [connections, setConnections] = useState<Connection[] | null>(null);
  const [editing, setEditing] = useState<Connection | null>(null);
  const [error, setError] = useState("");
  useEffect(() => { api<Connection[]>("/api/connections").then(setConnections).catch((reason) => setError(messageOf(reason))); }, []);
  const done = (next: Connection[]) => {
    setConnections(next);
    setEditing(null);
  };

  return (
    <>
      <PageHeading title="Connections" description="Approved requests go to Radarr and Sonarr, which find and download them." />
      {error && <p role="alert" className="text-destructive">{error}</p>}
      {!connections && !error && <Skeleton className="h-40 rounded-2xl" />}
      {connections && (
        <Group>
          {connections.map((connection) => {
            const { name, purpose, icon: ServiceIcon } = facts[connection.service];
            return (
              <Row key={connection.service} icon={<ServiceIcon />} title={name} description={connection.saved ? `${connection.saved.url}, saves to ${connection.saved.folder}` : purpose}>
                <Button variant={connection.saved ? "secondary" : "default"} className="h-10 px-4" onClick={() => setEditing(connection)}>{connection.saved ? "Edit" : "Connect"}<span className="srOnly"> {name}</span></Button>
              </Row>
            );
          })}
        </Group>
      )}
      <Dialog open={editing !== null} onOpenChange={(open) => { if (!open) setEditing(null); }}>
        <DialogContent className="max-h-[calc(100dvh-2rem)] gap-5 overflow-y-auto p-6 text-base sm:max-w-md">{editing && <ConnectionForm connection={editing} done={done} />}</DialogContent>
      </Dialog>
    </>
  );
}

function ConnectionForm({ connection, done }: { connection: Connection; done: (connections: Connection[]) => void }) {
  const { service, saved } = connection;
  const { name } = facts[service];
  const [url, setUrl] = useState(saved?.url ?? connection.suggestedUrl);
  const [apiKey, setApiKey] = useState("");
  const [options, setOptions] = useState<ConnectionOptions | null>(null);
  const [profileId, setProfileId] = useState(saved ? String(saved.profileId) : "");
  const [folder, setFolder] = useState(saved?.folder ?? "");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const send = <T,>(action: string) => api<T>("/api/connections", "POST", { service, action, url, apiKey, profileId: Number(profileId), folder });

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    setBusy(true);
    setError("");
    try {
      if (options) return done(await send<Connection[]>("save"));
      const next = await send<ConnectionOptions>("test");
      setOptions(next);
      if (!next.profiles.some((profile) => String(profile.id) === profileId)) setProfileId(String((next.profiles.find((profile) => profile.name === "HD-1080p") ?? next.profiles[0])?.id ?? ""));
      if (!next.folders.includes(folder)) setFolder(next.folders[0] ?? "");
    } catch (reason) {
      setError(messageOf(reason));
    }
    setBusy(false);
  };
  const profiles = options?.profiles.map((profile) => ({ value: String(profile.id), label: profile.name })) ?? [];

  return (
    <form onSubmit={submit} className="contents">
      <DialogHeader className="pr-8">
        <DialogTitle className="text-xl font-semibold">{saved ? name : `Connect ${name}`}</DialogTitle>
        <DialogDescription className="text-[15px]">In {name}, the API key is under Settings, General, Security.</DialogDescription>
      </DialogHeader>
      <FieldGroup>
        <Field><FieldLabel htmlFor="service-url">Address</FieldLabel><Input id="service-url" className={inputClass} value={url} required spellCheck={false} autoCapitalize="none" onChange={(event) => { setUrl(event.target.value); setOptions(null); }} /></Field>
        <Field>
          <FieldLabel htmlFor="service-key">API key</FieldLabel>
          <Input id="service-key" type="password" className={inputClass} value={apiKey} required={!saved || url !== saved.url} autoComplete="off" onChange={(event) => { setApiKey(event.target.value); setOptions(null); }} />
          {saved && url === saved.url && <FieldDescription>Leave blank to keep the saved key.</FieldDescription>}
        </Field>
        {options && (
          <>
            <Field>
              <FieldLabel>Quality</FieldLabel>
              <Select items={profiles} value={profileId} onValueChange={(value) => { if (value) setProfileId(value); }}>
                <SelectTrigger aria-label="Quality" className="px-3.5 data-[size=default]:h-11"><SelectValue /></SelectTrigger>
                <SelectContent alignItemWithTrigger={false}>{profiles.map((profile) => <SelectItem key={profile.value} value={profile.value} className="min-h-10 px-2.5">{profile.label}</SelectItem>)}</SelectContent>
              </Select>
            </Field>
            <Field>
              <FieldLabel>Save to</FieldLabel>
              {options.folders.length ? (
                <Select value={folder} onValueChange={(value) => { if (value) setFolder(value); }}>
                  <SelectTrigger aria-label="Save to" className="px-3.5 data-[size=default]:h-11"><SelectValue /></SelectTrigger>
                  <SelectContent alignItemWithTrigger={false}>{options.folders.map((path) => <SelectItem key={path} value={path} className="min-h-10 px-2.5">{path}</SelectItem>)}</SelectContent>
                </Select>
              ) : <FieldDescription>{name} has no root folder yet. Add one there under Settings, Media Management, then try again.</FieldDescription>}
            </Field>
          </>
        )}
      </FieldGroup>
      {error && <p role="alert" className="text-destructive">{error}</p>}
      <div className="grid gap-2">
        <Button type="submit" className="h-12 text-base" disabled={busy || (options !== null && !options.folders.length)}>{busy ? "Checking" : options ? "Save" : "Check connection"}</Button>
        {saved && <Button type="button" variant="ghost" className="h-11 text-[15px] text-muted-foreground" onClick={() => send<Connection[]>("remove").then(done, (reason) => setError(messageOf(reason)))}>Disconnect</Button>}
      </div>
    </form>
  );
}
