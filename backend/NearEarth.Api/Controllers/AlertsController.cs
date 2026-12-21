using Microsoft.AspNetCore.Mvc;
using Microsoft.AspNetCore.RateLimiting;
using NearEarth.Api.Features;
using NearEarth.Api.Models.Alerts;
using NearEarth.Api.Services;

namespace NearEarth.Api.Controllers;

[ApiController]
[Route("api/alerts")]
public class AlertsController : ControllerBase
{
    private readonly DashboardService _dashboardService;
    private readonly AlertEvaluationService _alertEvaluationService;
    private readonly NotificationService _notificationService;
    private readonly NotificationHistoryService _historyService;

    public AlertsController(
        DashboardService dashboardService,
        AlertEvaluationService alertEvaluationService,
        NotificationService notificationService,
        NotificationHistoryService historyService)
    {
        _dashboardService = dashboardService;
        _alertEvaluationService = alertEvaluationService;
        _notificationService = notificationService;
        _historyService = historyService;
    }

    [HttpPost("check")]
    public async Task<IActionResult> CheckAlerts([FromBody] EmailAlertSettings settings)
    {
        var error = AlertSettingsValidation.Normalize(settings);
        if (error != null) return BadRequest(new { message = error });

        var startDate = settings.StartDate;

        if (string.IsNullOrWhiteSpace(startDate))
        {
            startDate = TimeZoneInfo.ConvertTimeFromUtc(DateTime.UtcNow, TimeZoneInfo.FindSystemTimeZoneById(settings.TimeZoneId))
                .ToString("yyyy-MM-dd");
        }

        if (!DateTime.TryParse(startDate, out var parsedStartDate))
        {
            return BadRequest(new
            {
                message = "StartDate must use yyyy-MM-dd format"
            });
        }

        var dashboard = await _dashboardService.GetDashboardRangeAsync(
            parsedStartDate.ToString("yyyy-MM-dd"),
            settings.Days
        );

        var alerts = _alertEvaluationService.Evaluate(dashboard, settings);
        var results = await _notificationService.SendEmailAlertsAsync(alerts, settings);

        var response = new AlertCheckResponse
        {
            TotalAlertsFound = alerts.Count,
            SentCount = results.Count(x => x.Success && !x.Skipped),
            SkippedCount = results.Count(x => x.Skipped),
            LastSyncedAtUtc = dashboard.LastSyncedAtUtc,
            Alerts = alerts,
            Results = results
        };

        return Ok(response);
    }

    [HttpPost("preview")]
    [EnableRateLimiting("Monitoring")]
    public async Task<IActionResult> Preview([FromBody] EmailAlertSettings settings, [FromServices] SpaceWeather weather, CancellationToken token)
    {
        // Preview validates rule values without requiring an email recipient.
        settings.Email = "preview@example.invalid";
        var error = AlertSettingsValidation.Normalize(settings);
        if (error != null) return BadRequest(new { message = error });
        var now = DateTimeOffset.UtcNow;
        var alerts = new List<NeoAlert>();
        var sources = new Dictionary<string, string>();
        if (settings.HasAsteroidRules())
        {
            try
            {
                var date = TimeZoneInfo.ConvertTime(now, TimeZoneInfo.FindSystemTimeZoneById(settings.TimeZoneId)).ToString("yyyy-MM-dd");
                var dashboard = await _dashboardService.GetDashboardRangeAsync(date, settings.Days, cancellationToken: token, allowArchivedFallback: true);
                sources["NASA NeoWs"] = dashboard.Status;
                alerts.AddRange(_alertEvaluationService.Evaluate(dashboard, settings, now));
            }
            catch (Exception ex) when (!token.IsCancellationRequested && ex is HttpRequestException or IOException or System.Text.Json.JsonException or OperationCanceledException) { sources["NASA NeoWs"] = "unavailable"; }
        }
        if (settings.MinimumKp is double threshold)
        {
            var snapshot = await weather.GetAsync("kp", token);
            var observation = snapshot is { Status: "available", Data: not null } ? PlanetaryKpObservation.Latest(snapshot.Data.Value, now.UtcDateTime) : null;
            sources["NOAA Kp"] = observation is null ? "unavailable" : "available";
            if (observation is not null && observation.Kp >= threshold) alerts.Add(observation.CreateAlert(now.UtcDateTime));
        }
        if (settings.HasScaleRules())
        {
            var snapshot = await weather.GetAsync("scales", token);
            foreach (var (scale, minimum) in new[] { ("R", settings.MinimumRadioBlackout), ("S", settings.MinimumSolarRadiation), ("G", settings.MinimumGeomagneticStorm) })
            {
                if (!minimum.HasValue) continue;
                var observation = snapshot is { Status: "available", Data: not null } ? NoaaScaleObservation.Read(snapshot.Data.Value, scale, now.UtcDateTime) : null;
                sources["NOAA " + scale] = observation is null ? "unavailable" : "available";
                if (observation is not null && observation.Level >= minimum.Value) alerts.Add(observation.CreateAlert(now.UtcDateTime));
            }
        }
        return Ok(new { alerts, sources });
    }

    [HttpGet("history")]
    public IActionResult GetHistory()
    {
        return Ok(_historyService.GetHistory().Where(alert => alert.RuleType != AlertRuleType.SatellitePass && alert.DeliveryChannel is null));
    }
}
