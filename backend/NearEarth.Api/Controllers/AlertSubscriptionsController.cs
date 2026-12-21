using Microsoft.AspNetCore.Mvc;
using Microsoft.AspNetCore.RateLimiting;
using NearEarth.Api.Models.Alerts;
using NearEarth.Api.Services;

namespace NearEarth.Api.Controllers;

[ApiController]
[Route("api/alerts/subscriptions")]
public class AlertSubscriptionsController(AlertSubscriptionStore subscriptions, IConfiguration configuration) : ControllerBase
{
    [HttpGet("{id:guid}")]
    public IActionResult Get(Guid id)
    {
        var subscription = subscriptions.Get(id);
        return subscription == null ? NotFound() : Ok(ToResponse(subscription));
    }

    [HttpPost]
    public IActionResult Create([FromBody] EmailAlertSettings settings, [FromQuery] bool enabled = true) => Save(null, settings, enabled);

    [HttpPut("{id:guid}")]
    public IActionResult Update(Guid id, [FromBody] EmailAlertSettings settings, [FromQuery] bool enabled = true) => Save(id, settings, enabled);

    [HttpDelete("{id:guid}")]
    public IActionResult Disable(Guid id) => subscriptions.Disable(id) ? NoContent() : NotFound();

    [HttpGet("{id:guid}/passes")]
    public IActionResult Passes(Guid id)
    {
        var subscription = subscriptions.Get(id);
        return subscription is null ? NotFound() : Ok(subscription.PassReminders.OrderBy(item => item.RiseAtUtc));
    }

    [HttpPost("{id:guid}/passes")]
    [EnableRateLimiting("Monitoring")]
    public IActionResult SchedulePass(Guid id, [FromBody] SatellitePassReminderRequest request)
    {
        var now = DateTime.UtcNow;
        if (request.NoradId is < 1 or > 999999999 || string.IsNullOrWhiteSpace(request.Name) ||
            request.Name.Length > 120 || request.Name.Any(char.IsControl) ||
            request.RiseAtUtc.UtcDateTime <= now || request.RiseAtUtc.UtcDateTime > now.AddDays(30))
            return BadRequest(new { message = "Choose a valid satellite pass within the next 30 days." });
        if (subscriptions.Get(id) is null) return NotFound();
        var reminder = subscriptions.SchedulePass(id, request, now);
        return reminder is null ? Conflict(new { message = "Enable a notification channel and keep at most 20 upcoming reminders." }) : Ok(reminder);
    }

    [HttpDelete("{id:guid}/passes/{reminderId}")]
    [EnableRateLimiting("Monitoring")]
    public IActionResult CancelPass(Guid id, string reminderId)
        => subscriptions.CancelPass(id, reminderId) ? NoContent() : NotFound();

    [HttpGet("{id:guid}/history")]
    public IActionResult History(Guid id, [FromServices] NotificationHistoryService history)
    {
        var subscription = subscriptions.Get(id);
        if (subscription is null) return NotFound();
        var alerts = subscription.Settings.Email.Length > 0 ? history.GetRecipientHistory(subscription.Settings.Email) : [];
        alerts.AddRange(subscription.PassReminders.Where(item => item.Status is "sent" or "partial" && item.SentAtUtc.HasValue)
            .Select(item => item.CreateAlert(item.SentAtUtc!.Value)));
        return Ok(alerts.OrderByDescending(item => item.CreatedAtUtc));
    }

    private IActionResult Save(Guid? id, EmailAlertSettings settings, bool enabled)
    {
        var error = AlertSettingsValidation.Normalize(settings, requireEmail: false);
        if (error != null) return BadRequest(new { message = error });
        var subscription = subscriptions.Save(id, settings, enabled);
        return subscription == null ? NotFound() : Ok(ToResponse(subscription));
    }

    [HttpPost("{id:guid}/test")]
    [EnableRateLimiting("TestEmail")]
    public async Task<IActionResult> Test(Guid id, [FromServices] EmailNotificationSender sender, CancellationToken token)
    {
        var subscription = subscriptions.Get(id);
        if (subscription is null) return NotFound();
        if (!subscription.Settings.EmailEnabled) return BadRequest(new { message = "Email channel is disabled." });
        var error = AlertSettingsValidation.Normalize(subscription.Settings);
        if (error != null) return BadRequest(new { message = error });
        var result = await sender.SendTestAsync(subscription.Settings.Email, subscription.Settings.Language, token);
        return Ok(result);
    }

    private object ToResponse(AlertSubscription subscription) => new
    {
        subscription.Id,
        subscription.Settings,
        subscription.Enabled,
        subscription.LastCheckedAtUtc,
        subscription.LastSentAtUtc,
        subscription.LastError,
        subscription.PassReminders,
        PushEnabled = subscription.PushRegistration is not null,
        SmsEnabled = subscription.SmsPhoneNumber is not null && subscription.SmsVerifiedAtUtc.HasValue,
        SmsPhoneMasked = subscription.SmsPhoneNumber is { Length: >= 4 } number ? "••••" + number[^4..] : null,
        SmsVerificationPending = subscription.PendingSmsVerification is { Sid: not null } pending && pending.StartedAtUtc > DateTime.UtcNow.AddMinutes(-10) && pending.Attempts < 5,
        subscription.ChannelHistory,
        NextCheckAtUtc = subscription.Enabled && subscription.HasDeliveryChannel() && (subscription.Settings.HasAsteroidRules() || subscription.Settings.HasWeatherRules())
            ? AlertSubscriptionStore.NextCheckAt(subscription, DateTime.UtcNow, TimeSpan.FromMinutes(Math.Clamp(configuration.GetValue("Email:CheckIntervalMinutes", 15), 1, 1440))) : (DateTime?)null,
        CheckIntervalMinutes = Math.Clamp(configuration.GetValue("Email:CheckIntervalMinutes", 15), 1, 1440)
    };
}
