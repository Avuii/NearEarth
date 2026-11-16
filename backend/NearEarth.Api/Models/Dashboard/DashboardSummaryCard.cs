namespace NearEarth.Api.Models.Dashboard;

public class DashboardSummaryCard
{
    public int TotalObjects { get; set; }
    public int HazardousObjects { get; set; }
    public int SafeObjects { get; set; }
    public double AverageDistanceLunar { get; set; }
    public double AverageVelocityKilometersPerHour { get; set; }
}