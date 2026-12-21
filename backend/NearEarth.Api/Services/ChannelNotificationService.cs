using System.Security.Cryptography;
using System.Text;
using NearEarth.Api.Models.Alerts;

namespace NearEarth.Api.Services;

public sealed record ChannelDeliveryOutcome(bool Accepted, bool Retryable, bool Unknown, bool NewlyAccepted, bool Attempted, bool Incomplete);

public sealed class ChannelNotificationService(
    WebPushNotificationSender push,
    SmsNotificationSender sms,
    NotificationHistoryService history,
    AlertSubscriptionStore subscriptions,
    TimeProvider clock)
{
    public async Task<ChannelDeliveryOutcome> SendAsync(AlertSubscription subscription, IReadOnlyList<NeoAlert> alerts,
        CancellationToken token, Func<bool> shouldContinue)
    {
        if (alerts.Count == 0) return new(false, false, false, false, false, false);
        var outcomes = new List<ChannelSendResult>();
        await history.DeliveryLock.WaitAsync(token);
        try
        {
            if (subscription.PushRegistration is { } registration)
            {
                var result = await SendPendingAsync("push", registration.Endpoint, subscription, alerts,
                    (title, body, tag) => push.SendAsync(registration, title, body, tag, token), shouldContinue, token);
                if (result is not null) outcomes.Add(result);
            }
            if (subscription.SmsPhoneNumber is { } phone && subscription.SmsVerifiedAtUtc.HasValue)
            {
                var result = await SendPendingAsync("sms", phone, subscription, alerts,
                    (_, body, _) => sms.SendAsync(phone, SmsText(body, subscription.Settings.Language), token), shouldContinue, token);
                if (result is not null) outcomes.Add(result);
            }
        }
        finally { history.DeliveryLock.Release(); }
        return new(outcomes.Any(item => item.Accepted || item.Status == "already-accepted"), outcomes.Any(item => item.Retryable),
            outcomes.Any(item => item.Status == "unknown"), outcomes.Any(item => item.Accepted), outcomes.Count != 0,
            outcomes.Any(item => item.Status is not ("accepted" or "already-accepted")));
    }

    private async Task<ChannelSendResult?> SendPendingAsync(string channel, string destination, AlertSubscription subscription,
        IReadOnlyList<NeoAlert> alerts, Func<string, string, string, Task<ChannelSendResult>> send, Func<bool> shouldContinue, CancellationToken token)
    {
        token.ThrowIfCancellationRequested();
        var hash = Hash(destination);
        string Key(NeoAlert alert) => $"channel:{channel}:{hash}:{(alert.IsStandaloneAlert() ? alert.AlertId : $"approach_{alert.ObjectId}_{alert.CloseApproachDate}")}";
        var pending = alerts.GroupBy(Key).Select(group => group.First()).Where(alert => !history.WasSent(Key(alert))).ToList();
        if (!shouldContinue()) return null;
        if (pending.Count == 0) return alerts.Any(alert => history.GetChannelStatus(Key(alert)) == "accepted")
            ? new("already-accepted", "Already accepted by provider.") : new("unknown", "Previous acceptance could not be confirmed.");
        var current = subscriptions.Get(subscription.Id);
        if (current?.Enabled != true || (channel == "push" ? current.PushRegistration != subscription.PushRegistration :
            current.SmsPhoneNumber != destination || !current.SmsVerifiedAtUtc.HasValue)) return null;

        var language = subscription.Settings.Language;
        var title = language == "pl" ? "NearEarth · nowe powiadomienia" : "NearEarth · new notifications";
        var body = BuildBody(pending, language);
        var tag = Hash(string.Join("\n", pending.Select(Key).OrderBy(value => value, StringComparer.Ordinal)))[..24];
        var result = await send(title, body, tag);
        if (result.Terminal)
        {
            // An unconfirmed network outcome is recorded separately from an accepted delivery.
            // Retrying blindly could send the same SMS or push twice.
            history.RecordDeliveryOutcomes(pending.Select(alert =>
            {
                var copy = AlertStorage.Copy(alert);
                copy.DeliveryChannel = channel;
                copy.DeliveryStatus = result.Status;
                copy.ChannelDeliveryKey = Key(alert);
                copy.CreatedAtUtc = clock.GetUtcNow().UtcDateTime;
                return (Key(alert), copy);
            }));
        }
        subscriptions.RecordChannelDelivery(subscription.Id, channel, destination, result, pending.Count, clock.GetUtcNow().UtcDateTime);
        return result;
    }

    public async Task<ChannelSendResult> TestAsync(AlertSubscription subscription, string channel, CancellationToken token)
    {
        var title = "NearEarth";
        var body = subscription.Settings.Language == "pl" ? "Test powiadomień NearEarth." : "NearEarth notification test.";
        string destination;
        ChannelSendResult result;
        if (channel == "push" && subscription.PushRegistration is { } registration)
        {
            destination = registration.Endpoint;
            result = await push.SendAsync(registration, title, body, "nearearth-test", token);
        }
        else if (channel == "sms" && subscription.SmsPhoneNumber is { } phone && subscription.SmsVerifiedAtUtc.HasValue)
        {
            destination = phone;
            result = await sms.SendAsync(phone, SmsText(body, subscription.Settings.Language), token);
        }
        else return new("failed", "Channel is not enabled.");
        subscriptions.RecordChannelDelivery(subscription.Id, channel, destination, result, 0, clock.GetUtcNow().UtcDateTime);
        return result;
    }

    private static string BuildBody(IReadOnlyList<NeoAlert> alerts, string language)
    {
        var first = alerts[0];
        if (first.RuleType == AlertRuleType.SatellitePass && first.ObservedAtUtc is { } rise)
            return language == "pl" ? $"Przelot {first.ObjectName}: {rise:yyyy-MM-dd HH:mm} UTC (prognoza SGP4)." :
                $"Pass of {first.ObjectName}: {rise:yyyy-MM-dd HH:mm} UTC (SGP4 prediction).";
        var summary = language == "pl" ? $"{alerts.Count} nowych dopasowań. " : $"{alerts.Count} new matches. ";
        var text = summary + string.Join("; ", alerts.Take(2).Select(alert => alert.ObjectName));
        return text.Length <= 280 ? text : text[..277] + "...";
    }

    private static string SmsText(string body, string language)
    {
        // Keep the text short and use ASCII to avoid unnecessary Unicode SMS segments.
        var normalized = body.Replace('ł', 'l').Replace('Ł', 'L').Normalize(NormalizationForm.FormD);
        var clean = new string(normalized.Where(character => character <= 127 && !char.IsControl(character)).ToArray());
        if (clean.Length > 110) clean = clean[..107] + "...";
        return $"NearEarth: {clean} { (language == "pl" ? "STOP aby zrezygnowac." : "Reply STOP to opt out.")}";
    }

    private static string Hash(string value) => Convert.ToHexString(SHA256.HashData(Encoding.UTF8.GetBytes(value)));
}
