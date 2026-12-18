using System.Globalization;
using System.Net;
using System.Net.Http.Json;
using System.Text.Json;
using Microsoft.Extensions.Caching.Memory;

namespace NearEarth.Api.Features;

public sealed record AsteroidMatch(string Name, string Designation, string? SpkId, bool? PotentiallyHazardous,
    string? OrbitClass, double? EpochJdTdb, double? Eccentricity = null,
    double? InclinationDeg = null, double? SemiMajorAxisAu = null);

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

    public async Task<SourceSnapshot<AsteroidMatch[]>?> FindAsync(string query, CancellationToken cancellationToken)
    {
        if (cache.TryGetValue(query, out SourceSnapshot<AsteroidMatch[]>? cached)) return cached;
        // SSD fair use allows a single in-flight request. Reject excess work instead of queueing keystrokes.
        if (!await requests.WaitAsync(0, cancellationToken)) return null;
        try
        {
            if (cache.TryGetValue(query, out cached)) return cached;
            if (clock.GetUtcNow() < nextRequest) return null;

            using var client = clients.CreateClient("JplSbdb");
            // Numbered asteroids accept short IAU numbers as designations. An explicit SPK prefix disambiguates an ID.
            var spk = query.StartsWith("spk ", StringComparison.OrdinalIgnoreCase) && query.Length > 4 &&
                query.AsSpan(4).IndexOfAnyExceptInRange('0', '9') < 0;
            var parameter = spk ? "spk=" + query[4..] : "sstr=" + Uri.EscapeDataString(query);
            using var response = await client.GetAsync("https://ssd-api.jpl.nasa.gov/sbdb.api?neo=1&" + parameter, cancellationToken);
            if (!response.IsSuccessStatusCode && response.StatusCode != HttpStatusCode.MultipleChoices &&
                response.StatusCode != HttpStatusCode.NotFound)
            {
                nextRequest = clock.GetUtcNow() + TimeSpan.FromMinutes(1);
                if (response.Headers.RetryAfter?.Date is { } date && date > nextRequest) nextRequest = date;
                if (response.Headers.RetryAfter?.Delta is { } delay && delay > TimeSpan.FromMinutes(1))
                    nextRequest = clock.GetUtcNow() + delay;
                return null;
            }

            var product = await response.Content.ReadFromJsonAsync<JsonElement>(cancellationToken);
            var result = new SourceSnapshot<AsteroidMatch[]>(Documentation, clock.GetUtcNow(), "available", Parse(product));
            cache.Set(query, result, new MemoryCacheEntryOptions().SetSize(1).SetAbsoluteExpiration(TimeSpan.FromHours(1)));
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
                semiMajorAxis is not 0 ? semiMajorAxis : null)];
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
