using System.Text.Json;
using System.Globalization;

namespace NearEarth.Api.Features;

public sealed class SpaceWeather(IHttpClientFactory clients, TimeProvider clock, IConfiguration config,
    ILogger<SpaceWeather> logger, SourceSnapshotStore? snapshots = null)
{
    private const string Swpc = "https://services.swpc.noaa.gov/";
    private const string Donki = "https://ccmc.gsfc.nasa.gov/DONKI-API/get/";
    private const string Gfz = "https://kp.gfz.de/en/data";
    internal static readonly IReadOnlyDictionary<string, string> Products = new Dictionary<string, string>
    {
        ["scales"] = Swpc + "products/noaa-scales.json",
        ["kp"] = Swpc + "products/noaa-planetary-k-index.json",
        ["kp-forecast"] = Swpc + "products/noaa-planetary-k-index-forecast.json",
        ["kp-archive"] = Gfz,
        ["wind"] = Swpc + "json/rtsw/rtsw_wind_1m.json",
        ["magnetic"] = Swpc + "json/rtsw/rtsw_mag_1m.json",
        ["aurora"] = Swpc + "json/ovation_aurora_latest.json",
        ["warnings"] = Swpc + "products/alerts.json",
        ["flares"] = Donki + "FLR",
        ["cmes"] = Donki + "CME",
        ["particles"] = Donki + "SEP",
        ["arrivals"] = Donki + "WSAEnlilSimulations"
    };

    public sealed record ProductData(JsonElement Value, string? WindowStartUtc = null, string? WindowEndUtc = null);
    private readonly SourceCache<ProductData> cache = new(clock, snapshots);

    public sealed record EventSnapshot(string SourceUrl, DateTimeOffset? RetrievedAtUtc, string Status,
        JsonElement[]? Data, string? WindowStartUtc, string? WindowEndUtc);

    public async Task<EventSnapshot> GetEventsAsync(string product, CancellationToken token)
    {
        var snapshot = await GetAsync(product, token);
        var date = snapshot.RetrievedAtUtc?.UtcDateTime.Date;
        return new(snapshot.SourceUrl, snapshot.RetrievedAtUtc, snapshot.Status,
            snapshot.Data?.Value.EnumerateArray().Where(item => item.ValueKind == JsonValueKind.Object).Select(item =>
            {
                var fields = new[] { "flrID", "activityID", "sepID", "beginTime", "startTime", "eventTime", "peakTime", "endTime", "classType",
                    "link", "simulationID", "modelCompletionTime", "estimatedShockArrivalTime", "isEarthGB", "isEarthMinorImpact",
                    "sourceLocation", "activeRegionNum", "catalog", "instruments", "linkedEvents", "cmeAnalyses", "cmeIDs", "impactList",
                    "estimatedShockArrivalTimeUncertainty", "modelName", "au", "notificationID", "notificationURL", "speed", "energy", "particleType", "simulationOutputLinks", "estimatedDuration" };
                return JsonSerializer.SerializeToElement(fields.Where(field => item.TryGetProperty(field, out _))
                    .ToDictionary(field => field, field => item.GetProperty(field)));
            }).ToArray(), snapshot.Data?.WindowStartUtc ?? date?.AddDays(-7).ToString("yyyy-MM-dd", CultureInfo.InvariantCulture),
            snapshot.Data?.WindowEndUtc ?? date?.ToString("yyyy-MM-dd", CultureInfo.InvariantCulture));
    }

    public Task<SourceSnapshot<ProductData>> GetAsync(string product, CancellationToken token)
    {
        var url = Products[product];
        var isNasa = url.StartsWith(Donki, StringComparison.Ordinal);
        var isArchive = url == Gfz;
        var interval = TimeSpan.FromMinutes(isArchive ? 1440 : isNasa ? 60 :
            Math.Clamp(config.GetValue("Monitoring:WeatherRefreshMinutes", 5), 2, 60));
        return cache.ReadAsync(url, interval, async () =>
        {
            using var client = clients.CreateClient(isArchive ? "Gfz" : isNasa ? "Donki" : "Swpc");
            var now = clock.GetUtcNow();
            var culture = System.Globalization.CultureInfo.InvariantCulture;
            var start = now.AddDays(-7).ToString("yyyy-MM-dd", culture);
            var end = now.ToString("yyyy-MM-dd", culture);
            var requestUrl = isNasa ? $"{url}?startDate={start}&endDate={end}" : url;
            if (isArchive)
            {
                var from = now.AddDays(-400).ToString("yyyy-MM-dd", culture);
                requestUrl = $"https://kp.gfz.de/app/json/?start={from}T00:00:00Z&end={end}T23:59:59Z&index=Kp&status=def";
            }
            var json = await client.GetStringAsync(requestUrl);
            using var payload = JsonDocument.Parse(json);
            if (isArchive) return new ProductData(NormalizeKpArchive(payload.RootElement, now));
            var expected = product is "scales" or "aurora" ? JsonValueKind.Object : JsonValueKind.Array;
            if (payload.RootElement.ValueKind != expected)
                throw new FormatException("Unexpected product shape.");
            return new ProductData(product is "wind" or "magnetic" ? SelectSolarWind(payload.RootElement, product)
                : payload.RootElement.Clone(), isNasa ? start : null, isNasa ? end : null);
        }, logger, token);
    }

    private static JsonElement NormalizeKpArchive(JsonElement root, DateTimeOffset now)
    {
        static bool ReadArray(JsonElement root, string name, out JsonElement value) =>
            root.TryGetProperty(name, out value) && value.ValueKind == JsonValueKind.Array;

        if (root.ValueKind != JsonValueKind.Object || !ReadArray(root, "datetime", out var times) ||
            !ReadArray(root, "Kp", out var values) || !ReadArray(root, "status", out var statuses) ||
            times.GetArrayLength() != values.GetArrayLength() || times.GetArrayLength() != statuses.GetArrayLength())
            throw new FormatException("Unexpected GFZ Kp product shape.");

        var samples = new SortedDictionary<DateTimeOffset, double>();
        for (var i = 0; i < times.GetArrayLength(); i++)
        {
            if (statuses[i].ValueKind != JsonValueKind.String || statuses[i].GetString() != "def" ||
                times[i].ValueKind != JsonValueKind.String || values[i].ValueKind != JsonValueKind.Number ||
                !values[i].TryGetDouble(out var kp) || kp is < 0 or > 9 || !double.IsFinite(kp) ||
                !DateTimeOffset.TryParse(times[i].GetString(), CultureInfo.InvariantCulture,
                    DateTimeStyles.AssumeUniversal | DateTimeStyles.AdjustToUniversal, out var instant) ||
                instant < now.UtcDateTime.Date.AddDays(-400) || instant > now) continue;
            samples[instant] = kp;
        }
        if (samples.Count == 0) throw new FormatException("The GFZ Kp product has no usable samples.");
        return JsonSerializer.SerializeToElement(samples.Select(sample => new { time_tag = sample.Key, Kp = sample.Value }));
    }

    private static JsonElement SelectSolarWind(JsonElement rows, string product)
    {
        var metrics = product == "wind" ? new[] { "proton_speed", "proton_density", "proton_temperature" } : ["bt", "bz_gsm"];
        var fields = new[] { "time_tag", "active", "source", "overall_quality" }.Concat(metrics).ToArray();
        var selected = rows.EnumerateArray().Where(row => row.ValueKind == JsonValueKind.Object &&
                row.TryGetProperty("active", out var flag) && flag.ValueKind == JsonValueKind.True &&
                row.TryGetProperty("time_tag", out var time) && time.ValueKind == JsonValueKind.String)
            .OrderByDescending(row => row.GetProperty("time_tag").GetString(), StringComparer.Ordinal).Take(1440);
        return JsonSerializer.SerializeToElement(selected.Select(row => fields.Where(field => row.TryGetProperty(field, out _))
            .ToDictionary(field => field, field => row.GetProperty(field))).ToArray());
    }
}
