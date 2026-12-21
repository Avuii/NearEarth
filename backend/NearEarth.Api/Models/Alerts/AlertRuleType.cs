namespace NearEarth.Api.Models.Alerts;

public enum AlertRuleType
{
    VeryClose = 1,
    LargeObject = 2,
    PotentiallyHazardous = 3,
    PlanetaryKp = 4,
    NoaaScale = 5,
    HighVelocity = 6,
    UpcomingApproach = 7,
    SatellitePass = 8
}
