# NearEarth 2.0 development roadmap

## Baseline audit

- The full application lives in `frontend` and `backend/NearEarth.Api`. The separate `demo` is the existing static GitHub Pages showcase.
- React kept main navigation and asteroid details in component state. Global search loaded one NASA dashboard window, then searched the cached results and bilingual glossary locally. The watchlist used the browser's `nearearth-watchlist` key.
- ASP.NET Core controllers delegate to NASA NeoWs, dashboard, alert evaluation and notification services. NASA uses in-memory caching. The scheduled alert worker reads file-backed subscriptions and notification history in ignored `App_Data`.
- The asteroid dashboard already has an interactive Three.js solar system. Statistics used static demonstration data and a synthetic risk series.
- TS5107 did not reproduce. The API model files are tracked and the existing ignore exception also permits new files. The frontend fallback API URL used HTTPS port 7218 whereas the default launch profile and example use HTTP port 5272. CORS allows the documented local Vite origins.
- Baseline frontend and demo builds passed. All 5 frontend sync tests and 28 backend tests passed. The frontend has no runnable lint script. The backend solution omits the test project, so tests must be invoked directly. NuGet audit could not reach the registry in the baseline environment.
- Existing edits to the root README were present before this work. The Trello product roadmap was consulted read-only.

## Implementation decisions

- Keep the current ASP.NET monolith, React frontend, Three.js asset set and asteroid features.
- Use CelesTrak GP CSV, written as OMM-compatible fields for propagation. Follow the source's minimum two-hour refresh interval. Keep source retrieval time distinct from orbital epoch.
- Introduce new feeds behind the backend and retain the last successful response for explicitly labelled stale display.
- Continue using local browser storage for personal watchlist selections and the existing backend subscription files for email alerts. Revisit a database when account-backed persistence or historical retention is needed.

## Implementation status

| Phase | Delivered | Remaining |
| --- | --- | --- |
| 0 · Audit | Baseline repository, input configuration, NASA sync, build and test checks. Aligned the default API origin with the HTTP launch profile and protected NASA query credentials from HTTP-client logs. | The pre-existing root README working-tree edits contain conflict markers. Those edits are preserved. Existing ESLint configuration has no executable script or installed tooling. |
| 1 · Navigation | Seven bilingual modules, contextual links, hash routes, direct asteroid and satellite details, a two-asteroid JPL catalog comparison, URL filters, and active indicators. | Broader localization of legacy Three.js controls. |
| 2 · Mission overview | Source-linked NASA flybys, CelesTrak active-group counts and regimes, ISS estimate, example Warsaw pass, NOAA scale/Kp/wind/aurora summaries, recent bulletin and watched-object count. Solar System and Earth Orbit switch in place. | Full multi-source sync history and user-specific observation summaries. |
| 3 · Catalog | GP CSV, large NORAD IDs, element validation, bounded pages, sorting, name/ID filters, source groups, regime filters, and optional joined SATCAT metadata. | Historical element retrieval and searches through groups not yet loaded. |
| 4–6 · Orbit and ISS | SGP4, WGS84 geodetic data, TEME vectors, altitude/speed profiles, day/night Earth, batched markers, up to 2,000 scene elements with camera-dependent detail, layer and time controls, ground tracks, watch action, and links to pass planning. | Finer track overlays and larger scene coverage. |
| 7 · Weather | NOAA R/S/G observations and forecasts, Kp history/forecast, real-time solar wind and magnetic series, official bulletins, OVATION map with a local grid lookup, DONKI solar events and predicted Earth arrival products, and definitive GFZ Kp history. | Wider historical retention and archived forecast verification remain. |
| 8 · Observation | Location coordinates or opt-in geolocation, UTC window, individual planning, batch selection by exact IDs and configurable group samples up to 32 objects in a Web Worker, elevation threshold, rise/peak/set, azimuth/range, ground track, optical estimate, date tabs, in-app reminders. | Forecasts combining measured cloud or local horizon data. |
| 9 · Debris | GPZ-Plus and fragmentation group catalogs, source-backed active/inactive/payload/debris/rocket classification filters, full filtered perigee/inclination concentration map, histograms and orbit view with LOD. | Wider catalogs and historical density trends. Catalog coverage is limited to public sets. |
| 10 · Conjunctions | Two-object on-demand screening, threshold, element epochs, relative speed, approximate minimum and dual trajectory display. | Higher-fidelity verification and uncertainty products would require other data sources. |
| 11 · Atmosphere | 1976 standard thermosphere density chart and adjustable instantaneous drag from supplied physical assumptions. | Geographic and time-dependent density with real solar and geomagnetic drivers. |
| 12 · Watchlist | Legacy asteroid IDs, independently namespaced satellite/ISS records, notes, filtering, object links, and last-edit timestamps. | Weather-event watch items and account sync. |
| 13 · Alerts | Existing asteroid subscription, rules and delivery history. Browser-local Kp and pass alerts, read state, history and deduplication. Official NOAA bulletin view, scheduled Kp email opt-in, and email history filtering. | Server-side satellite rules and additional weather triggers beyond scheduled Kp. |
| 14 · Search | Grouped pages, NASA feed asteroids, explicit JPL lookup outside the feed, searched CelesTrak groups already cached, NORAD IDs, ISS, DONKI events, glossary and keyboard controls. | Search coverage across CelesTrak groups that have never been loaded. |
| 15 · Statistics | NASA window and PHA filters; real encounter, distance, diameter, and speed distributions; NASA and satellite JSON export; SATCAT and weather charts; SQLite asteroid archive and synchronization history. | Wider cross-product archives and export. |
| 16–17 · Simulation and education | Bilingual terms and articles, searchable glossary, interactive 3D orbital laboratory with two-body telemetry, 2D and top views, presets, playback, circular comparison charts, a simplified asteroid flyby exercise, and a linked drag calculator. | Additional celestial bodies, launch calendars, and time-integrated drag. |
| 18 · Infrastructure | Configurable request-driven refresh, coalesced in-memory cache, stale recovery, per-IP limits, liveness endpoint, structured upstream failure logs, and last-success snapshots that survive restart. | Long-term history and scheduled ingestion remain subject to source policy. |

## Verification and configuration

The API and UI use the existing application directories. React Router and satellite.js are runtime dependencies. Playwright Core is a test-only dependency. Vite was upgraded to address the dependency audit and the full frontend now has a lockfile. EF Core SQLite migrations run at backend startup. See [installation and testing](../frontend/README.md) and [configuration, endpoints and scientific limitations](MONITORING.md).

The local full-app default is HTTP port 5272. If a local `.env` selects HTTPS port 7218, run the HTTPS backend launch profile or build with the HTTP origin override. The existing private local settings were preserved.

## Continuation

1. Extend the opt-in alert model with additional verified NOAA triggers. For server-side pass email, select and validate the server SGP4 implementation against the same reference cases and explicitly configure where observer coordinates are stored.
2. Prototype NRLMSISE-00 with an attributable implementation and published reference outputs before connecting official solar and geomagnetic drivers. Inputs include UTC day and time, geodetic coordinates and altitude, previous-day F10.7, the centered 81-day average, and daily Ap. The current 1976 standard profile remains available. [NASA CCMC model catalogue](https://ccmc.gsfc.nasa.gov/models/NRLMSIS~00/)
3. Extend archived analytics beyond GFZ Kp and implement scheduled ingestion only where retention needs and provider policies allow it.
4. Extend regression coverage for official bulletin expiry and denied geolocation.
## Changed files

| Area | Files |
| --- | --- |
| API | `Controllers/SatellitesController.cs`, `Controllers/SpaceWeatherController.cs`, `Features/SatelliteCatalog.cs`, `Features/SpaceWeather.cs`, `Features/SourceCache.cs`, `Program.cs`, `appsettings.json` |
| NASA compatibility | `Services/NasaNeoWsService.cs`, `Services/DashboardService.cs`, `Models/Dashboard/DashboardNeoItem.cs`, `frontend/src/services/nearEarthApi.ts`, `frontend/src/types/dashboard.ts` |
| Frontend | `App.tsx`, `main.tsx`, `src/features/`, and the existing alert, asteroid dashboard, search, insights, and solar visualization components |
| Build and QA | `frontend/package.json`, `frontend/package-lock.json`, `.gitignore`, `NearEarth.Api.slnx`, `MonitoringTests.cs`, `orbits.test.cjs`, `browser-smoke.cjs` |
| Documentation | Root and frontend READMEs, this roadmap, and `docs/MONITORING.md` |

## Final verification

- ASP.NET Core solution build passed with zero warnings and errors. All 32 backend tests passed.
- The full frontend type check and production build passed. All 10 Node tests and the Playwright regression test passed. The existing demo production build passed. Vite reports a size warning for the lazy Three.js chunk and for the legacy demo bundle.
- The full-app npm audit reported zero known vulnerabilities after the dependency update. The API project direct and transitive NuGet audit reported no vulnerable packages with the registry reachable.
- Local API smoke checks returned successful responses for health, CORS, NASA NeoWs, CelesTrak active objects, ISS, and the GEO protected-zone GP/SATCAT rocket-body join. NOAA SWPC products and the four NASA CCMC DONKI products returned HTTP 200.
- Desktop and 375-pixel mobile Edge checks covered the mission overview, the WebGL Earth view, ISS details, watchlist persistence, pass reminders, live aurora rendering, localization, keyboard search, and browser back navigation. Browser regression fixtures also exercise unavailable products and URL-based catalog filtering.

## Continuation verification · 2026-11-30

- Added file-backed last-success snapshots in `Features/SourceCache.cs` and wired them into GP, SATCAT and the space-weather products through `Program.cs` and `appsettings.json`. Defaults and age limits are in [MONITORING.md](MONITORING.md).
- Extended scheduled subscriptions with the optional `minimumKp` field, the NOAA observation evaluator, digest formatting, per-recipient deduplication, and a category filter in the email history. Existing stored settings continue to deserialize with Kp email disabled.
- Extended `GET /api/satellites` with exact `noradIds` filtering for the multi-object planner. `pass-screening.worker.ts` runs the existing SGP4 calculations off the UI thread.
- Added `GET /api/space-weather/kp-archive` and the attributed definitive GFZ archive plot and export. No new packages or database migrations.
- Both production builds passed. The suite passed 36 backend tests, 10 frontend tests, and the Edge regression scenario covering multi-object planning, email rule submission, and the archive filter. Vite still reports a size warning for the lazy Three.js chunk.
- On an isolated Docker stack, the live archive returned 2,968 definitive samples. Restarting the API preserved the sample count and the exact retrieval timestamp. Scheduled email delivery was exercised with a simulated provider.

## Catalog search verification · 2026-11-30

- Added `GET /api/neos/search`, the JPL catalog view and a comparison of two asteroid records. The JPL detail link uses the designation, which remains usable when JPL returns an updated SPK ID.
- Added `GET /api/satellites/search` and integrated cached CelesTrak groups into global search. Results list the searched groups and retain the matching object's group for navigation. On an empty cache the search requests the active group.
- The isolated Docker stack started through `Start-NearEarth.cmd`. The live JPL search returned Eros and reused the exact retrieval timestamp on repeat. After loading CelesTrak's stations group, search returned ISS with NORAD ID 25544 from that group.
- Both builds passed, along with 39 backend tests, 10 frontend tests and the Edge regression scenario. Vite still reports a size warning for the lazy Three.js chunk.

## Close encounter continuation

- Added UTC-based encounter status to the NASA flyby table, watchlist, and asteroid detail view. Saved asteroid IDs outside the current feed stay accessible with a detail link and an unknown status.
- Added the JPL CAD view and API endpoint, including nominal distances, three-sigma distance bounds, TDB dates, relative velocities, known diameters, filtering, sorting and export. CAD and SBDB share the request gate and bounded cache.
- Passed 40 backend tests, 12 frontend tests, the production build and the Edge regression scenario. The public CAD response was verified against its live schema.
- The isolated Docker stack launched through the Windows startup script returned 209 live CAD entries and reused the original retrieval timestamp on a repeated request. Trello cards for encounter status and CAD were marked complete.

## Alert and CI continuation

- Scheduled NOAA R/S/G thresholds use the current observation, a six-hour freshness limit, and per-recipient deduplication by scale, level and UTC date. Existing Kp and asteroid subscriptions remain supported.
- Added independent minimum-velocity and upcoming-encounter rules, including the shared object filters and exact future encounter times for the upcoming rule.
- Added a GitHub Actions CI workflow for .NET 10 tests, frontend build and tests, Chromium regression, and Docker Compose health checks. Actionlint validation passed. The hosted workflow will execute after the changes are pushed.
- Passed 42 backend tests, 12 frontend tests, the production build and the Edge regression scenario. Email delivery was tested using a simulated provider.

## Database continuation

- Added EF Core 10 SQLite storage and the generated initial migration. The existing `App_Data` mount stores the database.
- Migrated subscription and delivery history data transactionally from legacy JSON, retaining the original files. The database is the active store and preserves deduplication keys and disabled subscriptions.
- Added the NASA encounter archive and synchronization log, the archive API, bilingual archive view, chart and export. Browser watchlists remain local pending account-backed persistence.
- Passed 44 backend tests, 12 frontend tests, production builds and the Edge scenario. On an isolated Docker stack, NASA returned 14 records and all 14 remained in the archive after API restart. A disabled legacy subscription retained its ID, state and threshold.

## Debris and visualization continuation

- Added the full filtered orbital perigee/inclination concentration matrix and the bounded independent scene sample, with camera-dependent marker detail and preservation of the selection.
- Passed 45 backend tests, 13 frontend tests, production builds and Edge. The browser test propagated 240 markers and confirmed reduction on zooming out.
- The isolated Docker stack returned 1,747 live CelesTrak GEO-protected records. The matrix sum and scene count matched the filtered total, and the table was limited to 200 records. Trello's debris and conjunction card was completed.
