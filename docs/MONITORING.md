# NearEarth monitoring

## Database and local archive

The backend uses EF Core 10 and SQLite in `App_Data/nearearth.db`. The initial migration runs at application startup. Docker retains this database in the existing mounted directory. Preserve that directory, including the SQLite database and any associated WAL files, when replacing the backend.

Existing email subscriptions, delivered alert records, and deduplication keys are imported once in transactions. The original JSON files remain available as pre-migration backups. The database is the active storage after import. A single backend instance must own the data directory.

Successful NASA dashboard requests record the requested date window and retrieval time in a sync log. Repeated reads of the same cached response are coalesced. Asteroid identifiers and encounter epochs organize stored close-approach data. An older response cannot overwrite a more recent record. The archive reflects retained predictions from accessed NASA date windows.

`GET /api/archive/asteroids?startDate=2026-12-01&endDate=2026-12-31` reads stored records and recent overlapping sync windows without calling NASA. It supports up to 366 calendar days and returns the first 5,000 matching encounters with the total count and source retrieval timestamps. The Asteroids → Archive tab presents counts by date and JSON export.

Browser watchlists remain local pending authenticated account-backed persistence.

## Catalog lookup

- `GET /api/neos/close-approaches` returns the JPL CAD rolling window from 30 days before the current UTC date to 30 days after it, for near-Earth objects passing Earth within 0.05 au. It retains the JPL TDB encounter timestamps, nominal and three-sigma distance bounds, relative velocity, optional diameter, and matching total. The Asteroids → JPL close approaches tab filters and sorts the returned records locally and exports JSON. The shared JPL request gate and one-hour cache apply to both CAD and SBDB. [JPL CAD API](https://ssd-api.jpl.nasa.gov/doc/cad.html)
- NASA NeoWs encounter status uses the supplied epoch in milliseconds and refreshes in the interface every 15 seconds. Date-only records use UTC calendar days. Watched IDs outside the current feed remain accessible with an unknown encounter status and a detail link.

- `GET /api/neos/search?q=Eros` looks up a near-Earth asteroid in JPL SBDB by exact name, designation or IAU number. Prefix a numeric identifier with `SPK ` to search by SPK ID. A lookup may return several designations for refinement. The frontend exposes this as an explicit action from global search and as the Asteroids → JPL catalog tab. The comparison shows two records with their own retrieval time and orbital epoch in JD TDB. It compares eccentricity, inclination, semi-major axis and catalog classifications where published. Results link to the official JPL details by designation. [JPL SBDB API](https://ssd-api.jpl.nasa.gov/doc/sbdb.html)
- The backend validates the SBDB response version, identifies itself with a project-specific User-Agent, sends at most one request at a time and caches up to 128 lookups for one hour. Temporary failures back off for at least one minute or the upstream `Retry-After`. Global text entry does not trigger JPL queries. [JPL SSD fair use policy](https://ssd-api.jpl.nasa.gov/doc/index.php)
- `GET /api/satellites/search?q=ISS` searches retained CelesTrak GP groups by name or NORAD prefix. An empty installation first requests the active group. The result identifies the number and names of searched groups, and each returned object includes its source group and whether the snapshot has passed its normal refresh time. Results prefer an exact match and deduplicate by NORAD ID. New groups become searchable as their catalogs load. [CelesTrak GP usage policy](https://celestrak.org/usage-policy.php)

## Source snapshots

Satellite GP, SATCAT, NOAA, DONKI and GFZ keep one atomic last-successful snapshot per source product in `App_Data/monitoring`. A restart can reuse a snapshot within the original refresh interval without another upstream request. A failed refresh marks retained data stale and keeps the original retrieval time. Data beyond the configured age limit becomes unavailable. The Docker launcher preserves this directory through the existing `App_Data` mount. The cache assumes one writable backend instance per directory.

- `Monitoring__PersistSnapshots` controls disk storage and defaults to `true`.
- `Monitoring__MaxSnapshotAgeDays` controls how long a last successful snapshot can be returned. It defaults to 7 and accepts values from 1 to 30.

## Alert and planner updates

- Scheduled subscriptions also accept optional integer thresholds `minimumRadioBlackout`, `minimumSolarRadiation`, and `minimumGeomagneticStorm` from 1 through 5. The worker reads NOAA's current observation (key `0`; at most six hours old), skips unavailable values, and sends matching levels in the existing email digest. Each observed scale and level is deduplicated per recipient and UTC date. The manual asteroid check continues to use asteroid rules. [NOAA space weather scales](https://www.swpc.noaa.gov/noaa-scales-explanation)
- Independent asteroid rules `alertMinimumVelocityKmS` and `alertUpcomingWithinDays` may be enabled in combination with the existing rules. The upcoming rule requires a known future encounter epoch within the configured data window. All existing object filters apply to both new rules.

- The existing subscription API accepts the optional `minimumKp` field. Values from 1 to 9 enable a scheduled check of NOAA SWPC's latest planetary Kp estimate. The source estimate must be available and no older than six hours. It uses the recipient's existing daily or weekly schedule. A subscription can enable this rule by itself or combine it with asteroid rules. Successful deliveries deduplicate by recipient and observation epoch across restarts. Failed source checks and failed sends use the existing retry interval. The email history distinguishes asteroid and space-weather entries.
- `GET /api/satellites?group=…&noradIds=25544,48274` filters one group by up to 32 exact NORAD IDs. The planner can also sample up to 32 of the newest element sets. A browser Web Worker computes the selected passes and cancels the previous computation when the request changes. Each object's data-age checks continue to apply and missing catalog IDs are identified.
- `GET /api/space-weather/kp-archive` requests definitive three-hour Kp values for a rolling 400-day source window and refreshes at most daily. The UI offers 30-, 90- and 365-day views through the latest date actually published, daily maxima of available samples, and attributed JSON export. The definitive series remains separate from NOAA estimates and forecasts. [GFZ Web Service API](https://kp.gfz.de/en/data) · [GFZ attribution and publication cadence](https://kp.gfz.de/en/about-kp)

## Architecture

```mermaid
flowchart LR
    Browser["React and React Router"] --> Astro["Asteroid dashboard and alerts"]
    Browser --> Monitoring["Satellite and weather controllers"]
    Browser --> Viz["Three.js and satellite.js"]
    Browser --> Local["Browser watchlist and in-app rules"]
    Astro --> NeoWs["NASA NeoWs"]
    Monitoring --> Cache["Per-product memory cache"]
    Cache --> CelesTrak["CelesTrak GP and SATCAT"]
    Cache --> SWPC["NOAA SWPC"]
    Cache --> DONKI["NASA CCMC DONKI"]
    Worker["Existing scheduled asteroid email worker"] --> Astro
    Astro --> DB[("SQLite archive and sync log")]
    Worker --> DB
    Worker --> Email["SMTP or Resend"]
```

On-demand refreshes coalesce by upstream product. Each response identifies its source and successful retrieval time. On refresh failure, the API serves the last successful snapshot marked `stale`, or HTTP 503 when it has no snapshot. Each provider uses a bounded request timeout. The new controllers allow 120 requests per minute per remote IP. `GET /health` reports process health. Consult individual products for upstream availability.

Satellite downloads use compressed GP CSV and the update window is at least two hours. Optional SATCAT metadata refreshes every 12 hours. The backend pauses CelesTrak requests on upstream errors so traffic does not repeatedly hit a failing or throttled source. A single deployment should share one cache. NOAA products refresh on demand every five minutes by default. DONKI products refresh hourly and request the last seven days with explicit UTC start and end dates. [CelesTrak usage policy](https://celestrak.org/usage-policy.php) · [NOAA products](https://www.swpc.noaa.gov/products-and-data) · [DONKI migration and documentation](https://ccmc.gsfc.nasa.gov/tools/DONKI/)

## Configuration

| Setting | Purpose |
| --- | --- |
| `VITE_API_URL` | API origin available to the browser. Defaults to the local HTTP launch profile. |
| `AllowedOrigins__0` | Exact origin for a deployed frontend. Add array indexes for additional origins. |
| `Nasa__ApiKey` | Server-side NASA NeoWs key. |
| `Monitoring__SatelliteRefreshMinutes` | GP refresh interval, clamped to 120–1440 minutes. |
| `Monitoring__WeatherRefreshMinutes` | NOAA refresh interval, clamped to 2–60 minutes. |
| `Email__Provider` | Existing Resend or SMTP asteroid email delivery provider. Use .NET user secrets or deployment secrets for provider credentials. |

CelesTrak and NOAA are public. DONKI uses the public NASA CCMC endpoint without credentials. Preserve the existing API content root's `App_Data` directory when redeploying with active email subscriptions. Personal watchlist data and in-app alerts persist in the browser. Existing asteroid watchlist IDs retain their original key. Satellite records are keyed by NORAD ID in their own namespace.

## API

The satellite catalog returns a five-by-nine `density` matrix of the full filtered group. Rows represent estimated perigee bands (<500, 500–<1000, 1000–<2000, 2000–<10000 and ≥10000 km) and columns represent inclination bands of 20 degrees, including 180° in the final column. The debris view displays counts and a logarithmic colour scale. These are counts of orbital element bins.

The optional `sceneSize` query parameter accepts 0–2000 and returns `sceneItems` independently of the paginated table. When the filtered group exceeds the cap, the server selects evenly spaced entries in NORAD ID order. The 3D view adjusts the marker stride according to camera distance and preserves the selected object. It reports propagated markers, loaded scene elements and total filtered records. Individual positions remain subject to the existing seven-day SGP4 propagation window.

| Endpoint | Parameters and response |
| --- | --- |
| `GET /api/satellites` | `group`, `q`, `regime`, `sort`, 1-based `page`, `size` up to 250, `metadata`, `objectType`, `layers`, optional `sceneSize` up to 2000. Returns elements, filtered counts, distributions, density matrix and available SATCAT metadata. |
| `GET /api/satellites/{noradId}` | `group` defaults to `stations` for ISS and `active` otherwise. Pass the originating group for other objects. `metadata=true` includes available SATCAT fields. |
| `GET /api/space-weather/{product}` | NOAA products `scales`, `kp`, `kp-forecast`, `wind`, `magnetic`, `aurora`, `warnings`. DONKI products `flares`, `cmes`, `particles`, `arrivals`. `aurora?summary=true` returns the timestamps. |
| `GET /health` | Application liveness. |

Satellite envelopes contain `sourceUrl`, `retrievedAtUtc`, and `status`. The orbital element epoch belongs to each row. Metadata provenance is independent. Angular elements use degrees, mean motion uses revolutions per day, the period uses minutes, and altitude estimates use kilometers. Type and operating codes come from SATCAT where returned. A missing metadata join stays empty. `/api/dashboard` also supplies `closeApproachEpochMs` when NASA publishes it. [CelesTrak GP formats](https://celestrak.org/NORAD/documentation/gp-data-formats.php) · [SATCAT formats](https://celestrak.org/satcat/satcat-format.php)

## Scientific methods

- **Orbital estimates.** The frontend converts GP fields into satellite.js OMM input and uses SGP4 for TEME position and velocity. It rotates TEME positions by Greenwich mean sidereal time to an approximate Earth-fixed frame and computes WGS84 geodetic coordinates. Earth-orientation corrections and polar motion are omitted. The ±7-day epoch limit bounds use of old elements. Uncertainty varies by orbit and can increase sooner, particularly after maneuvers. The explorer uses a scene sample of up to 2,000 GP elements, adaptive marker detail and independent catalog search by name, NORAD ID or international designator. The selected object is prioritized within the visible filters. [Vallado SGP4 reference implementation and verification cases](https://celestrak.org/publications/AIAA/2006-6753/)

The Satellite Orbital Explorer uses one WebGL scene across normal, split, ground-track and fullscreen views. SATCAT metadata is returned for the page and scene sample when available. It distinguishes payload, rocket body, debris and unclassified objects from orbital regimes, and displays the GP epoch and retrieval time independently. Each position, selected trajectory and map uses the shared simulation clock. The ground-track map breaks lines at the antimeridian.

The Space Overview polls NASA flybys and CelesTrak catalog data every 30 minutes, ISS elements every 10 minutes and NOAA products every five minutes while visible. Existing backend cache and rate limits govern upstream refresh. On a failed refresh, the dashboard retains its last successful product and marks the source stale. Its 24-hour charts include only timestamped measurements within the requested interval. Observation times are geometric SGP4 estimates and may not correspond to naked-eye visibility.

The overview switches between the shared solar-system asteroid scene and the shared SGP4 Earth scene. The asteroid scene requests a bounded set of NeoWs detail records, falls back to the existing JPL search by exact SPK identifier or verified designation, prioritizes watched and selected objects, and omits trajectories unless the required osculating orbital elements and epoch are available. Orbital positions in the solar-system view are approximate two-body estimates with enlarged visible body sizes; the planet scene remains illustrative. [JPL small-body orbital elements and limitations](https://ssd.jpl.nasa.gov/faq.html)

The overview and asteroid dashboard request an optional archived fallback when the NeoWs feed fails. A fallback is returned only when the local archive covers the complete requested date window; it preserves the original retrieval timestamp and carries a stale status.
- **Orbital regimes.** The catalog derives rough perigee and apogee with Earth radius 6378.137 km and gravitational parameter 398600.4418 km³/s². LEO apogee is below 2000 km. HEO uses eccentricity ≥ 0.25 and an apogee ≥ 2000 km. GEO uses near-sidereal mean motion, eccentricity below 0.05 and inclination below 15°. MEO uses perigee ≥ 2000 km and apogee below 35786 km. Other cases are grouped as Other. These rules summarize the catalog rather than provide a formal classification.
- **Passes.** The planner evaluates one or more selected objects or a sample of up to 32 recent element sets from a selected group at one user-selected location. Observer height is zero and the window runs for up to three days. It searches in 15-second steps and refines rise and set to approximately one second numerically. Model errors can be much larger. The optical flag evaluates a cylindrical Earth shadow and civil darkness at maximum elevation. Visibility also depends on weather, brightness and local obstructions. [US Naval Observatory solar coordinates](https://aa.usno.navy.mil/faq/sun_approx)
- **Conjunction screening.** The browser compares two objects in the same TEME frame for up to 24 hours. Thirty-second samples locate candidate minima and local refinement estimates minimum separation and relative speed. Brief minima can be missed. The inputs carry no covariance or independent verification. The output is educational geometric proximity.
- **Space weather.** Kp history and forecast appear separately. Solar-wind charts show up to 180 recent active-source one-minute samples and flag missing usable values. Fields have source units, including km/s, cm⁻³, K and nT. The OVATION map visualizes the model grid over both hemispheres. Forecast intensity, measured space weather, and DONKI simulations carry distinct labels. [NOAA 30-minute aurora forecast](https://www.swpc.noaa.gov/products/aurora-30-minute-forecast)
- **Thermosphere.** The app log-interpolates reference density in kg/m³ between 100 and 600 km geometric altitude using the 1976 standard profile. Drag acceleration is `0.5 × density × relative speed² × Cᴅ A / m`. Supply an explicit spacecraft coefficient for the calculation. Solar and geomagnetic activity affect real density, which this static reference cannot model. [U.S. Standard Atmosphere, 1976](https://ntrs.nasa.gov/citations/19770009539)
- **Simulation and legacy Solar System.** The orbital lab uses idealized two-body motion around Earth with `a = (R + hₚ)/(1 − e)`, `T = 2π√(a³/μ)` and the vis-viva equation for velocity. The viewport draws the ellipse and optional circular reference at perigee altitude, with textured Earth, 3D perspective, orthographic orbit-plane and top views, optional grid, labels, velocity direction and a quarter-orbit trail. Playback rates advance simulation seconds independently of orbital parameters. Presets illustrate LEO, MEO, GEO, polar and highly elliptical configurations. Marker and velocity-arrow sizes are illustrative. Charts sample one orbit and compare altitude and velocity with the circular reference. The flyby exercise uses straight-line relative motion to show distance from Earth's center.

## Alerts

The existing asteroid rules, scheduled email subscriptions, and delivery history continue through the current backend pipeline. In-app rules can raise a Kp threshold notice or remind the user of an individual predicted pass while the application is open. Browser Kp alerts deduplicate by source epoch and have a three-hour cooldown. Scheduled Kp email has its own recipient-and-epoch deduplication and follows the email subscription cadence. Pass reminders deduplicate by object and predicted rise minute. Browser history supports read state.

## Tests

From the repository root run `dotnet test backend/NearEarth.Api.Tests` and `dotnet build backend/NearEarth.Api/NearEarth.Api.slnx`. Run `npm test` and `npm run build` in `frontend`. The tests cover source validation, caching, stale fallback, provider payloads, SGP4 reference output, coordinate conversion, pass ordering and conjunction boundaries. Use `npm ci` for a reproducible frontend installation.
