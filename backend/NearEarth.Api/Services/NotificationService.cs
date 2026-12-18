using NearEarth.Api.Models.Alerts;

namespace NearEarth.Api.Services;

public class NotificationService
{
    private readonly EmailNotificationSender _emailSender;
    private readonly NotificationHistoryService _historyService;

    public NotificationService(
        EmailNotificationSender emailSender,
        NotificationHistoryService historyService)
    {
        _emailSender = emailSender;
        _historyService = historyService;
    }

    public async Task<List<NotificationResult>> SendEmailAlertsAsync(
        List<NeoAlert> alerts,
        EmailAlertSettings settings,
        CancellationToken cancellationToken = default,
        Func<bool>? shouldContinue = null)
    {
        await _historyService.DeliveryLock.WaitAsync(cancellationToken);
        try
        {
            return await SendPendingAlertsAsync(alerts, settings, cancellationToken, shouldContinue);
        }
        finally
        {
            _historyService.DeliveryLock.Release();
        }
    }

    public async Task<NotificationResult?> SendDigestAsync(
        List<NeoAlert> alerts, EmailAlertSettings settings, CancellationToken cancellationToken,
        Func<bool>? shouldContinue = null)
    {
        await _historyService.DeliveryLock.WaitAsync(cancellationToken);
        try
        {
            var recipient = settings.Email.Trim().ToLowerInvariant();
            var pending = alerts.Where(alert => alert.RuleType != AlertRuleType.PlanetaryKp)
                .GroupBy(alert => (alert.ObjectId, alert.CloseApproachDate))
                .Select(group => CombineRules(group.ToList()))
                .Where(alert => !_historyService.WasSent(ApproachKey(recipient, alert)) &&
                    !Enum.GetValues<AlertRuleType>().Any(rule => _historyService.WasSent(
                        $"{recipient}_{AlertEvaluationService.BuildAlertId(alert.ObjectId, alert.CloseApproachDate, rule)}")))
                .ToList();
            pending.AddRange(alerts.Where(alert => alert.RuleType == AlertRuleType.PlanetaryKp)
                .DistinctBy(alert => alert.AlertId)
                .Where(alert => !_historyService.WasSent(DeliveryKey(recipient, alert))));
            if (pending.Count == 0 || shouldContinue?.Invoke() == false) return null;
            var result = await _emailSender.SendDigestAsync(pending, settings.Email, settings.Language, cancellationToken);
            if (result.Success) _historyService.MarkAsSent(pending.Select(alert => (DeliveryKey(recipient, alert), alert)));
            return result;
        }
        finally
        {
            _historyService.DeliveryLock.Release();
        }
    }

    private static NeoAlert CombineRules(List<NeoAlert> matches)
    {
        var alert = AlertStorage.Copy(matches[0]);
        alert.AlertId = $"approach_{alert.ObjectId}_{alert.CloseApproachDate}";
        alert.ReasonEn = string.Join(" ", matches.Select(item => item.ReasonEn).Distinct());
        alert.ReasonPl = string.Join(" ", matches.Select(item => item.ReasonPl).Distinct());
        if (matches.Any(item => item.Severity == "High")) alert.Severity = "High";
        return alert;
    }

    private static string ApproachKey(string recipient, NeoAlert alert) =>
        $"{recipient}_approach_{alert.ObjectId}_{alert.CloseApproachDate}";

    private static string DeliveryKey(string recipient, NeoAlert alert) => alert.RuleType == AlertRuleType.PlanetaryKp
        ? $"{recipient}_{alert.AlertId}" : ApproachKey(recipient, alert);

    private async Task<List<NotificationResult>> SendPendingAlertsAsync(
        List<NeoAlert> alerts,
        EmailAlertSettings settings,
        CancellationToken cancellationToken,
        Func<bool>? shouldContinue)
    {
        var results = new List<NotificationResult>();

        var attemptedCount = 0;

        foreach (var alert in alerts)
        {
            cancellationToken.ThrowIfCancellationRequested();
            if (shouldContinue != null && !shouldContinue()) break;
            if (attemptedCount >= settings.MaxEmailsPerCheck)
            {
                break;
            }

            var recipient = settings.Email.Trim().ToLowerInvariant();
            var key = $"{recipient}_{alert.AlertId}";

            if (_historyService.WasSent(key) || _historyService.WasSent(ApproachKey(recipient, alert)))
            {
                results.Add(new NotificationResult
                {
                    Success = true,
                    Skipped = true,
                    AlertId = alert.AlertId,
                    Message = "Alert already sent"
                });

                continue;
            }

            if (attemptedCount > 0)
            {
                await Task.Delay(TimeSpan.FromSeconds(1), cancellationToken);
            }

            attemptedCount++;
            if (shouldContinue != null && !shouldContinue()) break;
            var result = await _emailSender.SendAsync(alert, settings.Email, settings.Language, cancellationToken);

            results.Add(result);

            if (result.Success)
            {
                _historyService.MarkAsSent(key, alert);
            }
        }

        return results;
    }
}
