using System.Globalization;
using Microsoft.VisualBasic.FileIO;

namespace NearEarth.Api.Features;

public sealed record OrbitalElements(
    int NoradId, string Name, string? Designator, DateTimeOffset EpochUtc, double MeanMotion,
    double Eccentricity, double Inclination, double Raan, double ArgumentOfPerigee, double MeanAnomaly,
    double Bstar, double MeanMotionDot, double MeanMotionDdot, double PeriodMinutes,
    double PerigeeKm, double ApogeeKm, string Regime);

public sealed record CatalogMetadata(string ObjectType, string? OperationalStatus, string? OwnerCode, string? LaunchDate)
{
    public string Layer => ObjectType switch
    {
        "rocket" or "debris" => ObjectType,
        "payload" when OperationalStatus is "+" or "P" or "B" or "S" or "X" => "active",
        "payload" when OperationalStatus is "-" => "inactive",
        _ => "unknown"
    };
}

public sealed record SatelliteSearchMatch(int NoradId, string Name, string Group, string Regime,
    DateTimeOffset EpochUtc, string Status);

public sealed record SatelliteSearchResult(SatelliteSearchMatch[] Items, string[] GroupsSearched);

public sealed class SatelliteCatalog(IHttpClientFactory clients, TimeProvider clock, IConfiguration config,
    ILogger<SatelliteCatalog> logger, SourceSnapshotStore? snapshots = null)
{
    internal static readonly string[] Groups =
        ["active", "stations", "starlink", "gps-ops", "galileo", "glo-ops", "weather", "resource",
         "geo", "science", "other-comm", "geo-protected", "fengyun-1c-debris", "iridium-33-debris", "cosmos-2251-debris"];

    private static readonly string[] OverviewGroups = ["active", "geo-protected", "fengyun-1c-debris", "iridium-33-debris", "cosmos-2251-debris"];
    internal const string OverviewGroup = "overview";
    internal static bool SupportsGroup(string group) => group == OverviewGroup || Groups.Contains(group);
    private const string OverviewSource = "https://celestrak.org/NORAD/elements/";

    private readonly SourceCache<OrbitalElements[]> cache = new(clock, snapshots);
    private readonly SourceCache<Dictionary<int, CatalogMetadata>> metadataCache = new(clock, snapshots);
    private readonly SemaphoreSlim upstreamGate = new(1);
    private DateTimeOffset suspendedUntil;

    private static string SourceQuery(string group) => group == "geo-protected" ? "SPECIAL=GPZ-PLUS" : $"GROUP={group}";
    private static string GpUrl(string group) => $"https://celestrak.org/NORAD/elements/gp.php?{SourceQuery(group)}&FORMAT=CSV";
    private TimeSpan GpInterval => TimeSpan.FromMinutes(Math.Clamp(config.GetValue("Monitoring:SatelliteRefreshMinutes", 120), 120, 1440));

    public Task<SourceSnapshot<OrbitalElements[]>> GetAsync(string group, CancellationToken token)
    {
        if (group == OverviewGroup) return GetOverviewAsync(token);
        var source = GpUrl(group);
        var interval = GpInterval;
        return cache.ReadAsync(source, interval, () => DownloadAsync(source, csv =>
        {
            var rows = Parse(csv);
            return rows.Length > 0 ? rows : throw new FormatException("The GP product contains no valid elements.");
        }, interval), logger, token);
    }

    private async Task<SourceSnapshot<OrbitalElements[]>> GetOverviewAsync(CancellationToken token)
    {
        var snapshots = await Task.WhenAll(OverviewGroups.Select(group => GetAsync(group, token)));
        var available = snapshots.Where(snapshot => snapshot.Data is not null).ToArray();
        if (available.Length == 0) return new(OverviewSource, null, "unavailable", null);
        var rows = available.SelectMany(snapshot => snapshot.Data!).GroupBy(item => item.NoradId)
            .Select(items => items.OrderByDescending(item => item.EpochUtc).First()).OrderBy(item => item.NoradId).ToArray();
        return new(OverviewSource, available.Min(snapshot => snapshot.RetrievedAtUtc),
            snapshots.All(snapshot => snapshot.Status == "available") ? "available" : "stale", rows);
    }

    public async Task<SatelliteSearchResult> SearchLoadedGroupsAsync(string query, CancellationToken token)
    {
        var interval = GpInterval;
        var loaded = await Task.WhenAll(Groups.Select(async group =>
            (Group: group, Snapshot: await cache.ReadCachedAsync(GpUrl(group), interval, token))));
        var available = loaded.Where(group => group.Snapshot?.Data is not null).ToList();
        if (available.Count == 0)
        {
            var initial = await GetAsync("active", token);
            if (initial.Data is not null) available.Add(("active", initial));
        }

        var matches = available
            .SelectMany(group => group.Snapshot!.Data!.Select(item => (group.Group, group.Snapshot.Status, Item: item)))
            .Where(row => row.Item.Name.Contains(query, StringComparison.OrdinalIgnoreCase) ||
                (row.Item.Designator?.Contains(query, StringComparison.OrdinalIgnoreCase) ?? false) ||
                row.Item.NoradId.ToString(CultureInfo.InvariantCulture).StartsWith(query, StringComparison.Ordinal))
            .GroupBy(row => row.Item.NoradId)
            .Select(group => group.OrderBy(row => row.Status != "available").ThenByDescending(row => row.Item.EpochUtc).First())
            .OrderBy(row => !(row.Item.NoradId.ToString(CultureInfo.InvariantCulture) == query ||
                row.Item.Name.Equals(query, StringComparison.OrdinalIgnoreCase)))
            .ThenBy(row => !row.Item.Name.StartsWith(query, StringComparison.OrdinalIgnoreCase))
            .ThenBy(row => row.Item.Name, StringComparer.OrdinalIgnoreCase)
            .ThenBy(row => row.Item.NoradId)
            .Take(8)
            .Select(row => new SatelliteSearchMatch(row.Item.NoradId, row.Item.Name, row.Group, row.Item.Regime,
                row.Item.EpochUtc, row.Status))
            .ToArray();
        return new(matches, available.Select(group => group.Group).ToArray());
    }

    public Task<SourceSnapshot<Dictionary<int, CatalogMetadata>>> GetMetadataAsync(string group, CancellationToken token)
    {
        if (group == OverviewGroup) return GetOverviewMetadataAsync(token);
        var source = $"https://celestrak.org/satcat/records.php?{SourceQuery(group)}&FORMAT=CSV";
        var interval = TimeSpan.FromHours(12);
        return metadataCache.ReadAsync(source, interval, () => DownloadAsync(source, ParseMetadata, interval), logger, token);
    }

    private async Task<SourceSnapshot<Dictionary<int, CatalogMetadata>>> GetOverviewMetadataAsync(CancellationToken token)
    {
        var groups = await Task.WhenAll(OverviewGroups.Select(async group =>
            (Group: group, Snapshot: await cache.ReadCachedAsync(GpUrl(group), GpInterval, token))));
        var snapshots = await Task.WhenAll(groups.Where(row => row.Snapshot?.Data is not null)
            .Select(row => GetMetadataAsync(row.Group, token)));
        var available = snapshots.Where(snapshot => snapshot.Data is not null).ToArray();
        if (available.Length == 0) return new(OverviewSource, null, "unavailable", null);
        var records = new Dictionary<int, CatalogMetadata>();
        foreach (var snapshot in available)
            foreach (var entry in snapshot.Data!) records.TryAdd(entry.Key, entry.Value);
        return new(OverviewSource, available.Min(snapshot => snapshot.RetrievedAtUtc),
            snapshots.Length == OverviewGroups.Length && snapshots.All(snapshot => snapshot.Status == "available") ? "available" : "stale", records);
    }

    private async Task<T> DownloadAsync<T>(string source, Func<string, T> parse, TimeSpan interval)
    {
        await upstreamGate.WaitAsync();
        try
        {
            if (suspendedUntil > clock.GetUtcNow())
                throw new HttpRequestException("CelesTrak queries are paused after an upstream failure.");
            using var client = clients.CreateClient("CelesTrak");
            try
            {
                return parse(await client.GetStringAsync(source));
            }
            catch (Exception ex) when (ex is HttpRequestException or OperationCanceledException or FormatException or IOException)
            {
                var pause = ex is HttpRequestException { StatusCode: System.Net.HttpStatusCode.Forbidden }
                    ? interval : TimeSpan.FromHours(2);
                suspendedUntil = clock.GetUtcNow() + pause;
                if (ex is HttpRequestException { StatusCode: { } status })
                {
                    logger.LogWarning("CelesTrak returned HTTP {Status}. Queries paused until {Until}.", (int)status, suspendedUntil);
                }
                throw;
            }
        }
        finally
        {
            upstreamGate.Release();
        }
    }

    private static IEnumerable<string?[]> ReadCsv(string csv, params string[] required)
    {
        using var parser = new TextFieldParser(new StringReader(csv));
        parser.SetDelimiters(",");
        string[] names;
        try { names = parser.ReadFields() ?? []; }
        catch (MalformedLineException ex) { throw new FormatException("Invalid CSV header.", ex); }
        if (names.Length > 0) names[0] = names[0].TrimStart('\uFEFF');
        var columns = required.Select(name => Array.FindIndex(names, value =>
            string.Equals(value, name, StringComparison.OrdinalIgnoreCase))).ToArray();
        if (columns.Contains(-1)) throw new FormatException("Missing fields in source CSV.");

        while (!parser.EndOfData)
        {
            string[] fields;
            try { fields = parser.ReadFields() ?? []; }
            catch (MalformedLineException) { continue; }
            yield return columns.Select(index => index < fields.Length ? fields[index] : null).ToArray();
        }
    }

    public static OrbitalElements[] Parse(string csv)
    {
        var objects = new Dictionary<int, OrbitalElements>();
        foreach (var fields in ReadCsv(csv, "OBJECT_NAME", "OBJECT_ID", "NORAD_CAT_ID", "EPOCH",
                     "MEAN_MOTION", "ECCENTRICITY", "INCLINATION", "RA_OF_ASC_NODE", "ARG_OF_PERICENTER",
                     "MEAN_ANOMALY", "BSTAR", "MEAN_MOTION_DOT", "MEAN_MOTION_DDOT", "EPHEMERIS_TYPE"))
        {
            double Number(int index) => double.TryParse(fields[index], NumberStyles.Float,
                CultureInfo.InvariantCulture, out var value) && double.IsFinite(value) ? value : double.NaN;

            var name = fields[0];
            if (string.IsNullOrWhiteSpace(name) ||
                !int.TryParse(fields[2], NumberStyles.None, CultureInfo.InvariantCulture, out var id) || id is <= 0 or > 999999999 ||
                !DateTimeOffset.TryParse(fields[3], CultureInfo.InvariantCulture,
                    DateTimeStyles.AssumeUniversal | DateTimeStyles.AdjustToUniversal, out var epoch) || Number(13) != 0)
                continue;

            var motion = Number(4);
            var eccentricity = Number(5);
            var inclination = Number(6);
            var raan = Number(7);
            var argument = Number(8);
            var anomaly = Number(9);
            var bstar = Number(10);
            var dot = Number(11);
            var ddot = Number(12);

            if (!(motion is > 0 and <= 20 && eccentricity is >= 0 and < 1 && inclination is >= 0 and <= 180
                  && raan is >= 0 and <= 360 && argument is >= 0 and <= 360 && anomaly is >= 0 and <= 360
                  && double.IsFinite(bstar) && double.IsFinite(dot) && double.IsFinite(ddot)))
                continue;

            const double earthRadiusKm = 6378.137;
            var semiMajor = Math.Cbrt(398600.4418 / Math.Pow(motion * 2 * Math.PI / 86400, 2));
            var perigee = semiMajor * (1 - eccentricity) - earthRadiusKm;
            var apogee = semiMajor * (1 + eccentricity) - earthRadiusKm;
            if (!double.IsFinite(apogee) || perigee < 0) continue;
            var regime = eccentricity >= 0.25 && apogee >= 2000 ? "HEO"
                : apogee < 2000 ? "LEO"
                : motion is >= 0.98 and <= 1.03 && eccentricity < 0.05 && inclination < 15 ? "GEO"
                : perigee >= 2000 && apogee < 35786 ? "MEO" : "Other";

            if (!objects.TryGetValue(id, out var existing) || epoch > existing.EpochUtc)
                objects[id] = new(id, name, fields[1], epoch, motion, eccentricity, inclination,
                    raan, argument, anomaly, bstar, dot, ddot, 1440 / motion, perigee, apogee, regime);
        }

        return objects.Values.OrderBy(item => item.Name, StringComparer.OrdinalIgnoreCase).ThenBy(item => item.NoradId).ToArray();
    }

    public static Dictionary<int, CatalogMetadata> ParseMetadata(string csv)
    {
        var result = new Dictionary<int, CatalogMetadata>();
        foreach (var row in ReadCsv(csv, "NORAD_CAT_ID", "OBJECT_TYPE", "OPS_STATUS_CODE", "OWNER", "LAUNCH_DATE"))
        {
            if (!int.TryParse(row[0], NumberStyles.None, CultureInfo.InvariantCulture, out var id) || id <= 0) continue;
            var type = row[1] switch { "PAY" => "payload", "R/B" => "rocket", "DEB" => "debris", _ => "unknown" };
            result[id] = new(type, row[2], row[3], row[4]);
        }
        return result;
    }
}
