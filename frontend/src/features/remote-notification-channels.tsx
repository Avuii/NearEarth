import { useEffect, useState } from "react";
import { BellRing, MessageSquare, ShieldCheck } from "lucide-react";
import { Card } from "../components/ui/card";
import { Button } from "../components/ui/button";
import { Input } from "../components/ui/input";
import { Badge } from "../components/ui/badge";
import type { Language } from "../lib/i18n";
import { confirmSmsVerification, disableRemoteChannel, getChannelCapabilities, registerBrowserPush,
  requestSmsVerification, testRemoteChannel, type AlertSubscription, type ChannelCapabilities,
  type ChannelDelivery, type ChannelSendResult, type RemoteChannel } from "../services/nearEarthApi";
import { tr } from "./shared";

function fromBase64Url(value: string) {
  const padded = value.replace(/-/g, "+").replace(/_/g, "/").padEnd(Math.ceil(value.length / 4) * 4, "=");
  return Uint8Array.from(atob(padded), character => character.charCodeAt(0));
}

function browserSupportsPush() {
  return window.isSecureContext && "serviceWorker" in navigator && "PushManager" in window && "Notification" in window;
}

function deliveryLabel(result: ChannelSendResult, lang: Language) {
  const t = (en: string, pl: string) => tr(lang, en, pl);
  const labels: Record<string, string> = {
    accepted: t("Accepted by provider", "Zaakceptowano przez dostawcę"),
    failed: t("Request failed", "Nieudane żądanie"),
    unknown: t("Acceptance unconfirmed", "Niepotwierdzone przekazanie"),
    expired: t("Subscription expired", "Subskrypcja wygasła"),
    "opted-out": t("Recipient opted out", "Odbiorca zrezygnował"),
  };
  return labels[result.status] ?? result.status;
}

export function RemoteChannelHistory({ lang, items }: { lang: Language; items: ChannelDelivery[] }) {
  const t = (en: string, pl: string) => tr(lang, en, pl);
  const [filter, setFilter] = useState<RemoteChannel | "all">("all");
  const [page, setPage] = useState(1);
  const filtered = items.filter(item => filter === "all" || item.channel === filter);
  const pages = Math.max(1, Math.ceil(filtered.length / 10));
  const currentPage = Math.min(page, pages);
  return <Card className="solar-panel"><h3 className="font-semibold">{t("Web Push and SMS history", "Historia Web Push i SMS")}</h3>
    <div className="explorer-tabs">{(["all", "push", "sms"] as const).map(value => <button key={value} aria-pressed={value === filter} onClick={() => {setFilter(value);setPage(1);}}>{value === "all" ? t("All channels", "Wszystkie kanały") : value === "push" ? "Web Push" : "SMS"}</button>)}</div>
    {filtered.length === 0 && <p className="solar-empty">{t("No remote channel delivery records.", "Brak historii wysyłek tymi kanałami.")}</p>}
    {filtered.slice((currentPage - 1) * 10, currentPage * 10).map((item, index) => <div className="notification-row" key={`${item.channel}:${item.atUtc}:${index}`}><div className="flex-1 min-w-0"><p className="font-medium">{item.channel === "push" ? "Web Push" : "SMS"} · {item.alertCount || t("Test", "Test")}</p><p className="text-xs text-muted-foreground">{new Date(item.atUtc).toLocaleString(lang)}</p></div><Badge variant={item.status === "accepted" ? "success" : "outline"}>{deliveryLabel(item, lang)}</Badge></div>)}
    {pages > 1 && <div className="flex justify-end items-center gap-2"><Button size="sm" variant="outline" disabled={currentPage === 1} onClick={() => setPage(currentPage - 1)}>←</Button><span>{currentPage}/{pages}</span><Button size="sm" variant="outline" disabled={currentPage === pages} onClick={() => setPage(currentPage + 1)}>→</Button></div>}
  </Card>;
}

export function RemoteNotificationChannels({ lang, subscription, ensureSubscription, refreshSubscription, disabled }: {
  lang: Language;
  subscription: AlertSubscription | null;
  ensureSubscription: () => Promise<AlertSubscription>;
  refreshSubscription: (id: string) => Promise<void>;
  disabled?: boolean;
}) {
  const t = (en: string, pl: string) => tr(lang, en, pl);
  const [capabilities, setCapabilities] = useState<ChannelCapabilities | null>(null);
  const [unavailable, setUnavailable] = useState(false);
  const [hasBrowserSubscription, setHasBrowserSubscription] = useState(false);
  const [permission, setPermission] = useState<NotificationPermission | null>(() => browserSupportsPush() ? Notification.permission : null);
  const [busy, setBusy] = useState<RemoteChannel | null>(null);
  const [feedback, setFeedback] = useState<{ channel: RemoteChannel; success: boolean; message: string }>();
  const [phone, setPhone] = useState("");
  const [consent, setConsent] = useState(false);
  const [code, setCode] = useState("");
  const [verificationPending, setVerificationPending] = useState(false);

  useEffect(() => {
    let active = true;
    getChannelCapabilities().then(result => { if (active) setCapabilities(result); }).catch(() => { if (active) setUnavailable(true); });
    if (browserSupportsPush()) void navigator.serviceWorker.getRegistration("/").then(registration => registration?.pushManager.getSubscription())
      .then(result => { if (active) setHasBrowserSubscription(Boolean(result)); }).catch(() => {});
    return () => { active = false; };
  }, []);

  async function perform(channel: RemoteChannel, action: () => Promise<string>) {
    setBusy(channel);
    setFeedback(undefined);
    try { setFeedback({ channel, success: true, message: await action() }); }
    catch (error) {
      setFeedback({ channel, success: false, message: lang === "en" && error instanceof Error ? error.message :
        t("Could not complete the request. Please check the channel configuration and try again.", "Nie udało się wykonać operacji. Sprawdź konfigurację kanału i spróbuj ponownie.") });
    } finally { setBusy(null); }
  }

  function enablePush() {
    void perform("push", async () => {
      if (!capabilities?.pushPublicKey || !browserSupportsPush()) throw new Error("Web Push is unavailable");
      const requested = await Notification.requestPermission();
      setPermission(requested);
      if (requested !== "granted") throw new Error("Notification permission was not granted");
      await navigator.serviceWorker.register("/push-worker.js", { scope: "/" });
      const worker = await navigator.serviceWorker.ready;
      const key = fromBase64Url(capabilities.pushPublicKey);
      let browserSubscription = await worker.pushManager.getSubscription();
      const previousKey = browserSubscription?.options.applicationServerKey;
      if (browserSubscription && (!previousKey || !new Uint8Array(previousKey).every((byte, index) => byte === key[index]) || previousKey.byteLength !== key.length)) {
        await browserSubscription.unsubscribe();
        browserSubscription = null;
      }
      const created = !browserSubscription;
      browserSubscription ??= await worker.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: key });
      let registered = false;
      try {
        const json = browserSubscription.toJSON();
        if (!json.endpoint || !json.keys?.p256dh || !json.keys.auth) throw new Error("Browser did not return subscription keys");
        const saved = await ensureSubscription();
        await registerBrowserPush(saved.id, { endpoint: json.endpoint, p256dh: json.keys.p256dh,
          auth: json.keys.auth, applicationServerKey: capabilities.pushPublicKey });
        registered = true;
        setHasBrowserSubscription(true);
        await refreshSubscription(saved.id);
      } catch (error) {
        if (created && !registered) await browserSubscription.unsubscribe().catch(() => false);
        throw error;
      }
      return t("Web Push connected.", "Połączono Web Push.");
    });
  }

  function disableChannel(channel: RemoteChannel) {
    if (!subscription) return;
    void perform(channel, async () => {
      await disableRemoteChannel(subscription.id, channel);
      if (channel === "push" && browserSupportsPush()) {
        const worker = await navigator.serviceWorker.getRegistration("/");
        const registration = await worker?.pushManager.getSubscription();
        await registration?.unsubscribe();
        setHasBrowserSubscription(false);
      }
      if (channel === "sms") { setVerificationPending(false); setCode(""); setPhone(""); setConsent(false); }
      await refreshSubscription(subscription.id);
      return t("Channel disabled.", "Kanał wyłączony.");
    });
  }

  function startVerification() {
    void perform("sms", async () => {
      const saved = await ensureSubscription();
      await requestSmsVerification(saved.id, phone.trim(), consent);
      setVerificationPending(true);
      setCode("");
      await refreshSubscription(saved.id);
      return t("Verification requested. Enter the SMS code.", "Zlecono wysłanie kodu. Wpisz kod otrzymany w SMS.");
    });
  }

  function verifyCode() {
    if (!subscription) return;
    void perform("sms", async () => {
      await confirmSmsVerification(subscription.id, code.trim());
      setVerificationPending(false); setCode(""); setPhone(""); setConsent(false);
      await refreshSubscription(subscription.id);
      return t("Phone number verified and SMS enabled.", "Numer zweryfikowany, SMS włączone.");
    });
  }

  function testChannel(channel: RemoteChannel) {
    if (!subscription) return;
    void perform(channel, async () => {
      const result = await testRemoteChannel(subscription.id, channel);
      await refreshSubscription(subscription.id);
      if (result.status !== "accepted") throw new Error(deliveryLabel(result, lang));
      return deliveryLabel(result, lang);
    });
  }

  const locked = Boolean(busy || disabled);
  const pushReady = Boolean(capabilities?.pushPublicKey && browserSupportsPush() && permission !== "denied");
  const pending = verificationPending || subscription?.smsVerificationPending;

  return <section className="space-y-3" aria-label={t("Remote notification channels", "Zdalne kanały powiadomień")}>
    {unavailable && <p role="alert" className="text-sm text-amber-300">{t("Could not load notification channel availability.", "Nie udało się pobrać dostępności kanałów.")}</p>}
    <div className="grid gap-3 lg:grid-cols-2">
      <Card className="solar-panel">
        <div className="flex flex-wrap items-center justify-between gap-2"><h3 className="flex items-center gap-2 font-semibold"><BellRing className="size-4 text-cyan-300"/>Web Push</h3>
          <Badge variant={subscription?.pushEnabled && hasBrowserSubscription ? "success" : "outline"}>{subscription?.pushEnabled ? hasBrowserSubscription ? t("Connected", "Połączony") : t("Reconnect browser", "Połącz przeglądarkę") : t("Disabled", "Wyłączony")}</Badge></div>
        <p className="text-sm text-muted-foreground">{t("Server alerts can reach this browser even after closing the NearEarth tab.", "Alerty serwerowe mogą dotrzeć do tej przeglądarki również po zamknięciu karty NearEarth.")}</p>
        {!browserSupportsPush() && <p className="text-xs text-amber-300">{t("Requires a compatible browser on HTTPS or localhost.", "Wymaga zgodnej przeglądarki i HTTPS lub localhost.")}</p>}
        {permission === "denied" && <p className="text-xs text-amber-300">{t("Permission blocked in browser settings.", "Zgoda zablokowana w ustawieniach przeglądarki.")}</p>}
        {capabilities && !capabilities.pushPublicKey && <p className="text-xs text-amber-300">{t("VAPID configuration unavailable.", "Konfiguracja VAPID jest niedostępna.")}</p>}
        <div className="flex flex-wrap gap-2">
          {(!subscription?.pushEnabled || !hasBrowserSubscription) && <Button disabled={locked || !pushReady} onClick={enablePush}>{t("Enable Web Push", "Włącz Web Push")}</Button>}
          {subscription?.pushEnabled && <><Button variant="outline" disabled={locked || !hasBrowserSubscription} onClick={() => testChannel("push")}>{t("Test Web Push", "Testuj Web Push")}</Button><Button variant="outline" disabled={locked} onClick={() => disableChannel("push")}>{t("Disable Web Push", "Wyłącz Web Push")}</Button></>}
        </div>
      </Card>
      <Card className="solar-panel">
        <div className="flex flex-wrap items-center justify-between gap-2"><h3 className="flex items-center gap-2 font-semibold"><MessageSquare className="size-4 text-cyan-300"/>SMS · Twilio</h3>
          <Badge variant={subscription?.smsEnabled ? "success" : "outline"}>{subscription?.smsEnabled ? t("Verified", "Zweryfikowany") : t("Disabled", "Wyłączony")}</Badge></div>
        {capabilities && !capabilities.smsConfigured && <p className="text-sm text-amber-300">{t("Twilio Messaging and Verify must be configured on the server.", "Skonfiguruj Twilio Messaging i Verify na serwerze.")}</p>}
        {subscription?.smsEnabled && <p className="flex items-center gap-2 text-sm"><ShieldCheck className="size-4 text-green-300"/>{subscription.smsPhoneMasked}</p>}
        {(!subscription?.smsEnabled || pending) && <>
          <label className="grid gap-1 text-sm">{t("Phone number (international format)", "Numer telefonu (format międzynarodowy)")}<Input type="tel" autoComplete="tel" placeholder="+48…" value={phone} onChange={event => setPhone(event.target.value)} disabled={locked || !capabilities?.smsConfigured}/></label>
          <label className="flex items-start gap-2 text-xs text-muted-foreground"><input type="checkbox" checked={consent} onChange={event => setConsent(event.target.checked)} disabled={locked || !capabilities?.smsConfigured}/>{t("I agree to receive NearEarth alerts by SMS on this number. I can disable SMS at any time.", "Wyrażam zgodę na alerty NearEarth przez SMS na podany numer. Mogę wyłączyć SMS w dowolnym momencie.")}</label>
          <Button variant="outline" disabled={locked || !capabilities?.smsConfigured || !consent || !/^\+[1-9][0-9]{7,14}$/.test(phone.trim())} onClick={startVerification}>{t("Send verification code", "Wyślij kod weryfikacyjny")}</Button>
          {pending && <div className="grid gap-2"><label className="grid gap-1 text-sm">{t("Verification code", "Kod weryfikacyjny")}<Input inputMode="numeric" autoComplete="one-time-code" maxLength={10} value={code} onChange={event => setCode(event.target.value)}/></label><Button disabled={locked || !/^[0-9]{4,10}$/.test(code.trim())} onClick={verifyCode}>{t("Verify phone and enable SMS", "Zweryfikuj numer i włącz SMS")}</Button></div>}
        </>}
        <div className="flex flex-wrap gap-2">
          {subscription?.smsEnabled && <Button variant="outline" disabled={locked || !capabilities?.smsConfigured} onClick={() => testChannel("sms")}>{t("Test SMS", "Testuj SMS")}</Button>}
          {(subscription?.smsEnabled || pending) && <Button variant="outline" disabled={locked} onClick={() => disableChannel("sms")}>{t("Disable SMS", "Wyłącz SMS")}</Button>}
        </div>
      </Card>
    </div>
    {subscription && !subscription.enabled && <p className="text-xs text-amber-300">{t("Server monitoring is paused. Enable the shared schedule below to receive automatic alerts.", "Monitoring serwerowy jest wstrzymany. Włącz poniżej harmonogram, aby otrzymywać automatyczne alerty.")}</p>}
    {feedback && <p role={feedback.success ? "status" : "alert"} className={feedback.success ? "text-sm text-cyan-300" : "text-sm text-amber-300"}>{feedback.message}</p>}
    {Boolean(subscription?.channelHistory?.length) && <RemoteChannelHistory lang={lang} items={subscription?.channelHistory ?? []}/>} 
  </section>;
}
