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

    private IActionResult Save(Guid? id, EmailAlertSettings settings, bool enabled)
    {
        var error = AlertSettingsValidation.Normalize(settings);
        if (error != null) return BadRequest(new { message = error });
        if (!settings.HasAsteroidRules() && !settings.HasWeatherRules())
            return BadRequest(new { message = "Enable at least one alert rule" });

        var subscription = subscriptions.Save(id, settings, enabled);
        return subscription == null ? NotFound() : Ok(ToResponse(subscription));
    }

    [HttpPost("{id:guid}/test")]
    [EnableRateLimiting("TestEmail")]
    public async Task<IActionResult> Test(Guid id, [FromServices] EmailNotificationSender sender, CancellationToken token)
    {
        var subscription = subscriptions.Get(id);
        if (subscription is null) return NotFound();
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
        NextCheckAtUtc = subscription.Enabled ? AlertSubscriptionStore.NextCheckAt(subscription, DateTime.UtcNow, TimeSpan.FromMinutes(Math.Clamp(configuration.GetValue("Email:CheckIntervalMinutes", 15), 1, 1440))) : (DateTime?)null,
        CheckIntervalMinutes = Math.Clamp(configuration.GetValue("Email:CheckIntervalMinutes", 15), 1, 1440)
    };
}
