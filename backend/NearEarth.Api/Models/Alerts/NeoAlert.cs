namespace NearEarth.Api.Models.Alerts;

public class NeoAlert
{
    public string AlertId { get; set; } = "";
    public AlertRuleType RuleType { get; set; }
    public string ObjectId { get; set; } = "";
    public string ObjectName { get; set; } = "";
    public string CloseApproachDate { get; set; } = "";
    public double MissDistanceLunar { get; set; }
    public double DiameterAverageMeters { get; set; }
    public double VelocityKilometersPerSecond { get; set; }
    public bool IsPotentiallyHazardous { get; set; }
    public string ReasonEn { get; set; } = "";
    public string ReasonPl { get; set; } = "";
    public string Severity { get; set; } = "";
    public DateTimeOffset? ObservedAtUtc { get; set; }
    public DateTime CreatedAtUtc { get; set; } = DateTime.UtcNow;
    public string? DeliveryChannel { get; set; }
    public string? DeliveryStatus { get; set; }
    public string? ChannelDeliveryKey { get; set; }
    public bool IsWeatherAlert() => RuleType is AlertRuleType.PlanetaryKp or AlertRuleType.NoaaScale;
    public bool IsStandaloneAlert() => IsWeatherAlert() || RuleType == AlertRuleType.SatellitePass;
}
