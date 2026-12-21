namespace NearEarth.Api.Models.Alerts;

public sealed class SatellitePassReminder
{
    public string Id { get; set; } = "";
    public int NoradId { get; set; }
    public string Name { get; set; } = "";
    public string Language { get; set; } = "en";
    public DateTime RiseAtUtc { get; set; }
    public DateTime NextAttemptAtUtc { get; set; }
    public string Status { get; set; } = "pending";
    public DateTime? SentAtUtc { get; set; }
    public string? LastError { get; set; }

    public NeoAlert CreateAlert(DateTime nowUtc) => new()
    {
        AlertId = Id,
        RuleType = AlertRuleType.SatellitePass,
        ObjectId = NoradId.ToString(),
        ObjectName = Name,
        CloseApproachDate = RiseAtUtc.ToString("yyyy-MM-dd"),
        ObservedAtUtc = new DateTimeOffset(RiseAtUtc),
        CreatedAtUtc = nowUtc,
        Severity = "Info",
        ReasonEn = "Scheduled reminder of a geometric satellite pass predicted using SGP4. The predicted time may change with updated orbital elements.",
        ReasonPl = "Zaplanowane przypomnienie o geometrycznym przelocie satelity prognozowanym metodą SGP4. Czas prognozy może się zmienić po aktualizacji elementów orbitalnych."
    };
}

public sealed record SatellitePassReminderRequest(int NoradId, string Name, DateTimeOffset RiseAtUtc);
