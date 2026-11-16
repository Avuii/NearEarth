using NearEarth.Api.Models.Dashboard;

namespace NearEarth.Api.Services;

public class AutomaticAlertProcessor(
    AlertSubscriptionStore subscriptions,
    DashboardService dashboardService,
    AlertEvaluationService evaluationService,
    NotificationService notificationService,
    ILogger<AutomaticAlertProcessor> logger)
{
    public async Task CheckDueAsync(TimeSpan interval, CancellationToken cancellationToken)
    {
        var feeds = new Dictionary<(string Date, int Days), Task<DashboardResponse>>();
        var startedAtUtc = DateTime.UtcNow;
        foreach (var subscription in subscriptions.GetDue(startedAtUtc, interval))
        {
            cancellationToken.ThrowIfCancellationRequested();
            try
            {
                var settings = subscription.Settings;
                var localDate = TimeZoneInfo.ConvertTimeFromUtc(startedAtUtc, TimeZoneInfo.FindSystemTimeZoneById(settings.TimeZoneId));
                var key = (localDate.ToString("yyyy-MM-dd"), settings.Days);
                if (!feeds.TryGetValue(key, out var feed))
                {
                    feed = dashboardService.GetDashboardRangeAsync(key.Item1, settings.Days,
                        forceRefresh: true, cancellationToken: cancellationToken);
                    feeds.Add(key, feed);
                }

                var dashboard = await feed;
                var current = subscriptions.Get(subscription.Id);
                if (current == null || !current.Enabled || current.UpdatedAtUtc != subscription.UpdatedAtUtc) continue;

                var alerts = evaluationService.Evaluate(dashboard, settings);
                var result = await notificationService.SendDigestAsync(alerts, settings, cancellationToken, () =>
                {
                    var latest = subscriptions.Get(subscription.Id);
                    return latest?.Enabled == true && latest.UpdatedAtUtc == subscription.UpdatedAtUtc;
                });
                subscriptions.CompleteCheck(subscription, startedAtUtc, result?.Success == true,
                    result?.Success == false ? result.Message : null);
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
