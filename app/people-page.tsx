"use client";

import { type FormEvent, useEffect, useState } from "react";
import { Menu } from "@base-ui/react/menu";
import { EllipsisIcon, UserPlusIcon } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Field, FieldDescription, FieldGroup, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Skeleton } from "@/components/ui/skeleton";
import { MIN_PASSWORD, type Role, type User, roles } from "@/lib/accounts";
import { ProfileAvatar } from "./account";
import { Group, PageHeading } from "./account-shell";
import { api, messageOf } from "./api";
import { useApp } from "./app-context";
import { inputClass } from "./auth-page";

function RoleSelect({ value, onChange, label, disabled }: { value: Role; onChange: (role: Role) => void; label: string; disabled?: boolean }) {
  return (
    <Select items={roles} value={value} disabled={disabled} onValueChange={(next) => { if (next) onChange(next as Role); }}>
      <SelectTrigger aria-label={label} className="min-w-34 px-3.5 data-[size=default]:h-10"><SelectValue /></SelectTrigger>
      <SelectContent alignItemWithTrigger={false} align="end" className="w-72">{roles.map((role) => <SelectItem key={role.value} value={role.value} className="px-2.5 py-2 pr-9"><span className="grid whitespace-normal"><span className="font-medium">{role.label}</span><span className="text-sm text-muted-foreground">{role.description}</span></span></SelectItem>)}</SelectContent>
    </Select>
  );
}

export function PeoplePage() {
  const user = useApp().profile;
  const [people, setPeople] = useState<User[] | null>(null);
  const [error, setError] = useState("");
  const [adding, setAdding] = useState(false);
  const [resetting, setResetting] = useState<User | null>(null);
  const [removing, setRemoving] = useState(0);
  const [note, setNote] = useState("");
  const run = async (path: string, method: string, body?: unknown) => {
    setError("");
    setNote("");
    try {
      setPeople(await api<User[]>(path, method, body));
    } catch (reason) {
      setError(messageOf(reason));
    }
  };
  useEffect(() => { run("/api/users", "GET"); }, []);

  return (
    <>
      <PageHeading title="People" description="Who can use this server, and what they can do."><Button className="h-10 px-4 text-[15px]" onClick={() => setAdding(true)}><UserPlusIcon />Add person</Button></PageHeading>
      {error && <p role="alert" className="text-destructive">{error}</p>}
      <p role="status" className="empty:hidden">{note}</p>
      {!people && !error && <Skeleton className="h-60 rounded-xl" />}
      {people && (
        <Group>
          <ul className="divide-y">
            {people.map((person) => (
              <li key={person.id} className="grid grid-cols-[auto_minmax(0,1fr)] items-center gap-x-4 gap-y-3 px-5 py-4 sm:px-5 md:grid-cols-[auto_minmax(0,1fr)_auto]">
                <ProfileAvatar profile={person} className="size-11" />
                <div className="min-w-0"><p className="truncate font-semibold">{person.name}{person.id === user.id && <span className="font-normal text-muted-foreground"> (you)</span>}</p><p className="truncate text-sm text-muted-foreground">{person.username}</p></div>
                <div className="col-start-2 flex flex-wrap items-center gap-2 md:col-start-auto">
                  {removing === person.id ? (
                    <>
                      <span className="text-sm text-muted-foreground">Deletes their requests and reviews.</span>
                      <Button variant="ghost" className="h-10 px-3" onClick={() => setRemoving(0)}>Cancel</Button>
                      <Button variant="destructive" className="h-10 px-3" onClick={() => { setRemoving(0); run(`/api/users/${person.id}`, "DELETE"); }}>Remove {person.name}</Button>
                    </>
                  ) : null}
                  <RoleSelect label={`Role for ${person.name}`} value={person.role} disabled={person.id === user.id} onChange={(role) => run(`/api/users/${person.id}`, "PATCH", { role })} />
                  {person.id !== user.id && (
                    <Menu.Root modal={false}>
                      <Menu.Trigger render={<Button variant="ghost" className="size-10" aria-label={`More for ${person.name}`} />}><EllipsisIcon /></Menu.Trigger>
                      <Menu.Portal><Menu.Positioner className="menuPosition" align="end" sideOffset={6}><Menu.Popup className="menu w-52!">
                        <Menu.Item className="menuItem" onClick={() => setResetting(person)}>Set new password</Menu.Item>
                        <Menu.Item className="menuItem danger" onClick={() => setRemoving(person.id)}>Remove</Menu.Item>
                      </Menu.Popup></Menu.Positioner></Menu.Portal>
                    </Menu.Root>
                  )}
                </div>
              </li>
            ))}
          </ul>
        </Group>
      )}
      <Dialog open={adding || resetting !== null} onOpenChange={(open) => { if (!open) { setAdding(false); setResetting(null); } }}>
        <DialogContent className="gap-5 p-6 text-base sm:max-w-md">
          {adding ? <PersonForm done={(next) => { setPeople(next); setAdding(false); }} />
            : resetting && <PersonForm person={resetting} done={(next) => { setPeople(next); setNote(`New password saved. ${resetting.name} has been signed out everywhere.`); setResetting(null); }} />}
        </DialogContent>
      </Dialog>
    </>
  );
}

function PersonForm({ person, done }: { person?: User; done: (people: User[]) => void }) {
  const [role, setRole] = useState<Role>("member");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const submit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setBusy(true);
    setError("");
    const form = Object.fromEntries(new FormData(event.currentTarget));
    try {
      done(await (person ? api<User[]>(`/api/users/${person.id}`, "PATCH", { password: form.password }) : api<User[]>("/api/users", "POST", { ...form, role })));
    } catch (reason) {
      setError(messageOf(reason));
      setBusy(false);
    }
  };
  return (
    <form onSubmit={submit} className="contents">
      <DialogHeader>
        <DialogTitle className="text-xl font-semibold">{person ? `New password for ${person.name}` : "Add a person"}</DialogTitle>
        <DialogDescription className="text-[15px]">{person ? "They’ll be signed out everywhere and need this to get back in." : "Give them this username and password. They can change the password in their profile."}</DialogDescription>
      </DialogHeader>
      <FieldGroup>
        {!person && (
          <>
            <Field><FieldLabel htmlFor="new-username">Username</FieldLabel><Input id="new-username" name="username" className={inputClass} required minLength={2} maxLength={32} autoComplete="off" autoCapitalize="none" spellCheck={false} /></Field>
            <Field><FieldLabel>Role</FieldLabel><RoleSelect label="Role" value={role} onChange={setRole} /><FieldDescription>{roles.find((item) => item.value === role)?.description}.</FieldDescription></Field>
          </>
        )}
        <Field><FieldLabel htmlFor="new-password">Password</FieldLabel><Input id="new-password" name="password" type="password" className={inputClass} required minLength={MIN_PASSWORD} maxLength={200} autoComplete="new-password" /><FieldDescription>At least {MIN_PASSWORD} characters.</FieldDescription></Field>
      </FieldGroup>
      {error && <p role="alert" className="text-destructive">{error}</p>}
      <Button type="submit" className="h-12 text-base" disabled={busy}>{person ? "Save password" : "Add person"}</Button>
    </form>
  );
}
