using System.Globalization;
using System.Net;
using System.Net.Http.Json;
using System.Text.Json;
using Microsoft.Extensions.Caching.Memory;

namespace NearEarth.Api.Features;

public sealed record AsteroidMatch(string Name, string Designation, string? SpkId, bool? PotentiallyHazardous,
    string? OrbitClass, double? EpochJdTdb, double? Eccentricity = null,
    double? InclinationDeg = null, double? SemiMajorAxisAu = null,
    double? AscendingNodeDeg = null, double? PerihelionArgumentDeg = null, double? MeanAnomalyDeg = null,
    double? OrbitalPeriodDays = null);

public sealed record CloseApproach(string Designation, string Name, string OrbitId, double JulianDateTdb,
    string CalendarDateTdb, double DistanceAu, double MinimumDistanceAu, double MaximumDistanceAu,
    double RelativeVelocityKmS, double? DiameterKm);
public sealed record CloseApproachWindow(string StartDate, string EndDate, int Total, CloseApproach[] Items);

public sealed class JplAsteroidSearch(IHttpClientFactory clients, TimeProvider clock, ILogger<JplAsteroidSearch> logger)
    : IDisposable
{
    public const string Documentation = "https://ssd-api.jpl.nasa.gov/doc/sbdb.html";
    private readonly MemoryCache cache = new(new MemoryCacheOptions { SizeLimit = 128 });
    private readonly SemaphoreSlim requests = new(1);
    private DateTimeOffset nextRequest;

    public static bool IsValidQuery(string query) => query.Length is >= 1 and <= 48 &&
        query.Any(char.IsLetterOrDigit) && query.All(value => char.IsLetterOrDigit(value) ||
            value is ' ' or '-' or '\'' or '.' or '(' or ')' or '/');

    public Task<SourceSnapshot<AsteroidMatch[]>?> FindAsync(string query, CancellationToken cancellationToken)
    {
        var spk = query.StartsWith("spk ", StringComparison.OrdinalIgnoreCase) && query.Length > 4 &&
            query.AsSpan(4).IndexOfAnyExceptInRange('0', '9') < 0;
        var parameter = spk ? "spk=" + query[4..] : "sstr=" + Uri.EscapeDataString(query);
        return FetchAsync(query, "https://ssd-api.jpl.nasa.gov/sbdb.api?neo=1&" + parameter,
            Documentation, Parse, true, cancellationToken);
    }

    public Task<SourceSnapshot<CloseApproachWindow>?> GetCloseApproachesAsync(CancellationToken cancellationToken)
    {
        var today = DateOnly.FromDateTime(clock.GetUtcNow().UtcDateTime);
        var start = today.AddDays(-30).ToString("yyyy-MM-dd", CultureInfo.InvariantCulture);
        var end = today.AddDays(30).ToString("yyyy-MM-dd", CultureInfo.InvariantCulture);
        var url = $"https://ssd-api.jpl.nasa.gov/cad.api?date-min={start}&date-max={end}&body=Earth&dist-max=0.05&neo=true&diameter=true&fullname=true&sort=date&limit=1000";
        return FetchAsync("cad:" + start, url, "https://ssd-api.jpl.nasa.gov/doc/cad.html",
            data => ParseCloseApproaches(data, start, end), false, cancellationToken);
    }

    private async Task<SourceSnapshot<T>?> FetchAsync<T>(string key, string url, string documentation,
        Func<JsonElement, T> parse, bool allowSearchAlternatives, CancellationToken cancellationToken) where T : class
    {
        if (cache.TryGetValue(key, out SourceSnapshot<T>? cached)) return cached;
        // SSD fair use allows a single in-flight request. Reject excess work instead of queueing keystrokes.
        if (!await requests.WaitAsync(0, cancellationToken)) return null;
        try
        {
            if (cache.TryGetValue(key, out cached)) return cached;
            if (clock.GetUtcNow() < nextRequest) return null;

            using var client = clients.CreateClient("JplSbdb");
            using var response = await client.GetAsync(url, cancellationToken);
            if (!response.IsSuccessStatusCode && !(allowSearchAlternatives &&
                response.StatusCode is HttpStatusCode.MultipleChoices or HttpStatusCode.NotFound))
            {
                nextRequest = clock.GetUtcNow() + TimeSpan.FromMinutes(1);
                if (response.Headers.RetryAfter?.Date is { } date && date > nextRequest) nextRequest = date;
                if (response.Headers.RetryAfter?.Delta is { } delay && delay > TimeSpan.FromMinutes(1))
                    nextRequest = clock.GetUtcNow() + delay;
                return null;
            }

            var product = await response.Content.ReadFromJsonAsync<JsonElement>(cancellationToken);
            var result = new SourceSnapshot<T>(documentation, clock.GetUtcNow(), "available", parse(product));
            cache.Set(key, result, new MemoryCacheEntryOptions().SetSize(1).SetAbsoluteExpiration(TimeSpan.FromHours(1)));
            return result;
        }
        catch (Exception error) when ((error is HttpRequestException or IOException or JsonException or FormatException or OperationCanceledException)
            && !cancellationToken.IsCancellationRequested)
        {
            nextRequest = clock.GetUtcNow() + TimeSpan.FromMinutes(1);
            logger.LogWarning("JPL asteroid lookup failed. Error type {ErrorType}", error.GetType().Name);
            return null;
        }
        finally
        {
            requests.Release();
        }
    }

    private static CloseApproachWindow ParseCloseApproaches(JsonElement data, string start, string end)
    {
        if (ReadString(ReadProperty(data, "signature"), "version") != "1.5" ||
            ReadProperty(data, "count").ValueKind != JsonValueKind.Number ||
            !ReadProperty(data, "count").TryGetInt32(out var count) || count is < 0 or > 1000)
            throw new FormatException("Unexpected CAD response.");
        if (count == 0) return new(start, end, 0, []);
        var fields = ReadProperty(data, "fields");
        var rows = ReadProperty(data, "data");
        if (fields.ValueKind != JsonValueKind.Array || rows.ValueKind != JsonValueKind.Array ||
            rows.GetArrayLength() != count) throw new FormatException("Invalid CAD rows.");
        var names = fields.EnumerateArray().Select(field => field.ValueKind == JsonValueKind.String ? field.GetString() : null).ToArray();
        int Index(string name)
        {
            var index = Array.IndexOf(names, name);
            return index >= 0 ? index : throw new FormatException("Missing CAD field.");
        }
        string? Value(JsonElement row, string name)
        {
            var field = row[Index(name)];
            return field.ValueKind == JsonValueKind.String ? field.GetString() : null;
        }
        double? Numeric(JsonElement row, string name) =>
            double.TryParse(Value(row, name), NumberStyles.Float, CultureInfo.InvariantCulture, out var value) &&
            double.IsFinite(value) && value >= 0 ? value : null;
        double Required(JsonElement row, string name) => Numeric(row, name) ?? throw new FormatException("Invalid CAD number.");
        var items = new List<CloseApproach>(count);
        foreach (var row in rows.EnumerateArray())
        {
            if (row.ValueKind != JsonValueKind.Array || row.GetArrayLength() != names.Length)
                throw new FormatException("Invalid CAD record.");
            var designation = Value(row, "des")?.Trim();
            var date = Value(row, "cd");
            var orbit = Value(row, "orbit_id");
            if (string.IsNullOrWhiteSpace(designation) || string.IsNullOrWhiteSpace(date) || string.IsNullOrWhiteSpace(orbit))
                throw new FormatException("Incomplete CAD record.");
            items.Add(new(designation, Value(row, "fullname")?.Trim() ?? designation, orbit, Required(row, "jd"),
                date, Required(row, "dist"), Required(row, "dist_min"), Required(row, "dist_max"),
                Required(row, "v_rel"), Numeric(row, "diameter")));
        }
        var total = ReadProperty(data, "total");
        return new(start, end, total.ValueKind == JsonValueKind.Number && total.TryGetInt32(out var value) && value >= count
            ? value : count, items.ToArray());
    }

    private static AsteroidMatch[] Parse(JsonElement data)
    {
        var signature = ReadProperty(data, "signature");
        var version = ReadString(signature, "version");
        // The service currently omits its signature on these no-match responses.
        if (ReadString(data, "message") is "specified object was not found" or "specified NEO was not found" &&
            (version is null or "1.3")) return [];
        if (version != "1.3") throw new FormatException("Unsupported SBDB version.");

        var item = ReadProperty(data, "object");
        if (item.ValueKind == JsonValueKind.Object)
        {
            if (ReadProperty(item, "neo").ValueKind != JsonValueKind.True ||
                ReadString(item, "kind") is not ("an" or "au")) return [];
            var id = ReadString(item, "spkid");
            var designation = ReadString(item, "des");
            var name = ReadString(item, "fullname")?.Trim();
            if (string.IsNullOrWhiteSpace(name) || string.IsNullOrWhiteSpace(designation))
                throw new FormatException("Missing asteroid identification.");
            var orbit = ReadProperty(data, "orbit");
            var epoch = Number(orbit, "epoch");
            var eccentricity = Element(orbit, "e");
            var inclination = Element(orbit, "i");
            var semiMajorAxis = Element(orbit, "a");
            bool? pha = ReadProperty(item, "pha").ValueKind switch
            {
                JsonValueKind.True => true,
                JsonValueKind.False => false,
                _ => null
            };
            return [new(name, designation, id is { Length: > 0 and <= 12 } && id.All(char.IsAsciiDigit) ? id : null, pha,
                ReadString(ReadProperty(item, "orbit_class"), "name"), epoch is > 0 ? epoch : null,
                eccentricity is >= 0 ? eccentricity : null, inclination is >= 0 and <= 180 ? inclination : null,
                semiMajorAxis is not 0 ? semiMajorAxis : null,
                Element(orbit, "om"), Element(orbit, "w"), Element(orbit, "ma"), Element(orbit, "per"))];
        }

        var alternatives = ReadProperty(data, "list");
        if (alternatives.ValueKind != JsonValueKind.Array)
            throw new FormatException("Unexpected SBDB data.");
        return alternatives.EnumerateArray()
            .Select(row => (Name: ReadString(row, "name"), Designation: ReadString(row, "pdes")))
            .Where(row => !string.IsNullOrWhiteSpace(row.Name) && row.Designation is not null && IsValidQuery(row.Designation))
            .Take(20)
            .Select(row => new AsteroidMatch(row.Name!.Trim(), row.Designation!, null, null, null, null))
            .ToArray();
    }

    private static JsonElement ReadProperty(JsonElement data, string key) =>
        data.ValueKind == JsonValueKind.Object && data.TryGetProperty(key, out var value) ? value : default;

    private static string? ReadString(JsonElement data, string key) =>
        ReadProperty(data, key) is { ValueKind: JsonValueKind.String } value ? value.GetString() : null;

    private static double? Number(JsonElement data, string key) =>
        double.TryParse(ReadString(data, key), NumberStyles.Float, CultureInfo.InvariantCulture, out var value) &&
        double.IsFinite(value) ? value : null;

    private static double? Element(JsonElement orbit, string key)
    {
        var elements = ReadProperty(orbit, "elements");
        return elements.ValueKind == JsonValueKind.Array
            ? Number(elements.EnumerateArray().FirstOrDefault(row => ReadString(row, "name") == key), "value") : null;
    }

    public void Dispose()
    {
        cache.Dispose();
        requests.Dispose();
    }
}
