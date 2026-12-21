const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const test = require("node:test");
const vm = require("node:vm");

const source = fs.readFileSync(path.join(__dirname, "../public/push-worker.js"), "utf8");

function worker(clients = []) {
  const events = new Map();
  const notifications = [];
  const opened = [];
  const self = {
    location: { origin: "https://nearearth.example" },
    addEventListener: (name, handler) => events.set(name, handler),
    registration: { showNotification: async (title, options) => notifications.push({ title, options }) },
    clients: { matchAll: async () => clients, openWindow: async url => opened.push(url) },
  };
  vm.runInNewContext(source, { self, URL });
  async function dispatch(name, event) {
    let task;
    events.get(name)({ ...event, waitUntil: promise => { task = promise; } });
    await task;
  }
  return { dispatch, notifications, opened };
}

test("worker displays a push notification without an open app and fixes navigation to NearEarth", async () => {
  const instance = worker();
  await instance.dispatch("push", { data: { json: () => ({ title: "NearEarth", body: "Satellite pass", tag: "pass-123", url: "https://untrusted.example" }) } });
  assert.equal(instance.notifications[0].title, "NearEarth");
  assert.equal(instance.notifications[0].options.body, "Satellite pass");
  assert.equal(instance.notifications[0].options.tag, "pass-123");
  assert.equal(instance.notifications[0].options.data.url, "/#/alerts");
  let closed = false;
  await instance.dispatch("notificationclick", { notification: { close: () => { closed = true; } } });
  assert.equal(closed, true);
  assert.deepEqual(instance.opened, ["https://nearearth.example/#/alerts"]);
});

test("worker focuses an existing NearEarth window and handles malformed push data", async () => {
  const visited = [];
  const client = { url: "https://nearearth.example/#/satellites", navigate: async url => visited.push(url), focus: async () => visited.push("focus") };
  const instance = worker([client]);
  await instance.dispatch("push", { data: { json: () => { throw new Error("Invalid JSON"); } } });
  assert.equal(instance.notifications[0].title, "NearEarth");
  await instance.dispatch("notificationclick", { notification: { close() {} } });
  assert.deepEqual(visited, ["https://nearearth.example/#/alerts", "focus"]);
  assert.equal(instance.opened.length, 0);
});
