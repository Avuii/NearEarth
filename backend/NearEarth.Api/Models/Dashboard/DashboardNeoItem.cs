namespace NearEarth.Api.Models.Dashboard;

public class DashboardNeoItem
{
    public string Id { get; set; } = "";
    public string Name { get; set; } = "";
    public string NasaJplUrl { get; set; } = "";
    public string CloseApproachDate { get; set; } = "";
    public string CloseApproachDateFull { get; set; } = "";
    public long? CloseApproachEpochMs { get; set; }
    public double AbsoluteMagnitudeH { get; set; }
    public double DiameterMinMeters { get; set; }
    public double DiameterMaxMeters { get; set; }
    public double DiameterAverageMeters { get; set; }
    public double VelocityKilometersPerHour { get; set; }
    public double VelocityKilometersPerSecond { get; set; }
    public double MissDistanceKilometers { get; set; }
    public double MissDistanceLunar { get; set; }
    public double MissDistanceAstronomical { get; set; }
    public bool IsPotentiallyHazardous { get; set; }
    public string OrbitingBody { get; set; } = "";
}
