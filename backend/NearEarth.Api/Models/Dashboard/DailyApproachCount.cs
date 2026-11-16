namespace NearEarth.Api.Models.Dashboard;

public class DailyApproachCount
{
    public string Date { get; set; } = "";
    public int Count { get; set; }
    public int HazardousCount { get; set; }
}