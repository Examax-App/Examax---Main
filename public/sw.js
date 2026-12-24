/*
 * Examax's service worker, for Web Push only (round E3). Registered by the dashboard with scope /dashboard/ when the
 * student turns push on (lib/dashboard/push.ts); it caches nothing and handles no fetch. A subscription the browser
 * replaces is subscribed again and kept on the server (pushsubscriptionchange).
 *
 * A push's payload is { title, body, url } (lib/notify/push.server.ts): never a name or an e-mail address. A click opens
 * the URL, inside /dashboard only, focusing an open Examax tab when there is one.
 */

self.addEventListener("install", () => self.skipWaiting());
self.addEventListener("activate", (event) => event.waitUntil(self.clients.claim()));

self.addEventListener("push", (event) => {
  let data = {};
  try {
    data = event.data ? event.data.json() : {};
  } catch {
    data = {};
  }
  const title = typeof data.title === "string" && data.title ? data.title.slice(0, 120) : "Examax";
  const body = typeof data.body === "string" ? data.body.slice(0, 200) : "";
  const url = typeof data.url === "string" && /^\/dashboard(\/|$|\?)/.test(data.url) ? data.url : "/dashboard";
  // No `icon` and no `image` (2 Dec 2026): on a desktop they show as a picture beside the text. The sender's icon on the
  // left is the browser's, or Examax's own once installed as an app. `badge` is Android's status-bar glyph: the official
  // mark in white on transparent.
  event.waitUntil(self.registration.showNotification(title, { body, badge: "/notification-badge.png", data: { url }, lang: "pl" }));
});

// The browser replaced or dropped this subscription (Chrome rotates them; P2, 9 Dec 2026): subscribe again with the same
// VAPID key and keep the new one on the server. If this fails, the dashboard's load check (lib/dashboard/push.ts healPush)
// catches it the next time Examax opens.
self.addEventListener("pushsubscriptionchange", (event) => {
  const key = event.oldSubscription && event.oldSubscription.options ? event.oldSubscription.options.applicationServerKey : null;
  const next = event.newSubscription ? Promise.resolve(event.newSubscription) : key ? self.registration.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: key }) : Promise.reject(new Error("no key"));
  event.waitUntil(
    next
      .then((subscription) => {
        const json = subscription.toJSON();
        return fetch("/api/notify/subscribe", { method: "POST", credentials: "include", headers: { "content-type": "application/json" }, body: JSON.stringify({ endpoint: json.endpoint, keys: json.keys }) });
      })
      .catch(() => undefined),
  );
});

self.addEventListener("notificationclick", (event) => {
  event.notification.close();
  const url = new URL(event.notification.data && event.notification.data.url ? event.notification.data.url : "/dashboard", self.location.origin).href;
  event.waitUntil(
    self.clients.matchAll({ type: "window", includeUncontrolled: true }).then((windows) => {
      const open = windows.find((client) => client.url.startsWith(self.location.origin + "/dashboard"));
      if (open) return open.navigate(url).then((client) => (client || open).focus());
      return self.clients.openWindow(url);
    }),
  );
});
