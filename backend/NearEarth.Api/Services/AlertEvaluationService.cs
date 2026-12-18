using NearEarth.Api.Models.Alerts;
using NearEarth.Api.Models.Dashboard;

namespace NearEarth.Api.Services;

public class AlertEvaluationService
{
    public List<NeoAlert> Evaluate(DashboardResponse dashboard, EmailAlertSettings settings, DateTimeOffset? now = null)
    {
        var current = now ?? DateTimeOffset.UtcNow;
        var alerts = new List<NeoAlert>();

        foreach (var item in dashboard.Objects)
        {
            if ((settings.HazardousOnly && !item.IsPotentiallyHazardous) ||
                item.MissDistanceLunar > settings.MaxDistanceLd ||
                item.DiameterAverageMeters < settings.MinDiameterMeters ||
                item.VelocityKilometersPerSecond < settings.MinVelocityKmS ||
                !MatchesObject(item, settings.ObjectQuery)) continue;

            if (settings.EnableVeryClose && item.MissDistanceLunar <= settings.VeryCloseMaxLd)
            {
                alerts.Add(new NeoAlert
                {
                    AlertId = BuildAlertId(item.Id, item.CloseApproachDate, AlertRuleType.VeryClose),
                    RuleType = AlertRuleType.VeryClose,
                    ObjectId = item.Id,
                    ObjectName = item.Name,
                    CloseApproachDate = item.CloseApproachDate,
                    MissDistanceLunar = item.MissDistanceLunar,
                    DiameterAverageMeters = item.DiameterAverageMeters,
                    VelocityKilometersPerSecond = item.VelocityKilometersPerSecond,
                    IsPotentiallyHazardous = item.IsPotentiallyHazardous,
                    ReasonEn = $"Object passed within {settings.VeryCloseMaxLd} LD from Earth.",
                    ReasonPl = $"Obiekt przeleciał w odległości do {settings.VeryCloseMaxLd} LD od Ziemi.",
                    Severity = "High"
                });
            }

            if (settings.EnableLargeObject && item.DiameterAverageMeters >= settings.LargeMinDiameterMeters)
            {
                alerts.Add(new NeoAlert
                {
                    AlertId = BuildAlertId(item.Id, item.CloseApproachDate, AlertRuleType.LargeObject),
                    RuleType = AlertRuleType.LargeObject,
                    ObjectId = item.Id,
                    ObjectName = item.Name,
                    CloseApproachDate = item.CloseApproachDate,
                    MissDistanceLunar = item.MissDistanceLunar,
                    DiameterAverageMeters = item.DiameterAverageMeters,
                    VelocityKilometersPerSecond = item.VelocityKilometersPerSecond,
                    IsPotentiallyHazardous = item.IsPotentiallyHazardous,
                    ReasonEn = $"Estimated object diameter is at least {settings.LargeMinDiameterMeters} meters.",
                    ReasonPl = $"Szacowana średnica obiektu wynosi co najmniej {settings.LargeMinDiameterMeters} metrów.",
                    Severity = "Medium"
                });
            }

            if (settings.EnablePotentiallyHazardous && item.IsPotentiallyHazardous)
            {
                alerts.Add(new NeoAlert
                {
                    AlertId = BuildAlertId(item.Id, item.CloseApproachDate, AlertRuleType.PotentiallyHazardous),
                    RuleType = AlertRuleType.PotentiallyHazardous,
                    ObjectId = item.Id,
                    ObjectName = item.Name,
                    CloseApproachDate = item.CloseApproachDate,
                    MissDistanceLunar = item.MissDistanceLunar,
                    DiameterAverageMeters = item.DiameterAverageMeters,
                    VelocityKilometersPerSecond = item.VelocityKilometersPerSecond,
                    IsPotentiallyHazardous = item.IsPotentiallyHazardous,
                    ReasonEn = "NASA marked this object as potentially hazardous.",
                    ReasonPl = "NASA oznaczyła ten obiekt jako potencjalnie niebezpieczny.",
                    Severity = "High"
                });
            }
            if (settings.AlertMinimumVelocityKmS is double speed && item.VelocityKilometersPerSecond >= speed)
                alerts.Add(CreateRuleAlert(item, AlertRuleType.HighVelocity,
                    $"Relative velocity is at least {speed} km/s.", $"Prędkość względna wynosi co najmniej {speed} km/s."));
            if (settings.AlertUpcomingWithinDays is int days && item.CloseApproachEpochMs is long epoch &&
                epoch > current.ToUnixTimeMilliseconds() && epoch <= current.AddDays(days).ToUnixTimeMilliseconds())
                alerts.Add(CreateRuleAlert(item, AlertRuleType.UpcomingApproach,
                    $"Approach is expected within {days} days.", $"Przelot jest przewidywany w ciągu {days} dni."));
        }

        return alerts
            .OrderBy(x => x.MissDistanceLunar)
            .ThenByDescending(x => x.Severity)
            .ToList();
    }

    private static NeoAlert CreateRuleAlert(DashboardNeoItem item, AlertRuleType rule, string reasonEn, string reasonPl) => new()
    {
        AlertId = BuildAlertId(item.Id, item.CloseApproachDate, rule),
        RuleType = rule,
        ObjectId = item.Id,
        ObjectName = item.Name,
        CloseApproachDate = item.CloseApproachDate,
        MissDistanceLunar = item.MissDistanceLunar,
        DiameterAverageMeters = item.DiameterAverageMeters,
        VelocityKilometersPerSecond = item.VelocityKilometersPerSecond,
        IsPotentiallyHazardous = item.IsPotentiallyHazardous,
        ReasonEn = reasonEn,
        ReasonPl = reasonPl,
        Severity = "Medium"
    };

    private static bool MatchesObject(DashboardNeoItem item, string? query)
    {
        if (string.IsNullOrWhiteSpace(query)) return true;
        var terms = query.Split(',', StringSplitOptions.TrimEntries | StringSplitOptions.RemoveEmptyEntries);
        return terms.Length == 0 || terms.Any(term =>
            item.Id.Equals(term, StringComparison.OrdinalIgnoreCase) ||
            item.Name.Contains(term, StringComparison.OrdinalIgnoreCase));
    }

    internal static string BuildAlertId(string objectId, string date, AlertRuleType ruleType)
    {
        return $"{objectId}_{date}_{ruleType}";
    }
}
