const assert = require("node:assert/strict");
const { spawn } = require("node:child_process");
const test = require("node:test");
const { chromium } = require("playwright-core");
const path = require("node:path");

const origin = "http://127.0.0.1:5180";
const epochUtc = "2026-11-28T21:05:16.896192Z";
const clock = new Date("2026-11-29T19:00:00Z");
const iss = {
  noradId: 25544, name: "ISS (ZARYA)", designator: "1998-067A", epochUtc, meanMotion: 15.49647047,
  eccentricity: 0.0007434, inclination: 51.6313, raan: 205.0615, argumentOfPerigee: 75.453, meanAnomaly: 284.7282,
  bstar: 0.000093977, meanMotionDot: 0.00004847, meanMotionDdot: 0, periodMinutes: 92.9244,
  perigeeKm: 412.7, apogeeKm: 422.8, regime: "LEO"
};
const snapshot = { sourceUrl: "https://celestrak.org/", retrievedAtUtc: clock.toISOString(), status: "available" };

async function waitForVite() {
  for (let attempt = 0; attempt < 60; attempt++) {
    try {
      const response = await fetch(origin, { signal: AbortSignal.timeout(500) });
      if (response.ok) return;
    } catch { /* Vite is still starting. */ }
    await new Promise(resolve => setTimeout(resolve, 200));
  }
  throw new Error("Could not start local Vite test server on port 5180");
}

test("responsive navigation, source errors, catalog search, watchlist, localization and pass rules", { timeout: 360000 }, async () => {
  const server = spawn(process.execPath, ["node_modules/vite/bin/vite.js", "--host", "127.0.0.1", "--port", "5180", "--strictPort"], {
    env: { ...process.env, VITE_API_URL: origin }, stdio: "ignore", windowsHide: true
  });
  let browser;
  try {
    await waitForVite();
    browser = await chromium.launch({ executablePath: process.env.NEAREARTH_BROWSER_PATH || undefined,
      args: ["--use-angle=swiftshader", "--enable-unsafe-swiftshader"] });
    const page = await browser.newPage({ viewport: { width: 375, height: 812 } });
    const errors = [];
    let submittedKp;
    let submittedScale;
    let submittedSpeed;
    let submittedDays;
    let plannedIds;
    let sceneSize;
    let jplLookups = 0;
    let auroraAvailable=false;
    let asteroidPreviewStatus = "available";
    let asteroidPreviewRequests = 0;
    let mockSubscription;
    let scheduledEmailPass;
    let remoteTests = [];
    const applicationKey = Buffer.concat([Buffer.from([4]), Buffer.alloc(64, 7)]).toString("base64url");
    page.on("pageerror", error => errors.push(error.message));
    await page.clock.setFixedTime(clock);
    await page.addInitScript(() => {
      localStorage.setItem("nearearth-watchlist", '["2000433"]');
      localStorage.setItem("nearearth-last-sync", "2026-11-29T19:00:00Z");
      let browserPush = null;
      if ("PushManager" in window) {
        Object.defineProperty(PushManager.prototype, "getSubscription", { configurable: true, value: async () => browserPush });
        Object.defineProperty(PushManager.prototype, "subscribe", { configurable: true, value: async options => {
          browserPush = {
            options: { applicationServerKey: options.applicationServerKey.buffer },
            toJSON: () => ({ endpoint: "https://fcm.googleapis.com/fcm/send/mock", keys: { p256dh: "mock-key", auth: "mock-auth" } }),
            unsubscribe: async () => { browserPush = null; return true; },
          };
          return browserPush;
        } });
      }
      if ("Notification" in window) Object.defineProperty(Notification, "requestPermission", { configurable: true, value: async () => "granted" });
    });
    await page.route("**/api/**", route => {
      const url = new URL(route.request().url());
      if (url.pathname === "/api/alerts/preview" && route.request().method() === "POST") {
        const settings = route.request().postDataJSON();
        assert.equal(settings.email, "");
        asteroidPreviewRequests++;
        const date = "2026-11-29";
        return route.fulfill({ json: {
          sources: { "NASA NeoWs": asteroidPreviewStatus },
          alerts: [{ alertId: "2000433_" + date + "_LargeObject", ruleType: 2, objectId: "2000433", objectName: "433 Eros",
            closeApproachDate: date, reasonEn: "Estimated diameter is at least 300 meters.", reasonPl: "Szacowana średnica wynosi co najmniej 300 metrów.",
            severity: "Medium", createdAtUtc: clock.toISOString() }]
        } });
      }
      if (url.pathname === "/api/archive/asteroids") return route.fulfill({ json: {
        startDate: url.searchParams.get("startDate"), endDate: url.searchParams.get("endDate"), total: 0, items: [],
        syncWindows: [{ startDate: "2026-11-29", endDate: "2026-12-05", retrievedAtUtc: clock.toISOString(), recordCount: 0 }],
      } });
      if (url.pathname === "/api/dashboard") return route.fulfill({ json: {
        startDate: "2026-11-29", endDate: "2026-12-05", lastSyncedAtUtc: clock.toISOString(),
        objects: [{ id: "2000433", name: "433 Eros", closeApproachDate: "2026-11-29",
          closeApproachEpochMs: clock.getTime() - 60000, missDistanceLunar: 12,
          velocityKilometersPerSecond: 15, diameterAverageMeters: 1000, orbitingBody: "Earth",
          isPotentiallyHazardous: false }],
      } });
      if (url.pathname === "/api/satellites/25545") return route.fulfill({ json: { ...snapshot, data: {...iss,noradId:25545,name:"Test satellite B",meanAnomaly:iss.meanAnomaly+4} } });
      if (url.pathname === "/api/satellites/25544") return route.fulfill({ json: { ...snapshot, data: iss } });
      if (url.pathname === "/api/neos/2000433") return route.fulfill({json:{id:"2000433",name:"433 Eros",orbital_data:{semi_major_axis:"1.458",eccentricity:"0.223",inclination:"10.8",ascending_node_longitude:"304",perihelion_argument:"178",mean_anomaly:"120",epoch_osculation:"2461200.5",orbital_period:"643"}}});
      if (url.pathname === "/api/satellites/search") {
        return route.fulfill({ json: { groupsSearched: ["active", "stations"], items: [
          { noradId: 25544, name: "ISS (ZARYA)", group: "stations", regime: "LEO", status: "available" },
        ] } });
      }
      if (url.pathname === "/api/satellites") {
        if (url.searchParams.get("sceneSize")) {
          sceneSize = url.searchParams.get("sceneSize");
          const sceneItems = Array.from({ length: 240 }, (_, i) => ({ ...iss, noradId: 25544 + i,
            name: "Tracked object " + i, meanAnomaly: (iss.meanAnomaly + i * 1.5) % 360 }));
          return route.fulfill({ json: { ...snapshot, items: sceneItems.slice(0, 1), sceneItems, total: 240,
            page: 1, size: 200, distribution: { LEO: 240 }, inclination: { "40–60": 240 }, altitude: { "<500": 240 },
            density: Array.from({ length: 5 }, (_, i) => Array.from({ length: 9 }, (_, j) => i === 0 && j === 2 ? 240 : 0)) } });
        }
        if (url.searchParams.has("noradIds")) plannedIds = url.searchParams.get("noradIds");
        const empty = url.searchParams.get("q") && url.searchParams.get("q") !== "25544";
        return route.fulfill({ json: { ...snapshot, items: empty ? [] : [iss], total: empty ? 0 : 1,
          page: 1, size: 25, distribution: { LEO: 1 }, inclination: { "40–60": 1 }, altitude: { "<500": 1 } } });
      }
      if (url.pathname === "/api/alerts/channels/capabilities") return route.fulfill({ json: { pushPublicKey: applicationKey, smsConfigured: true } });
      if ((url.pathname === "/api/alerts/subscriptions" && route.request().method() === "POST") ||
          (url.pathname === "/api/alerts/subscriptions/test-email-subscription" && route.request().method() === "PUT")) {
        const settings = route.request().postDataJSON();
        submittedKp = settings.minimumKp;
        submittedScale = settings.minimumRadioBlackout;
        submittedSpeed = settings.alertMinimumVelocityKmS;
        submittedDays = settings.alertUpcomingWithinDays;
        mockSubscription = { id: "test-email-subscription", passReminders: [], ...mockSubscription, settings, enabled: url.searchParams.get("enabled") !== "false", checkIntervalMinutes: 15 };
        return route.fulfill({ json: mockSubscription });
      }
      if (url.pathname === "/api/alerts/subscriptions/test-email-subscription/channels/push") {
        if (route.request().method() === "PUT") {
          assert.equal(route.request().postDataJSON().applicationServerKey, applicationKey);
          mockSubscription.pushEnabled = true;
        } else mockSubscription.pushEnabled = false;
        return route.fulfill({ status: 204 });
      }
      if (url.pathname === "/api/alerts/subscriptions/test-email-subscription/channels/sms/verify") {
        assert.deepEqual(route.request().postDataJSON(), { phoneNumber: "+15551234567", consent: true });
        mockSubscription.smsVerificationPending = true;
        return route.fulfill({ json: { status: "pending" } });
      }
      if (url.pathname === "/api/alerts/subscriptions/test-email-subscription/channels/sms/confirm") {
        assert.equal(route.request().postDataJSON().code, "123456");
        mockSubscription.smsVerificationPending = false;
        mockSubscription.smsEnabled = true;
        mockSubscription.smsPhoneMasked = "••••4567";
        return route.fulfill({ status: 204 });
      }
      if (url.pathname === "/api/alerts/subscriptions/test-email-subscription/channels/sms" && route.request().method() === "DELETE") {
        mockSubscription.smsEnabled = false;
        mockSubscription.smsPhoneMasked = null;
        return route.fulfill({ status: 204 });
      }
      if (/\/channels\/(push|sms)\/test$/.test(url.pathname)) {
        const channel = url.pathname.includes("/push/") ? "push" : "sms";
        remoteTests.push(channel);
        mockSubscription.channelHistory = [{ channel, status: "accepted", atUtc: clock.toISOString(), alertCount: 0, message: "Accepted by provider" }, ...(mockSubscription.channelHistory ?? [])];
        return route.fulfill({ json: { status: "accepted", message: "Accepted by provider" } });
      }
      if (url.pathname === "/api/alerts/subscriptions/test-email-subscription" && route.request().method() === "GET") return route.fulfill({ json: mockSubscription });
      if (url.pathname === "/api/alerts/subscriptions/test-email-subscription/history") return route.fulfill({ json: [] });
      if (url.pathname === "/api/alerts/subscriptions/test-email-subscription/passes" && route.request().method() === "POST") {
        const request = route.request().postDataJSON();
        assert.deepEqual(Object.keys(request).sort(), ["name", "noradId", "riseAtUtc"]);
        assert.ok(Date.parse(request.riseAtUtc) > clock.getTime());
        scheduledEmailPass = { ...request, id: "test-pass", status: "pending", nextAttemptAtUtc: new Date(Date.parse(request.riseAtUtc) - 30 * 60000).toISOString() };
        mockSubscription.passReminders = [scheduledEmailPass];
        return route.fulfill({ json: scheduledEmailPass });
      }
      if (url.pathname === "/api/alerts/subscriptions/test-email-subscription/passes/test-pass" && route.request().method() === "DELETE") {
        scheduledEmailPass.status = "cancelled";
        return route.fulfill({ status: 204 });
      }
      if (url.pathname === "/api/space-weather/wind" || url.pathname === "/api/space-weather/magnetic") return route.fulfill({json:{...snapshot,sourceUrl:"https://services.swpc.noaa.gov/json/rtsw/",data:Array.from({length:36},(_,index)=>({time_tag:new Date(clock.getTime()-index*600000).toISOString(),active:true,overall_quality:0,proton_speed:420+index,proton_density:3+index/10,proton_temperature:100000+index*100,bt:5+index/10,bz_gsm:index%2===0?2:-2}))}});
      if (url.pathname === "/api/space-weather/kp") return route.fulfill({json:{...snapshot,data:[{time_tag:clock.toISOString(),Kp:3}]}});
      if (url.pathname === "/api/space-weather/aurora"&&auroraAvailable) return route.fulfill({json:{...snapshot,data:{"Observation Time":clock.toISOString(),"Forecast Time":clock.toISOString(),coordinates:[[21,52,42],[359,77,70],[0,90,20],[180,-70,50]]}}});
      if (["/api/space-weather/flares","/api/space-weather/cmes","/api/space-weather/particles","/api/space-weather/arrivals"].includes(url.pathname)){
        const cmeId="2026-11-29T10:00:00-CME-001";
        const data=url.pathname.endsWith("flares")?Array.from({length:7},(_,i)=>({flrID:"FLR-"+i,beginTime:new Date(clock.getTime()-i*60000).toISOString(),classType:"M1.2",peakTime:clock.toISOString(),sourceLocation:"N10W20"})):
          url.pathname.endsWith("cmes")?[{activityID:cmeId,startTime:"2026-11-29T10:00:00Z",cmeAnalyses:[{isMostAccurate:true,speed:650,longitude:10,latitude:20,halfAngle:30,type:"C"}]}]:
          url.pathname.endsWith("arrivals")?[{simulationID:1,modelCompletionTime:"2026-11-29T11:00:00Z",estimatedShockArrivalTime:"2026-11-30T12:00:00Z",cmeIDs:[{activityID:cmeId}]},{simulationID:2,modelCompletionTime:"2026-11-28T11:00:00Z",estimatedShockArrivalTime:"2026-11-29T12:00:00Z",cmeIDs:[{activityID:cmeId}]},{simulationID:3,modelCompletionTime:"2026-11-29T11:00:00Z",isEarthGB:false,isEarthMinorImpact:false}]:[];
        return route.fulfill({json:{...snapshot,sourceUrl:"https://ccmc.gsfc.nasa.gov/DONKI-API/get/",windowStartUtc:"2026-11-22",windowEndUtc:"2026-11-29",data}});
      }
      if (url.pathname === "/api/space-weather/kp-archive") {
        return route.fulfill({ json: { ...snapshot, sourceUrl: "https://kp.gfz.de/en/data", data: [
          { time_tag: "2026-10-31T09:00:00Z", Kp: 5.33 },
          { time_tag: "2026-11-01T00:00:00Z", Kp: 3 },
        ] } });
      }
      if (url.pathname === "/api/neos/search") {
        jplLookups++;
        const eros = url.searchParams.get("q") === "Eros";
        return route.fulfill({ json: { ...snapshot, sourceUrl: "https://ssd-api.jpl.nasa.gov/doc/sbdb.html", data: [{
          name: eros ? "433 Eros" : "99942 Apophis", designation: eros ? "433" : "99942",
          spkId: eros ? "20000433" : "20099942", potentiallyHazardous: !eros, orbitClass: eros ? "Amor" : "Aten",
          epochJdTdb: 2461200.5, eccentricity: eros ? 0.223 : 0.191, inclinationDeg: eros ? 10.8 : 3.34,
          semiMajorAxisAu: eros ? 1.46 : 0.922,
        }] } });
      }
      if (url.pathname === "/api/neos/close-approaches") return route.fulfill({ json: {
        ...snapshot, sourceUrl: "https://ssd-api.jpl.nasa.gov/doc/cad.html",
        data: { startDate: "2026-10-30", endDate: "2026-12-29", total: 1, items: [{
          designation: "2026 AB", name: "(2026 AB)", orbitId: "5", julianDateTdb: 2461374,
          calendarDateTdb: "2026-Nov-29 12:00", distanceAu: 0.01, minimumDistanceAu: 0.009,
          maximumDistanceAu: 0.011, relativeVelocityKmS: 15.5, diameterKm: null,
        }] },
      } });
      return route.fulfill({ status: 503, json: { status: "unavailable" } });
    });

    await page.goto(origin + "/#/asteroids/catalog");
    await page.getByRole("heading", { name: "Asteroid database lookup" }).waitFor();
    await page.getByRole("button", { name: "Notifications" }).click();
    await page.getByRole("link", { name: "Large diameter object" }).waitFor();
    await page.getByRole("button", { name: "Mark read", exact: true }).click();
    await page.getByRole("link", { name: "Open notification center" }).click();
    await page.getByRole("heading", { name: "Notification center" }).waitFor();
    const storedNotices = () => page.evaluate(() => JSON.parse(localStorage.getItem("nearearth-monitoring-alerts")).notices);
    assert.equal((await storedNotices()).filter(notice => notice.category === "asteroid").length, 1);
    await page.getByRole("button", { name: "Check now" }).click();
    await page.waitForFunction(() => JSON.parse(localStorage.getItem("nearearth-monitoring-alerts")).asteroidMonitor.status === "available");
    assert.equal((await storedNotices()).find(notice => notice.category === "asteroid").read, true);
    asteroidPreviewStatus = "stale";
    await page.getByRole("button", { name: "Check now" }).click();
    await page.getByText("Stale archived data", { exact: true }).waitFor();
    assert.equal((await storedNotices()).filter(notice => notice.category === "asteroid").length, 1);
    assert.ok(asteroidPreviewRequests >= 3);
    asteroidPreviewStatus = "available";
    await page.goto(origin + "/#/asteroids/catalog");
    await page.getByRole("heading", { name: "Asteroid database lookup" }).waitFor();
    assert.ok(await page.locator("footer").evaluate(node => node.getBoundingClientRect().bottom >= innerHeight - 1));
    await page.setViewportSize({ width: 1440, height: 900 });
    assert.ok(await page.locator("footer").evaluate(node => Math.abs(node.getBoundingClientRect().bottom - innerHeight) <= 1));
    await page.goto(origin + "/#/");
    const orbitHeading = page.getByRole("heading", { name: /Orbital visualization/ });
    const monitoringHeading = page.getByRole("heading", { name: "Asteroid monitoring" });
    await orbitHeading.waitFor();
    await monitoringHeading.waitFor();
    assert.ok((await monitoringHeading.boundingBox()).y < (await orbitHeading.boundingBox()).y);
    await page.getByRole("heading",{name:"Space timeline"}).waitFor();
    await page.getByRole("heading",{name:"What can you observe?"}).waitFor();
    const orbitCard=page.locator(".overview-card").filter({has:orbitHeading});
    assert.equal(await orbitCard.getByRole("button",{name:"Asteroids",exact:true}).getAttribute("aria-pressed"),"true");
    await orbitCard.getByLabel("Select asteroid").selectOption("2000433");
    await orbitCard.getByRole("link",{name:"Open asteroid explorer"}).waitFor();
    assert.match(await orbitCard.getByRole("link",{name:"Open asteroid explorer"}).getAttribute("href"),/focus=2000433/);
    await orbitCard.getByRole("button",{name:"Satellites",exact:true}).click();
    const compactExplorer=orbitCard.locator(".satellite-explorer");
    const compactCanvas=compactExplorer.locator('canvas[aria-label="Earth orbit visualization"]');
    await compactCanvas.scrollIntoViewIfNeeded();
    await compactExplorer.getByText("Rendered markers 240 / 240",{exact:false}).waitFor();
    assert.equal(await compactExplorer.getByLabel("CelesTrak group").inputValue(),"overview");
    await compactExplorer.getByLabel("Search orbital objects").fill("25544");
    await compactExplorer.getByRole("button",{name:"Search",exact:true}).click();
    await compactExplorer.locator(".explorer-results button").first().click();
    await compactExplorer.getByRole("button",{name:"Pause",exact:true}).click();
    await compactExplorer.getByRole("button",{name:"Follow object",exact:true}).click();
    await compactCanvas.evaluate(canvas=>canvas.dataset.qaIdentity="same-canvas");
    await compactExplorer.getByRole("button",{name:"Fullscreen",exact:true}).click();
    await compactExplorer.getByRole("button",{name:"Split View",exact:true}).waitFor();
    await compactExplorer.getByRole("button",{name:"Split View",exact:true}).click();
    await compactExplorer.getByRole("img",{name:"Predicted and past ground track"}).waitFor();
    assert.equal(await compactCanvas.getAttribute("data-qa-identity"),"same-canvas");
    assert.equal(await compactExplorer.getByRole("button",{name:"Stop following"}).getAttribute("aria-pressed"),"true");
    await compactExplorer.getByRole("button",{name:"Exit fullscreen",exact:true}).click();
    await compactExplorer.getByRole("button",{name:"Play",exact:true}).waitFor();
    assert.equal(await compactCanvas.getAttribute("data-qa-identity"),"same-canvas");
    assert.match(await compactExplorer.getByRole("link",{name:"Open satellite explorer"}).getAttribute("href"),/id=25544/);
    if(process.env.NEAREARTH_QA_DIR)await compactCanvas.screenshot({path:path.join(process.env.NEAREARTH_QA_DIR,"compact-satellite.png")});
    await orbitCard.getByRole("button",{name:"Asteroids",exact:true}).click();
    await orbitCard.getByLabel("Select asteroid").waitFor();
    await page.setViewportSize({ width: 375, height: 812 });

    await page.goto(origin + "/#/satellites/catalog");
    await page.getByRole("heading", { name: "Satellite catalog" }).waitFor();
    await page.getByRole("link", { name: "ISS (ZARYA)" }).waitFor();
    assert.equal(await page.locator("header time").isVisible(), false);
    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth > innerWidth), false);
    await page.getByRole("textbox", { name: "Name or NORAD ID" }).fill("unmatched");
    await page.getByRole("button", { name: "Search", exact: true }).click();
    await page.getByText("No objects on this page.").waitFor();
    assert.match(page.url(), /q=unmatched/);
    await page.goBack();
    await page.getByRole("link", { name: "ISS (ZARYA)" }).waitFor();

    const search = page.getByRole("combobox", { name: "Search objects, pages and terms" });
    await search.fill("25544");
    await page.getByRole("option", { name: /^ISS/ }).first().waitFor();
    await page.getByText("CelesTrak groups searched · 2").waitFor();
    await search.press("ArrowDown");
    await search.press("Enter");
    await page.getByRole("heading", { name: /^ISS/, level: 1 }).waitFor();
    await page.getByRole("button", { name: "Add to watchlist" }).click();
    await page.reload();
    await page.getByRole("button", { name: "Remove from watchlist" }).waitFor();
    assert.equal(await page.evaluate(() => localStorage.getItem("nearearth-watchlist")), '["2000433"]');
    await page.goto(origin + "/#/watchlist/asteroids");
    await page.getByText("Past flyby", { exact: true }).waitFor();
    assert.equal(await page.getByRole("heading", { name: "433 Eros" }).isVisible(), true);

    await page.goto(origin + "/#/satellites/object/25544?group=stations");
    await page.getByRole("link", { name: "Plan a pass" }).click();
    await page.getByRole("button", { name: "Calculate" }).click();
    await page.getByRole("button", { name: "Set in-app reminder" }).first().click();
    await page.getByRole("button", { name: "Reminder set" }).waitFor();
    await page.getByRole("switch",{name:"Advanced NORAD input"}).click();
    await page.getByRole("textbox", { name: "NORAD IDs (comma-separated)" }).fill("25544,999999999");
    await page.getByRole("button", { name: "Calculate" }).click();
    await page.getByText(/IDs missing from the selected group.*999999999/).waitFor();
    await page.locator(".pass-card").getByRole("heading",{name:"ISS (ZARYA)"}).first().waitFor();
    await page.locator(".pass-card").getByText("NORAD 25544",{exact:true}).first().waitFor();
    assert.equal(plannedIds, "25544,999999999");
    await page.locator(".pass-card").getByRole("button",{name:"Sky trajectory"}).first().click();
    await page.getByRole("img",{name:"Polar sky plot of the predicted pass"}).waitFor();
    await page.getByRole("button",{name:"Ground track",exact:true}).click();
    await page.getByRole("img",{name:"Predicted and past ground track"}).waitFor();
    if(process.env.NEAREARTH_QA_DIR){await page.setViewportSize({width:1440,height:900});await page.evaluate(()=>scrollTo(0,0));await page.screenshot({path:path.join(process.env.NEAREARTH_QA_DIR,"pass-planner.png")});await page.setViewportSize({width:375,height:812});}
    await page.goto(origin + "/#/alerts/rules");
    await page.getByRole("heading", { name: "In-app rules" }).waitFor();
    await page.getByRole("spinbutton", { name: "Minimum estimated Kp" }).fill("5");
    await page.getByRole("button", { name: "Save rule" }).click();
    await page.reload();
    assert.equal(await page.getByRole("spinbutton", { name: "Minimum estimated Kp" }).inputValue(), "5");
    await page.getByRole("button", { name: "Cancel", exact: true }).first().waitFor();

    await page.getByLabel("Kp threshold for scheduled notifications").fill("6.33");
    await page.getByLabel("Radio blackouts (R)").selectOption("3");
    await page.getByLabel("Alert minimum speed (km/s)").fill("15");
    await page.getByLabel("Alert for approach within days").fill("3");
    await page.getByRole("button", { name: "Save alert rules" }).click();
    await page.goto(origin + "/#/alerts/subscriptions");
    await page.getByRole("button", { name: "Enable Web Push" }).click();
    await page.getByRole("button", { name: "Test Web Push" }).waitFor();
    assert.equal(mockSubscription.settings.emailEnabled, false);
    assert.equal(mockSubscription.settings.email, "");
    assert.equal(mockSubscription.pushEnabled, true);
    await page.getByRole("button", { name: "Test Web Push" }).click();
    await page.getByRole("heading", { name: "Web Push and SMS history" }).waitFor();
    await page.getByRole("button", { name: "Disable Web Push" }).click();
    await page.getByRole("button", { name: "Enable Web Push" }).waitFor();
    await page.getByLabel("Phone number (international format)").fill("+15551234567");
    await page.getByRole("checkbox", { name: /I agree to receive NearEarth alerts/ }).check();
    await page.getByRole("button", { name: "Send verification code" }).click();
    await page.getByLabel("Verification code").fill("123456");
    await page.getByRole("button", { name: "Verify phone and enable SMS" }).click();
    await page.getByText("••••4567", { exact: true }).waitFor();
    await page.getByRole("button", { name: "Test SMS" }).click();
    await page.getByRole("button", { name: "Disable SMS" }).click();
    await page.getByRole("button", { name: "Send verification code" }).waitFor();
    assert.deepEqual(remoteTests, ["push", "sms"]);
    await page.getByRole("button", { name: "Email channel" }).click();
    await page.getByLabel("Recipient email address").fill("viewer@example.org");
    await page.getByRole("button", { name: "Save rule changes" }).waitFor();
    await page.getByRole("button", { name: "Save rule changes" }).click();
    await page.getByText(/Saved recipient: viewer@example.org/).waitFor();
    assert.equal(mockSubscription.settings.emailEnabled, true);
    assert.equal(submittedKp, 6.33);
    assert.equal(submittedScale, 3);
    assert.equal(submittedSpeed, 15);
    assert.equal(submittedDays, 3);

    await page.goto(origin + "/#/satellites/passes?id=25544&group=stations");
    await page.getByRole("button", { name: "Calculate" }).click();
    await page.getByRole("button", { name: "Schedule email reminder" }).first().click();
    await page.getByRole("button", { name: "Email scheduled" }).waitFor();
    assert.equal(scheduledEmailPass.noradId, 25544);
    await page.getByRole("link", { name: "Manage subscriptions" }).click();
    await page.getByRole("button", { name: "Cancel server reminder" }).click();
    await page.getByText("Cancelled", { exact: true }).first().waitFor();
    assert.equal(scheduledEmailPass.status, "cancelled");

    await page.goto(origin + "/#/space-weather/geomagnetic");
    await page.getByRole("heading", { name: "Definitive Kp archive" }).waitFor();
    await page.getByLabel("Days through latest archived date").selectOption("30");
    await page.getByText(/1 \/ 2 three-hour intervals at Kp ≥ 5/).waitFor();
    const chart = page.locator(".space-chart-plot").first();
    await chart.waitFor();
    assert.equal(await chart.evaluate(element => getComputedStyle(element).animationName), "chart-reveal");
    await page.emulateMedia({ reducedMotion: "reduce" });
    assert.equal(await chart.evaluate(element => getComputedStyle(element).animationName), "none");
    await page.emulateMedia({ reducedMotion: "no-preference" });
    if (process.env.NEAREARTH_QA_DIR) {
      await page.setViewportSize({ width: 1440, height: 900 });
      await chart.locator("..").screenshot({ path: path.join(process.env.NEAREARTH_QA_DIR, "chart.png"), animations: "disabled" });
      await page.setViewportSize({ width: 375, height: 812 });
    }
    await page.getByRole("link", { name: /GFZ Helmholtz Centre/ }).waitFor();
    await search.fill("Eros");
    const jplLookup = page.getByRole("option", { name: /Look up in JPL SBDB/ });
    await jplLookup.waitFor();
    assert.equal(jplLookups, 0);
    await jplLookup.click();
    await page.getByRole("heading", { name: "433 Eros" }).waitFor();
    assert.match(await page.getByRole("link", { name: "Open details in JPL" }).getAttribute("href"), /sstr=433$/);
    await page.getByRole("button", { name: "Add to comparison" }).click();
    await page.getByRole("searchbox", { name: "Name, designation or number" }).fill("Apophis");
    await page.getByRole("button", { name: "Search JPL" }).click();
    await page.getByRole("heading", { name: "99942 Apophis" }).waitFor();
    await page.getByRole("button", { name: "Add to comparison" }).click();
    await page.getByRole("heading", { name: "433 Eros", level: 3 }).waitFor();
    await page.getByRole("heading", { name: "99942 Apophis", level: 3 }).waitFor();
    assert.equal(jplLookups, 2);
    await page.goto(origin + "/#/asteroids/close-approaches");
    await page.getByRole("heading", { name: "JPL close approaches" }).waitFor();
    await page.getByRole("link", { name: "(2026 AB)" }).waitFor();
    await page.getByLabel("Object", { exact: true }).fill("missing");
    await page.getByText("No matching encounters.").waitFor();
    await page.goto(origin + "/#/asteroids/archive");
    await page.getByRole("heading", { name: "Local asteroid archive" }).waitFor();
    await page.getByText("No stored encounters in this window.").waitFor();
    await page.getByText("2026-11-29 – 2026-12-05").waitFor();
    await page.goto(origin + "/#/satellites/debris");
    await page.getByRole("heading", { name: "Orbital concentration map" }).waitFor();
    assert.equal(sceneSize, "2000");
    await page.locator('canvas[aria-label="Earth orbit visualization"]').scrollIntoViewIfNeeded();
    await page.getByText("Rendered markers 240 / 240", { exact: false }).waitFor({ timeout: 15000 });
    await page.locator('canvas[aria-label="Earth orbit visualization"]').hover();
    await page.mouse.wheel(0, 2000);
    await page.getByText(/Rendered markers (120|60|30) \/ 240/).waitFor({ timeout: 15000 });
    const darkCanvas = page.locator('canvas[aria-label="Earth orbit visualization"]');
    assert.equal(await darkCanvas.evaluate(canvas => getComputedStyle(canvas.parentElement).backgroundColor), "rgb(2, 4, 10)");
    if (process.env.NEAREARTH_QA_DIR) {
      await page.setViewportSize({ width: 1440, height: 900 });
      await page.getByRole("button", { name: "Reset camera" }).click();
      await darkCanvas.screenshot({ path: path.join(process.env.NEAREARTH_QA_DIR, "earth-orbit.png") });
      await page.setViewportSize({ width: 375, height: 812 });
    }
    await page.goto(origin+"/#/satellites/tracker?group=stations&id=25544");
    const explorer=page.locator(".satellite-explorer");
    await explorer.locator('canvas[aria-label="Earth orbit visualization"]').waitFor();
    await explorer.getByRole("button",{name:"Pause",exact:true}).click();
    await explorer.getByRole("button",{name:"Follow object",exact:true}).click();
    assert.equal(await explorer.getByRole("button",{name:"Stop following"}).getAttribute("aria-pressed"),"true");
    await explorer.getByRole("button",{name:"Isolate",exact:true}).click();
    await explorer.locator('canvas[aria-label="Earth orbit visualization"]').scrollIntoViewIfNeeded();
    await explorer.getByText(/Rendered markers 1 \/ /).waitFor();
    await explorer.getByRole("button",{name:"Layers",exact:true}).click();
    const atmosphere=explorer.getByRole("switch",{name:"Atmosphere",exact:true});
    await atmosphere.click();assert.equal(await atmosphere.isChecked(),false);
    await explorer.getByRole("button",{name:"Layers",exact:true}).click();
    await explorer.getByRole("button",{name:"Fullscreen",exact:true}).click();
    await page.waitForFunction(()=>document.fullscreenElement?.classList.contains("satellite-explorer"));
    await explorer.getByRole("button",{name:"Exit fullscreen",exact:true}).click();
    await page.waitForFunction(()=>!document.fullscreenElement);
    assert.equal(await explorer.getByRole("button",{name:"Stop following"}).getAttribute("aria-pressed"),"true");
    await explorer.getByRole("button",{name:"Split View",exact:true}).click();
    await explorer.getByRole("img",{name:"Predicted and past ground track"}).waitFor();
    await explorer.getByRole("button",{name:"Unwatch",exact:true}).click();
    await explorer.getByRole("button",{name:"Watch",exact:true}).click();
    assert.ok(await explorer.getByRole("button",{name:"Unwatch",exact:true}).isVisible());
    await explorer.getByRole("button",{name:"Unwatch",exact:true}).click();
    await page.goto(origin + "/#/education/satellites");
    await page.getByRole("heading", { name: "Space debris" }).waitFor();
    const illustration = page.locator('[data-illustration-id="topic-debris"] svg');
    await illustration.scrollIntoViewIfNeeded();
    assert.equal(await page.locator(".education-topic-card svg[role=img]").count(), 17);
    assert.equal(await illustration.getAttribute("role"), "img");
    assert.equal(await page.locator(".education-schematic").count(),0);
    await page.getByRole("heading",{name:"Satellite anatomy"}).waitFor();
    await page.locator(".sat-hotspot").nth(1).locator("circle").click();
    await page.getByRole("heading",{name:"Communication antennas",exact:true}).waitFor();
    await page.getByRole("button",{name:"Navigation",exact:true}).click();
    assert.equal(await page.locator('[data-illustration-id^="mission-"]').count(),2);
    await page.getByRole("button",{name:"All",exact:true}).click();
    await page.getByRole("heading",{name:"Official learning sources"}).waitFor();
    if (process.env.NEAREARTH_QA_DIR) {
      await page.setViewportSize({ width: 1440, height: 900 });
      await page.evaluate(() => window.scrollTo(0, 0));
      await page.screenshot({ path: path.join(process.env.NEAREARTH_QA_DIR, "education-satellites.png") });
      await page.setViewportSize({ width: 375, height: 812 });
    }
    await page.goto(origin + "/#/education");
    await page.getByRole("button", { name: "Solar System", exact: true }).click();
    await page.locator('[data-illustration-id="solarSystem-sun"]').waitFor();
    assert.equal(await page.locator(".education-topic-card svg[role=img]").count(), 13);
    if (process.env.NEAREARTH_QA_DIR) {
      await page.setViewportSize({ width: 1440, height: 900 });
      await page.evaluate(() => window.scrollTo(0, 0));
      await page.screenshot({ path: path.join(process.env.NEAREARTH_QA_DIR, "education-planets.png") });
      await page.setViewportSize({ width: 375, height: 812 });
    }
    for (const [name, count] of [["Basics", 4], ["Risk & alerts", 4], ["Measurements", 12], ["Asteroids", 12], ["Space objects", 13]]) {
      await page.getByRole("button", { name, exact: true }).click();
      assert.equal(await page.locator(".education-topic-card svg[role=img]").count(), count);
      assert.equal(await page.locator(".education-topic-card img").count(), 0);
    }
    await page.goto(origin + "/#/education/space-weather");
    const flareFrame = page.locator('[data-illustration-id="topic-flare"]');
    await flareFrame.scrollIntoViewIfNeeded();
    await flareFrame.focus();
    await page.waitForFunction(() => document.querySelector('[data-illustration-id="topic-flare"]')?.dataset.visible === "true");
    const pulse = flareFrame.locator(".edu-pulse");
    assert.equal(await pulse.evaluate(node => getComputedStyle(node).animationPlayState), "running");
    await page.emulateMedia({ reducedMotion: "reduce" });
    assert.equal(await pulse.evaluate(node => getComputedStyle(node).animationName), "none");
    await page.emulateMedia({ reducedMotion: "no-preference" });
    assert.equal(await page.locator(".education-topic-card svg[role=img]").count(), 8);
    await page.goto(origin + "/#/education/orbits");
    await page.locator('[data-illustration-id="topic-regimes"]').waitFor();
    assert.equal(await page.locator(".education-topic-card svg[role=img]").count(), 4);
    await page.goto(origin + "/#/education/glossary");
    await page.locator('[data-illustration-id="topic-neo"]').waitFor();
    assert.equal(await page.locator(".education-topic-card svg[role=img]").count(), 18);
    const definitionIds = await page.locator(".education-illustration defs [id]").evaluateAll(nodes => nodes.map(node => node.id));
    assert.equal(new Set(definitionIds).size, definitionIds.length);
    await page.goto(origin + "/#/education/lab");
    await page.getByRole("heading", { name: "Orbital laboratory" }).waitFor();
    const lab = page.locator(".lab-shell");
    await lab.locator("canvas").waitFor();
    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth > innerWidth), false);
    await page.getByLabel("Educational preset").selectOption("geo");
    await lab.getByText("35,786", { exact: false }).first().waitFor();
    await page.getByRole("button", { name: "2D", exact: true }).click();
    assert.equal(await page.getByRole("button", { name: "2D", exact: true }).getAttribute("aria-pressed"), "true");
    await page.getByRole("button", { name: "Top", exact: true }).click();
    await page.getByRole("button", { name: "3D", exact: true }).click();
    for (const label of ["Reference orbit", "Earth rotation", "Spatial grid", "Orbital labels", "Velocity vector", "Trajectory trail"]) {
      const toggle = page.getByRole("switch", { name: label, exact: true });
      const original = await toggle.isChecked();
      await toggle.click();
      assert.equal(await toggle.isChecked(), !original);
    }
    await page.getByRole("button", { name: "Restore defaults" }).click();
    const perigee = page.getByRole("slider", { name: /^Perigee/ });
    await perigee.focus();
    await perigee.press("ArrowRight");
    assert.equal(await perigee.inputValue(), "401");
    await page.getByRole("button", { name: "Restore defaults" }).click();
    await page.getByLabel("Playback speed").selectOption("100");
    await page.getByRole("button", { name: "Play", exact: true }).click();
    await page.waitForFunction(() => Number(document.querySelector('.lab-playback input[type="range"]').value) > 0);
    await page.getByRole("button", { name: "Pause", exact: true }).click();
    await page.getByRole("button", { name: "Restart", exact: true }).click();
    assert.equal(await page.getByRole("slider", { name: "Simulation timeline" }).inputValue(), "0");
    await page.getByRole("button", { name: "Reset camera" }).click();
    await page.getByRole("button", { name: "Fullscreen", exact: true }).click();
    await page.waitForFunction(() => document.fullscreenElement?.classList.contains("lab-shell"));
    await page.getByRole("button", { name: "Exit fullscreen" }).click();
    await page.waitForFunction(() => !document.fullscreenElement);
    if (process.env.NEAREARTH_QA_DIR) {
      await page.setViewportSize({ width: 1440, height: 900 });
      await page.evaluate(() => window.scrollTo(0, 0));
      await page.screenshot({ path: path.join(process.env.NEAREARTH_QA_DIR, "orbital-lab.png") });
      await page.setViewportSize({ width: 375, height: 812 });
    }
    await page.goto(origin + "/#/space-weather/solar");
    await page.getByRole("heading",{name:"Solar Activity",exact:true}).waitFor();
    await page.locator(".solar-wind-charts .space-chart-plot").first().waitFor();
    await page.locator(".solar-magnetic-charts .space-chart-plot").first().waitFor();
    assert.equal(await page.locator(".solar-wind-charts .space-chart-plot").count(),3);
    assert.equal(await page.locator(".solar-magnetic-charts .space-chart-plot").count(),2);
    await page.getByRole("button",{name:"24 h",exact:true}).click();
    await page.getByText(/Partial coverage/).first().waitFor();
    await page.getByRole("button",{name:"Expand Solar wind speed"}).click();
    await page.getByRole("dialog").waitFor();
    await page.getByRole("button",{name:"Close chart"}).click();
    await page.locator(".solar-event-table").waitFor();
    await page.getByRole("button",{name:"CME",exact:true}).click();
    await page.locator(".solar-event-table").getByRole("button",{name:"Details"}).click();
    await page.locator(".solar-detail-panel").getByText("30 °",{exact:true}).waitFor();
    await page.getByRole("button",{name:/Archived model predictions/}).click();
    await page.locator(".solar-model-group").first().waitFor();
    assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth>innerWidth),false);
    if(process.env.NEAREARTH_QA_DIR){await page.setViewportSize({width:1440,height:900});await page.evaluate(()=>scrollTo(0,0));await page.screenshot({path:path.join(process.env.NEAREARTH_QA_DIR,"solar-activity.png")});await page.setViewportSize({width:375,height:812});}
    await page.goto(origin + "/#/space-weather/atmosphere");
    await page.getByRole("heading",{name:"Atmospheric Drag Simulator"}).waitFor();
    await page.getByLabel("Educational presets").selectOption("3u");
    await page.getByRole("img",{name:"Drag acceleration vs altitude (km)"}).waitFor();
    if(process.env.NEAREARTH_QA_DIR){await page.setViewportSize({width:1440,height:900});await page.evaluate(()=>scrollTo(0,0));await page.screenshot({path:path.join(process.env.NEAREARTH_QA_DIR,"atmospheric-drag.png")});await page.setViewportSize({width:375,height:812});}
    await page.goto(origin + "/#/satellites/conjunctions");
    await page.getByRole("heading",{name:"Orbital Conjunction Analyzer"}).waitFor();
    await page.getByLabel(/Second NORAD ID/).fill("25545");
    await page.getByRole("button",{name:"Compare",exact:true}).click();
    await page.getByRole("heading",{name:"Separation profile"}).waitFor({timeout:30000});
    await page.getByRole("button",{name:"Go to TCA"}).click();
    const conjunctionPlot=page.getByRole("img",{name:"Geometric separation (UTC)"});
    await conjunctionPlot.scrollIntoViewIfNeeded();
    const simulationClock=page.locator(".satellite-explorer .explorer-timeline time");
    await simulationClock.waitFor();
    const originalTime=await simulationClock.innerText();
    const plotBounds=await conjunctionPlot.locator(".recharts-cartesian-grid").boundingBox();
    assert.ok(plotBounds);
    await page.mouse.click(plotBounds.x+plotBounds.width*.23,plotBounds.y+plotBounds.height*.45);
    await page.waitForFunction(time=>document.querySelector(".satellite-explorer .explorer-timeline time")?.textContent!==time,originalTime);
    await page.getByRole("button",{name:/Follow B/}).click();
    await page.locator('canvas[aria-label="Earth orbit visualization"]').waitFor();
    if(process.env.NEAREARTH_QA_DIR){await page.setViewportSize({width:1440,height:900});await page.locator(".satellite-explorer").scrollIntoViewIfNeeded();await page.locator(".satellite-explorer").screenshot({path:path.join(process.env.NEAREARTH_QA_DIR,"conjunction.png")});await page.setViewportSize({width:375,height:812});}
    auroraAvailable=true;
    await page.goto(origin + "/#/space-weather/aurora");
    await page.getByText("42 / 100",{exact:true}).waitFor();
    await page.getByRole("button",{name:"Northern hemisphere",exact:true}).click();
    assert.equal(await page.getByRole("button",{name:"Northern hemisphere",exact:true}).getAttribute("aria-pressed"),"true");
    if(process.env.NEAREARTH_QA_DIR){await page.setViewportSize({width:1440,height:900});await page.evaluate(()=>scrollTo(0,0));await page.screenshot({path:path.join(process.env.NEAREARTH_QA_DIR,"aurora.png")});await page.setViewportSize({width:375,height:812});}
    auroraAvailable=false;
    await page.reload();
    await page.getByText("The data source is currently unavailable.").waitFor();
    await page.getByRole("button", { name: "Switch to Polish" }).click();
    await page.getByText("Źródło danych jest obecnie niedostępne.").waitFor();
    await page.reload();
    await page.getByRole("navigation", { name: "Nawigacja główna" }).waitFor();
    assert.deepEqual(errors, []);
  } finally {
    if (browser) await browser.close();
    server.kill();
  }
});
