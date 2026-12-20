# NearEarth frontend

## Docker Desktop

On Windows, double-click [Start-NearEarth.cmd](../Start-NearEarth.cmd) from the repository root. It starts Docker Desktop if needed, starts both Linux containers, waits for the API health check through the web server, and opens `http://localhost:5173`. The direct API is available on `http://localhost:5272`. Docker builds the app, so local Node.js and .NET installations are optional.

Run `Start-NearEarth.cmd stop` to stop the containers. Use `NEAREARTH_WEB_PORT` and `NEAREARTH_API_PORT` to select different ports if needed. The launcher mounts existing development settings and project user secrets read-only. For container-specific settings, copy [.env.docker.example](../.env.docker.example) to `.env.docker` at the repository root. The API defaults to NASA's public `DEMO_KEY`, which has lower request limits. The existing `App_Data` directory is shared with the backend container.

The backend creates and migrates `App_Data/nearearth.db` during startup. The database retains asteroid archive data, synchronization history and email subscriptions. Legacy JSON alert files are imported once. Keep the mounted data directory when rebuilding the containers.

## Local development

Run the existing ASP.NET Core application and this frontend in separate terminals. Use .NET 10 and Node.js 22.12 or newer.

From the repository root, configure the NASA NeoWs key and start the API.

```powershell
dotnet user-secrets set "Nasa:ApiKey" "YOUR_NASA_API_KEY" --project backend/NearEarth.Api
dotnet run --project backend/NearEarth.Api --launch-profile http
```

Start Vite in a second terminal.

```powershell
cd frontend
npm ci
npm run dev
```

Open [NearEarth](http://localhost:5173). The development API defaults to `http://localhost:5272`. For a different API origin, copy `.env.example` to `.env`, set `VITE_API_URL`, then restart Vite. Set a public HTTPS API origin and configure backend CORS for the deployed frontend origin when building for HTTPS.

The regular application is served from `frontend`. The GitHub Pages workflow builds the existing showcase from `demo`.

From `frontend`, run the following checks.

```powershell
npm run typecheck
npm test
npm run build
npm audit
```

To run the browser regression test, install Chromium with `npx playwright-core install chromium` or point `NEAREARTH_BROWSER_PATH` to an installed Chromium-based browser. Run `npm run test:browser` from `frontend`. The test serves Vite on port 5180 and intercepts API requests with fixtures.

See [monitoring architecture, source configuration, and API references](../docs/MONITORING.md).

## Education illustrations

The education cards use unique inline SVG compositions in src/features/education-illustrations.tsx with reusable symbols and bilingual accessible schematic titles. Animations play while a visible card is hovered or focused and respect reduced-motion preferences. The satellite education section adds 13 mission illustrations, an interactive spacecraft anatomy diagram, an animated synchronous lunar orbit, orbit comparison and official educational source lists. The lunar motion also has explicit play/pause controls. Registry coverage is tested with npm test.

The Satellite Orbital Explorer supports direct scene selection, search of the source catalog beyond the scene sample, watched-object selection, object-type and regime filters, fullscreen and ground-track modes, synchronized time controls and SGP4 telemetry. The overview includes source status, daily flybys, orbit distribution, ISS preview, observation planning and real NOAA trends.
