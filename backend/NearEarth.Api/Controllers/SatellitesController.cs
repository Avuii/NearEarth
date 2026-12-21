using Microsoft.AspNetCore.Mvc;
using Microsoft.AspNetCore.RateLimiting;
using NearEarth.Api.Features;

namespace NearEarth.Api.Controllers;

[ApiController]
[EnableRateLimiting("Monitoring")]
[Route("api/satellites")]
public sealed class SatellitesController(SatelliteCatalog catalog) : ControllerBase
{
    [HttpGet("search")]
    public async Task<IActionResult> Search(string? q, CancellationToken token)
    {
        var query = q?.Trim();
        if (query is null || query.Length is < 1 or > 100) return BadRequest();
        var result = await catalog.SearchLoadedGroupsAsync(query, token);
        return result.GroupsSearched.Length == 0 ? StatusCode(503) : Ok(result);
    }

    [HttpGet]
    public async Task<IActionResult> List(CancellationToken token, string group = "active",
        string? q = null, string? regime = null, string sort = "name", int page = 1, int size = 25,
        bool metadata = false, string? objectType = null, string? layers = null, string? noradIds = null,
        int sceneSize = 0)
    {
        var includedLayers = layers?.Split(',').ToHashSet(StringComparer.Ordinal);
        if (!SatelliteCatalog.SupportsGroup(group) || q?.Length > 100 || page is < 1 or > 10000 ||
            size is < 1 or > 250 || sceneSize is < 0 or > 2000 || sort is not ("name" or "id" or "epoch" or "inclination") ||
            regime is not (null or "LEO" or "MEO" or "GEO" or "HEO" or "Other") ||
            objectType is not (null or "payload" or "rocket" or "debris" or "unknown") ||
            layers?.Length > 45 || includedLayers?.Any(layer => layer is not ("active" or "inactive" or "rocket" or "debris" or "unknown" or "none")) == true)
            return BadRequest();

        HashSet<int>? selectedIds = null;
        if (noradIds is not null)
        {
            if (noradIds.Length > 319) return BadRequest();
            var ids = noradIds.Split(',', StringSplitOptions.TrimEntries);
            if (ids.Length > 32) return BadRequest();
            selectedIds = [];
            foreach (var value in ids)
            {
                if (!int.TryParse(value, System.Globalization.NumberStyles.None, null, out var id)
                    || id is < 1 or > 999999999) return BadRequest();
                selectedIds.Add(id);
            }
        }

        var snapshot = await catalog.GetAsync(group, token);
        if (snapshot.Data is null) return StatusCode(503, snapshot);
        var metadataSource = metadata || objectType is not null || includedLayers is not null ? await catalog.GetMetadataAsync(group, token) : null;
        if ((objectType is not null || includedLayers is not null) && metadataSource?.Data is null)
            return StatusCode(503, new { metadataSource!.SourceUrl, metadataSource.RetrievedAtUtc, metadataSource.Status });
        var query = (q ?? "").Trim();
        var rows = snapshot.Data.Where(item =>
            (selectedIds is null || selectedIds.Contains(item.NoradId)) &&
            (regime is null || item.Regime == regime) &&
            (objectType is null || (metadataSource?.Data?.GetValueOrDefault(item.NoradId)?.ObjectType ?? "unknown") == objectType) &&
            (includedLayers is null || includedLayers.Contains(metadataSource?.Data?.GetValueOrDefault(item.NoradId)?.Layer ?? "unknown")) &&
            (item.Name.Contains(query, StringComparison.OrdinalIgnoreCase) ||
             (item.Designator?.Contains(query, StringComparison.OrdinalIgnoreCase) ?? false) ||
             item.NoradId.ToString(System.Globalization.CultureInfo.InvariantCulture).StartsWith(query, StringComparison.Ordinal)));
        rows = sort switch
        {
            "epoch" => rows.OrderByDescending(item => item.EpochUtc),
            "inclination" => rows.OrderBy(item => item.Inclination),
            "id" => rows.OrderBy(item => item.NoradId),
            _ => rows
        };
        var filtered = rows.ToArray();
        var items = filtered.Skip((page - 1) * size).Take(size).ToArray();
        OrbitalElements[]? sceneItems = null;
        if (sceneSize > 0)
        {
            var ordered = filtered.OrderBy(item => item.NoradId).ToArray();
            var count = Math.Min(sceneSize, ordered.Length);
            if (group == SatelliteCatalog.OverviewGroup && metadataSource?.Data is { } classifications)
            {
                var representatives = ordered.GroupBy(item => classifications.GetValueOrDefault(item.NoradId)?.ObjectType ?? "unknown")
                    .Select(items => items.First()).Take(count).ToArray();
                var selected = representatives.Select(item => item.NoradId).ToHashSet();
                var remaining = ordered.Where(item => !selected.Contains(item.NoradId)).ToArray();
                var remainingCount = count - representatives.Length;
                sceneItems = representatives.Concat(Enumerable.Range(0, remainingCount)
                    .Select(i => remaining[(int)((long)i * remaining.Length / remainingCount)])).ToArray();
            }
            else sceneItems = Enumerable.Range(0, count).Select(i => ordered[(int)((long)i * ordered.Length / count)]).ToArray();
        }
        var density = new int[5][];
        for (var i = 0; i < density.Length; i++) density[i] = new int[9];
        foreach (var item in filtered)
            density[AltitudeBand(item.PerigeeKm)][InclinationBand(item.Inclination)]++;
        var metadataItems = sceneItems is null ? items : items.Concat(sceneItems).DistinctBy(item => item.NoradId);
        var details = metadataSource?.Data is { } records ? metadataItems.Where(item => records.ContainsKey(item.NoradId))
            .ToDictionary(item => item.NoradId, item => records[item.NoradId]) : null;
        return Ok(new
        {
            snapshot.SourceUrl, snapshot.RetrievedAtUtc, snapshot.Status,
            total = filtered.Length, page, size, items, metadata = details,
            sceneItems, density,
            metadataSource = metadataSource is null ? null : new { metadataSource.SourceUrl, metadataSource.RetrievedAtUtc, metadataSource.Status },
            layers = metadataSource?.Data is { } classified ? filtered.GroupBy(item => classified.GetValueOrDefault(item.NoradId)?.Layer ?? "unknown")
                .ToDictionary(g => g.Key, g => g.Count()) : null,
            launchYears = metadataSource?.Data is { } launches ? filtered
                .Select(item => launches.GetValueOrDefault(item.NoradId)?.LaunchDate)
                .Where(date => date?.Length >= 10 && DateOnly.TryParseExact(date[..10], "yyyy-MM-dd", out _))
                .GroupBy(date => date![..4]).OrderBy(g => g.Key).ToDictionary(g => g.Key, g => g.Count()) : null,
            classification = metadata ? filtered.GroupBy(item => metadataSource?.Data?.GetValueOrDefault(item.NoradId)?.ObjectType ?? "unknown")
                .ToDictionary(g => g.Key, g => g.GroupBy(item => item.Regime).ToDictionary(regime => regime.Key, regime => regime.Count())) : null,
            distribution = filtered.GroupBy(item => item.Regime).ToDictionary(g => g.Key, g => g.Count()),
            inclination = filtered.GroupBy(item => InclinationBand(item.Inclination))
                .OrderBy(g => g.Key).ToDictionary(g => $"{g.Key * 20}–{(g.Key + 1) * 20}", g => g.Count()),
            altitude = filtered.GroupBy(item => AltitudeBand(item.PerigeeKm))
                .OrderBy(g => g.Key).ToDictionary(g => new[] { "<500", "500–<1000", "1000–<2000", "2000–<10000", "≥10000" }[g.Key], g => g.Count())
        });
    }

    private static int InclinationBand(double inclination) => Math.Clamp((int)(inclination / 20), 0, 8);

    private static int AltitudeBand(double perigeeKm) => perigeeKm < 500 ? 0 : perigeeKm < 1000 ? 1 :
        perigeeKm < 2000 ? 2 : perigeeKm < 10000 ? 3 : 4;

    [HttpGet("{id:int:min(1)}")]
    public async Task<IActionResult> Detail(int id, CancellationToken token, string? group = null, bool metadata = false)
    {
        group ??= id == 25544 ? "stations" : "active";
        if (!SatelliteCatalog.SupportsGroup(group)) return BadRequest();
        var snapshot = await catalog.GetAsync(group, token);
        if (snapshot.Data is null)
            return StatusCode(503, new { snapshot.SourceUrl, snapshot.RetrievedAtUtc, snapshot.Status });
        var item = snapshot.Data.FirstOrDefault(item => item.NoradId == id);
        if (item is null) return NotFound();
        var metadataSource = metadata ? await catalog.GetMetadataAsync(group, token) : null;
        return Ok(new { snapshot.SourceUrl, snapshot.RetrievedAtUtc, snapshot.Status, data = item,
            metadata = metadataSource?.Data?.GetValueOrDefault(id),
            metadataSource = metadataSource is null ? null : new { metadataSource.SourceUrl, metadataSource.RetrievedAtUtc, metadataSource.Status } });
    }
}
