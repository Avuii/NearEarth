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
    TimeProvider? clock = null,
    ChannelNotificationService? channels = null)
{
    public async Task CheckDueAsync(TimeSpan interval, CancellationToken cancellationToken)
    {
        var feeds = new Dictionary<(string Date, int Days), Task<DashboardResponse>>();
        var startedAtUtc = (clock ?? TimeProvider.System).GetUtcNow().UtcDateTime;
        await CheckDuePassesAsync(cancellationToken);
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

                bool CanSend()
                {
                    var latest = subscriptions.Get(subscription.Id);
                    return latest?.Enabled == true && latest.UpdatedAtUtc == subscription.UpdatedAtUtc;
                }
                var result = settings.EmailEnabled ? await notificationService.SendDigestAsync(alerts, settings, cancellationToken, CanSend) : null;
                var remote = channels is null ? null : await channels.SendAsync(subscription, alerts, cancellationToken, CanSend);
                var error = result?.Success == false ? result.Message : remote?.Retryable == true
                    ? (settings.Language == "pl" ? "Nie udało się przekazać powiadomienia do jednego z dostawców." : "One notification provider did not accept the alert.") : sourceFailed
                    ? settings.Language == "pl" ? "Brak aktualnych danych z części źródeł. Sprawdzimy ponownie." :
                        "Fresh data was unavailable from one or more sources. The check will retry."
                    : null;
                subscriptions.CompleteCheck(subscription, startedAtUtc, result?.Success == true || remote?.NewlyAccepted == true, error);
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

    public async Task CheckDuePassesAsync(CancellationToken cancellationToken)
    {
        var sourceClock = clock ?? TimeProvider.System;
        var due = subscriptions.GetDuePassReminders(sourceClock.GetUtcNow().UtcDateTime);
        foreach (var subscription in due)
        {
            foreach (var reminder in subscription.PassReminders)
            {
                cancellationToken.ThrowIfCancellationRequested();
                var now = sourceClock.GetUtcNow().UtcDateTime;
                var recipient = subscription.Settings.Email;
                if (reminder.RiseAtUtc <= now)
                {
                    subscriptions.CompletePass(subscription.Id, reminder.Id, recipient, now, false, null);
                    continue;
                }

                bool CanSend() => subscriptions.CanSendPass(subscription.Id, reminder.Id, recipient, sourceClock.GetUtcNow().UtcDateTime);
                if (!CanSend()) continue;
                try
                {
                    var settings = AlertStorage.Copy(subscription.Settings);
                    settings.Language = reminder.Language;
                    var alert = reminder.CreateAlert(now);
                    var result = settings.EmailEnabled ? (await notificationService.SendEmailAlertsAsync([alert],
                        settings, cancellationToken, CanSend)).FirstOrDefault() : null;
                    var remote = channels is null ? null : await channels.SendAsync(subscription, [alert], cancellationToken, CanSend);
                    if (result is null && remote?.Attempted != true) continue;
                    var failed = result?.Success == false || remote?.Retryable == true;
                    var accepted = result?.Success == true || remote?.Accepted == true;
                    var status = remote?.Unknown == true ? "unknown" : "failed";
                    var completed = accepted && !failed && remote?.Incomplete != true;
                    subscriptions.CompletePass(subscription.Id, reminder.Id, recipient, sourceClock.GetUtcNow().UtcDateTime,
                        completed, failed ? "A notification provider did not accept the reminder. A retry is scheduled before the pass." :
                        !completed ? "Acceptance by all notification providers was not confirmed." : null,
                        !failed && !completed ? status : null, accepted);
                }
                catch (Exception ex) when (ex is not OperationCanceledException || !cancellationToken.IsCancellationRequested)
                {
                    logger.LogWarning("Satellite pass reminder failed for subscription {SubscriptionId}.", subscription.Id);
                    subscriptions.CompletePass(subscription.Id, reminder.Id, recipient, sourceClock.GetUtcNow().UtcDateTime, false,
                        "Email reminder could not be sent. A retry is scheduled before the pass.");
                }
            }
        }
    }
}
