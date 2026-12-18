using System.Globalization;
using System.Text.Json;
using NearEarth.Api.Models.Alerts;

namespace NearEarth.Api.Features;

public sealed record PlanetaryKpObservation(DateTimeOffset EpochUtc, double Kp)
{
    public static PlanetaryKpObservation? Latest(JsonElement rows, DateTimeOffset now)
    {
        PlanetaryKpObservation? latest = null;
        if (rows.ValueKind != JsonValueKind.Array) return null;
        foreach (var row in rows.EnumerateArray())
        {
            if (row.ValueKind != JsonValueKind.Object || !row.TryGetProperty("Kp", out var value) ||
                value.ValueKind != JsonValueKind.Number || !value.TryGetDouble(out var kp) || !double.IsFinite(kp) || kp is < 0 or > 9 ||
                !row.TryGetProperty("time_tag", out var timestamp) || timestamp.ValueKind != JsonValueKind.String ||
                !DateTimeOffset.TryParse(timestamp.GetString(), CultureInfo.InvariantCulture,
                    DateTimeStyles.AssumeUniversal | DateTimeStyles.AdjustToUniversal, out var epoch) ||
                epoch > now || now - epoch > TimeSpan.FromHours(6) || latest?.EpochUtc >= epoch)
                continue;
            latest = new(epoch, kp);
        }
        return latest;
    }

    public NeoAlert CreateAlert(DateTime now) => new()
    {
        AlertId = $"weather_kp_{EpochUtc.ToUnixTimeSeconds()}",
        RuleType = AlertRuleType.PlanetaryKp,
        ObjectName = "NOAA SWPC · Kp",
        ObservedAtUtc = EpochUtc,
        CreatedAtUtc = now,
        ReasonEn = $"Estimated planetary Kp reached {Kp.ToString("0.##", CultureInfo.InvariantCulture)}.",
        ReasonPl = $"Szacowany planetarny indeks Kp osiągnął {Kp.ToString("0.##", CultureInfo.GetCultureInfo("pl-PL"))}.",
        Severity = Kp >= 7 ? "High" : "Warning"
    };
}
