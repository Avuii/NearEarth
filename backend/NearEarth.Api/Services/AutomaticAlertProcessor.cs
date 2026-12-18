using NearEarth.Api.Features;
using NearEarth.Api.Models.Alerts;
using NearEarth.Api.Models.Dashboard;

namespace NearEarth.Api.Services;

public class AutomaticAlertProcessor(
    AlertSubscriptionStore subscriptions,
    DashboardService dashboardService,
    AlertEvaluationService evaluationService,
    NotificationService notificationService,
    ILogger<AutomaticAlertProcessor> logger,
    SpaceWeather? weather = null,
    TimeProvider? clock = null)
{
    public async Task CheckDueAsync(TimeSpan interval, CancellationToken cancellationToken)
    {
        var feeds = new Dictionary<(string Date, int Days), Task<DashboardResponse>>();
        var startedAtUtc = (clock ?? TimeProvider.System).GetUtcNow().UtcDateTime;
        Task<SourceSnapshot<SpaceWeather.ProductData>>? kpFeed = null;
        Task<SourceSnapshot<SpaceWeather.ProductData>>? scalesFeed = null;
        foreach (var subscription in subscriptions.GetDue(startedAtUtc, interval))
        {
            cancellationToken.ThrowIfCancellationRequested();
            try
            {
                var settings = subscription.Settings;
                var alerts = new List<NeoAlert>();
                var sourceFailed = false;
                if (settings.HasAsteroidRules())
                {
                    var localDate = TimeZoneInfo.ConvertTimeFromUtc(startedAtUtc, TimeZoneInfo.FindSystemTimeZoneById(settings.TimeZoneId));
                    var key = (localDate.ToString("yyyy-MM-dd"), settings.Days);
                    if (!feeds.TryGetValue(key, out var feed))
                    {
                        feed = dashboardService.GetDashboardRangeAsync(key.Item1, settings.Days,
                            forceRefresh: true, cancellationToken: cancellationToken);
                        feeds.Add(key, feed);
                    }

                    try { alerts.AddRange(evaluationService.Evaluate(await feed, settings, startedAtUtc)); }
                    catch (Exception ex) when (settings.HasWeatherRules() && !cancellationToken.IsCancellationRequested &&
                        ex is HttpRequestException or IOException or System.Text.Json.JsonException or OperationCanceledException)
                    {
                        sourceFailed = true;
                    }
                }
                if (settings.MinimumKp is double threshold)
                {
                    kpFeed ??= weather?.GetAsync("kp", cancellationToken);
                    var snapshot = kpFeed is null ? null : await kpFeed;
                    var observation = snapshot is { Status: "available", Data: not null }
                        ? PlanetaryKpObservation.Latest(snapshot.Data.Value, startedAtUtc) : null;
                    if (observation is null) sourceFailed = true;
                    else if (observation.Kp >= threshold) alerts.Add(observation.CreateAlert(startedAtUtc));
                }
                if (settings.HasScaleRules())
                {
                    scalesFeed ??= weather?.GetAsync("scales", cancellationToken);
                    var snapshot = scalesFeed is null ? null : await scalesFeed;
                    foreach (var (scale, minimum) in new[] { ("R", settings.MinimumRadioBlackout),
                        ("S", settings.MinimumSolarRadiation), ("G", settings.MinimumGeomagneticStorm) })
                    {
                        if (!minimum.HasValue) continue;
                        var observation = snapshot is { Status: "available", Data: not null }
                            ? NoaaScaleObservation.Read(snapshot.Data.Value, scale, startedAtUtc) : null;
                        if (observation is null) sourceFailed = true;
                        else if (observation.Level >= minimum.Value) alerts.Add(observation.CreateAlert(startedAtUtc));
                    }
                }
                cancellationToken.ThrowIfCancellationRequested();
                var current = subscriptions.Get(subscription.Id);
                if (current == null || !current.Enabled || current.UpdatedAtUtc != subscription.UpdatedAtUtc) continue;

                var result = await notificationService.SendDigestAsync(alerts, settings, cancellationToken, () =>
                {
                    var latest = subscriptions.Get(subscription.Id);
                    return latest?.Enabled == true && latest.UpdatedAtUtc == subscription.UpdatedAtUtc;
                });
                var error = result?.Success == false ? result.Message : sourceFailed
                    ? settings.Language == "pl" ? "Brak aktualnych danych z części źródeł. Sprawdzimy ponownie." :
                        "Fresh data was unavailable from one or more sources. The check will retry."
                    : null;
                subscriptions.CompleteCheck(subscription, startedAtUtc, result?.Success == true, error);
            }
            catch (OperationCanceledException) when (cancellationToken.IsCancellationRequested)
            {
                throw;
            }
            catch (Exception)
            {
                logger.LogWarning("Automatic email alert check failed for subscription {SubscriptionId}.", subscription.Id);
                subscriptions.CompleteCheck(subscription, startedAtUtc, false, subscription.Settings.Language == "pl"
                    ? "Nie udało się sprawdzić alertów. Kolejna próba nastąpi automatycznie."
                    : "Could not check alerts. The next attempt will run automatically.");
            }
        }
    }
}
