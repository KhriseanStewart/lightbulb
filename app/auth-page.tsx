"use client";
import { useBrand } from "./brand";

import { type FormEvent, useState } from "react";
import { Button } from "@/components/ui/button";
import { Field, FieldDescription, FieldGroup, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { MIN_PASSWORD } from "@/lib/accounts";
import { api, messageOf } from "./api";

export const inputClass = "h-11 px-3.5 text-base";

/** Signs in, or creates the first admin on a new server. */
export function AuthPage({ setup, next = "/" }: { setup: boolean; /** Where to go once signed in. */ next?: string }) {
  const { name: platformName } = useBrand();
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  const submit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const form = Object.fromEntries(new FormData(event.currentTarget));
    if (setup && form.password !== form.repeat) return setError("The two passwords don’t match.");
    setBusy(true);
    setError("");
    try {
      await api("/api/auth", "POST", { ...form, action: setup ? "setup" : "login" });
      window.location.assign(next);
    } catch (reason) {
      setError(messageOf(reason));
      setBusy(false);
    }
  };

  return (
    <main className="grid min-h-svh place-items-center p-6">
      <form onSubmit={submit} className="grid w-full max-w-sm gap-7">
        <div>
          <h1 className="text-4xl font-extrabold tracking-tight">{setup ? `Welcome to ${platformName}` : platformName}</h1>
          <p className="mt-3 text-muted-foreground">{setup ? "Create the admin account for this server. You can add other people afterwards." : "Sign in to continue."}</p>
        </div>
        <FieldGroup>
          <Field>
            <FieldLabel htmlFor="username">Username</FieldLabel>
            <Input id="username" name="username" className={inputClass} required minLength={2} maxLength={32} autoComplete="username" autoCapitalize="none" spellCheck={false} autoFocus />
          </Field>
          <Field>
            <FieldLabel htmlFor="password">Password</FieldLabel>
            <Input id="password" name="password" type="password" className={inputClass} required minLength={setup ? MIN_PASSWORD : undefined} maxLength={200} autoComplete={setup ? "new-password" : "current-password"} />
            {setup && <FieldDescription>At least {MIN_PASSWORD} characters.</FieldDescription>}
          </Field>
          {setup && (
            <Field>
              <FieldLabel htmlFor="repeat">Repeat password</FieldLabel>
              <Input id="repeat" name="repeat" type="password" className={inputClass} required maxLength={200} autoComplete="new-password" />
            </Field>
          )}
        </FieldGroup>
        {error && <p role="alert" className="text-destructive">{error}</p>}
        <Button type="submit" className="h-12 text-base" disabled={busy}>{busy ? "One moment" : setup ? "Create admin account" : "Sign in"}</Button>
      </form>
    </main>
  );
}
