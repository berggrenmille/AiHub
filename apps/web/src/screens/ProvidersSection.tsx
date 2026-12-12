import { useCallback, useEffect, useId, useState, type FormEvent } from "react";
import type { ApiProviderStatus, ProviderTestResult } from "@aihub/shared";
import { ApiError, errorText, listProviders, removeProvider, setProvider, previewProvider, testProvider } from "../api.ts";
import { Button } from "../ui/Button.tsx";
import { EmptyState } from "../ui/EmptyState.tsx";
import { TextInput } from "../ui/Field.tsx";
import { cx } from "../ui/cx.ts";
import s from "./ProvidersSection.module.css";

// Settings › API keys: the model providers Kontor calls itself (GET /api/providers). A cloud provider
// takes a key, which goes to the daemon and is never sent back; a local server takes its address.
// Each can be tested with one small call.

export function ProvidersSection({ kind }: { kind?: "cloud" | "local" }) {
  const [storage, setStorage] = useState<string>();
  const [providers, setProviders] = useState<ApiProviderStatus[] | null>(null);
  const [failure, setFailure] = useState<{ text: string; unsupported: boolean } | null>(null);
  const load = useCallback(() => {
    listProviders().then(
      ({ providers, storage }) => {
        setStorage(storage);
        setProviders(providers);
        setFailure(null);
      },
      (error: unknown) => setFailure({ text: errorText(error), unsupported: error instanceof ApiError && error.unsupported }),
    );
  }, []);
  useEffect(load, [load]);

  const replace = (next: ApiProviderStatus) => setProviders((list) => (list ?? []).map((provider) => (provider.id === next.id ? next : provider)));
  const cloud = (providers ?? []).filter((provider) => provider.kind === "cloud");
  const local = (providers ?? []).filter((provider) => provider.kind === "local");

  return (
    <section className={s.section} aria-labelledby="keys-title">
      <h2 id="keys-title" className={s.title}>
        {kind === "local" ? "Use a local model" : "Connect a provider"}
      </h2>
      {storage && <p className={s.lead}>{storage === "none" ? "No system key store. Anyone who can read the vault can recover your keys." : `Vault key store · ${storage}.`} The OpenUI test makes one model call with sample text. Provider charges may apply.</p>}

      {failure &&
        (failure.unsupported ? (
          <EmptyState title="No API providers on this daemon." detail="It runs staff on Codex and Claude only, through their own sign-ins." />
        ) : (
          <p className={s.error} role="alert">
            Couldn't read the providers: {failure.text}{" "}
            <Button variant="quiet" size="s" onClick={load}>
              Try again
            </Button>
          </p>
        ))}
      {!failure && providers === null && <p className={s.muted}>Reading the providers…</p>}

      {kind !== "local" && cloud.length > 0 && (
        <>
          <h3 className={s.group}>Cloud</h3>
          <ul className={s.list}>
            {cloud.map((provider) => (
              <ProviderRow key={provider.id} provider={provider} onChange={replace} />
            ))}
          </ul>
        </>
      )}
      {kind !== "cloud" && local.length > 0 && (
        <>
          <h3 className={s.group}>On this computer</h3>
          <ul className={s.list}>
            {local.map((provider) => (
              <ProviderRow key={provider.id} provider={provider} onChange={replace} />
            ))}
          </ul>
        </>
      )}
    </section>
  );
}

function stateOf(provider: ApiProviderStatus): string {
  if (provider.kind === "local") return provider.configured ? `On, at ${provider.baseUrl ?? provider.defaultBaseUrl}` : "Off";
  if (provider.hasKey) return provider.baseUrl ? `Key saved, at ${provider.baseUrl}` : "Key saved";
  return provider.needsKey ? "No key" : "Not set up";
}

function ProviderRow({ provider, onChange }: { provider: ApiProviderStatus; onChange(next: ApiProviderStatus): void }) {
  const local = provider.kind === "local";
  const [key, setKey] = useState("");
  const [address, setAddress] = useState(provider.baseUrl ?? "");
  const [busy, setBusy] = useState<"save" | "remove" | "test" | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [test, setTest] = useState<ProviderTestResult | null>(null);
  const keyId = useId();
  const addressId = useId();
  useEffect(() => setAddress(provider.baseUrl ?? ""), [provider.baseUrl]);

  const run = (what: NonNullable<typeof busy>, work: () => Promise<void>) => {
    setBusy(what);
    setError(null);
    if (what !== "test") setTest(null);
    work().then(
      () => setBusy(null),
      (failure: unknown) => {
        setError(errorText(failure));
        setBusy(null);
      },
    );
  };

  const save = (event: FormEvent) => {
    event.preventDefault();
    if (!local && !key.trim()) return setError("Paste the key first.");
    const url = address.trim();
    if (local && url && !/^https?:\/\/\S+$/.test(url)) return setError("An address such as http://localhost:11434.");
    run("save", async () => {
      const body = local ? { baseUrl: url || null } : { apiKey: key.trim() };
      onChange(await setProvider(provider.id, body));
      setKey("");
    });
  };

  return (
    <li className={s.row}>
      <div className={s.head}>
        <b className={s.name}>{provider.name}</b>
        <span className={cx(s.state, provider.configured && s.on)}>{stateOf(provider)}</span>
      </div>
      <form className={s.form} onSubmit={save}>
        {local ? (
          <>
            <label htmlFor={addressId} className={s.label}>
              Address
            </label>
            <TextInput id={addressId} value={address} placeholder={provider.defaultBaseUrl} inputMode="url" spellCheck={false} onChange={(event) => setAddress(event.target.value)} />
          </>
        ) : (
          <>
            <label htmlFor={keyId} className={s.label}>
              {provider.hasKey ? "Replace the key" : "API key"}
            </label>
            <TextInput id={keyId} type="password" autoComplete="off" spellCheck={false} value={key} placeholder={provider.hasKey ? "Saved" : "Paste a key"} onChange={(event) => setKey(event.target.value)} />
          </>
        )}
        <div className={s.buttons}>
          <Button type="submit" variant="primary" size="s" disabled={busy !== null}>
            {busy === "save" ? "Saving…" : local ? (provider.configured ? "Save" : "Turn on") : "Save key"}
          </Button>
          <Button
            size="s"
            disabled={busy !== null || !provider.configured}
            onClick={() =>
              run("test", async () => {
                setTest(await testProvider(provider.id));
              })
            }
          >
            {busy === "test" ? "Testing…" : "Test"}
          </Button>
          {provider.configured && <Button size="s" disabled={busy !== null}
            onClick={() => run("test", async () => setTest(await previewProvider(provider.id)))}>Test OpenUI</Button>}
          {(provider.hasKey || (local && provider.configured)) && (
            <Button variant="quiet" size="s" disabled={busy !== null} onClick={() => run("remove", async () => onChange(await removeProvider(provider.id)))}>
              {busy === "remove" ? "Removing…" : local ? "Turn off" : "Remove key"}
            </Button>
          )}
        </div>
      </form>
      {!local && !provider.hasKey && provider.keyHint && <p className={s.muted}>{provider.keyHint}</p>}
      {test && (
        <p className={cx(s.result, test.ok ? s.ok : s.failed)} role="status">
          {test.ok ? "Works." : "Failed."} {test.detail}
        </p>
      )}
      {error && (
        <p className={s.error} role="alert">
          {error}
        </p>
      )}
    </li>
  );
}
