using System.Globalization;
using System.Text.Json;
using NearEarth.Api.Models.Alerts;

namespace NearEarth.Api.Features;

public sealed record NoaaScaleObservation(DateTimeOffset EpochUtc, string Scale, int Level)
{
    public static NoaaScaleObservation? Read(JsonElement product, string scale, DateTimeOffset now)
    {
        if (product.ValueKind != JsonValueKind.Object || !product.TryGetProperty("0", out var current) ||
            current.ValueKind != JsonValueKind.Object || !current.TryGetProperty("DateStamp", out var date) ||
            date.ValueKind != JsonValueKind.String || !current.TryGetProperty("TimeStamp", out var time) ||
            time.ValueKind != JsonValueKind.String ||
            !DateTimeOffset.TryParseExact($"{date.GetString()} {time.GetString()}", "yyyy-MM-dd HH:mm:ss",
                CultureInfo.InvariantCulture, DateTimeStyles.AssumeUniversal, out var epoch) ||
            epoch > now || now - epoch > TimeSpan.FromHours(6) ||
            !current.TryGetProperty(scale, out var entry) || entry.ValueKind != JsonValueKind.Object ||
            !entry.TryGetProperty("Scale", out var value)) return null;

        var level = 0;
        var parsed = value.ValueKind == JsonValueKind.Number ? value.TryGetInt32(out level)
            : value.ValueKind == JsonValueKind.String && int.TryParse(value.GetString(), NumberStyles.None,
                CultureInfo.InvariantCulture, out level);
        return parsed && level is >= 0 and <= 5 ? new(epoch, scale, level) : null;
    }

    public NeoAlert CreateAlert(DateTime now) => new()
    {
        // The product timestamp updates independently of an event. Deduplicate each observed level per UTC day.
        AlertId = $"weather_scale_{Scale}{Level}_{EpochUtc:yyyy-MM-dd}",
        RuleType = AlertRuleType.NoaaScale,
        ObjectName = $"NOAA SWPC · {Scale}{Level}",
        ObservedAtUtc = EpochUtc,
        CreatedAtUtc = now,
        ReasonEn = $"Latest observed NOAA scale: {Scale}{Level}.",
        ReasonPl = $"Najnowszy zaobserwowany poziom skali NOAA: {Scale}{Level}.",
        Severity = Level >= 3 ? "High" : "Warning"
    };
}
