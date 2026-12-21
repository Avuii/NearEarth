using System.Text.RegularExpressions;
using Microsoft.AspNetCore.Mvc;
using Microsoft.AspNetCore.RateLimiting;
using NearEarth.Api.Models.Alerts;
using NearEarth.Api.Services;

namespace NearEarth.Api.Controllers;

[ApiController]
[Route("api/alerts")]
public sealed class NotificationChannelsController(AlertSubscriptionStore subscriptions, WebPushNotificationSender push,
    SmsNotificationSender sms, ChannelNotificationService delivery, TimeProvider clock) : ControllerBase
{
    [HttpGet("channels/capabilities")]
    [EnableRateLimiting("Monitoring")]
    public IActionResult Capabilities() => Ok(new { PushPublicKey = push.PublicKey, SmsConfigured = sms.Configured });

    [HttpPut("subscriptions/{id:guid}/channels/push")]
    [EnableRateLimiting("Monitoring")]
    public IActionResult RegisterPush(Guid id, [FromBody] BrowserPushRegistration registration)
    {
        if (push.PublicKey is not { } publicKey) return StatusCode(503, new { message = "Web Push is unavailable." });
        if (!WebPushNotificationSender.IsValidRegistration(registration) || registration.ApplicationServerKey != publicKey)
            return BadRequest(new { message = "Invalid browser push registration." });
        return subscriptions.SetPush(id, registration) ? NoContent() : NotFound();
    }

    [HttpDelete("subscriptions/{id:guid}/channels/push")]
    [EnableRateLimiting("Monitoring")]
    public IActionResult DisablePush(Guid id) => subscriptions.SetPush(id, null) ? NoContent() : NotFound();

    [HttpPost("subscriptions/{id:guid}/channels/sms/verify")]
    [EnableRateLimiting("SmsVerification")]
    public async Task<IActionResult> StartSms(Guid id, [FromBody] SmsVerificationRequest request, CancellationToken token)
    {
        if (subscriptions.Get(id) is null) return NotFound();
        if (!sms.Configured) return StatusCode(503, new { message = "Twilio SMS is not configured." });
        var phone = request.PhoneNumber?.Trim();
        if (!request.Consent || !SmsNotificationSender.IsPhoneNumber(phone))
            return BadRequest(new { message = "Consent and a valid international phone number are required." });
        var pending = subscriptions.ReserveSmsVerification(id, phone!, clock.GetUtcNow().UtcDateTime);
        if (pending is null) return StatusCode(429, new { message = "Wait before requesting another verification code." });
        var sid = await sms.StartVerificationAsync(pending.PhoneNumber, token);
        if (sid is null) return StatusCode(502, new { message = "Twilio could not confirm the verification request." });
        return subscriptions.SetSmsVerificationSid(id, pending, sid) ? Ok(new { status = "pending" }) : Conflict();
    }

    [HttpPost("subscriptions/{id:guid}/channels/sms/confirm")]
    [EnableRateLimiting("SmsConfirmation")]
    public async Task<IActionResult> ConfirmSms(Guid id, [FromBody] SmsCodeRequest request, CancellationToken token)
    {
        if (subscriptions.Get(id) is null) return NotFound();
        if (!sms.Configured) return StatusCode(503, new { message = "Twilio SMS is not configured." });
        if (request.Code is null || !Regex.IsMatch(request.Code, @"^[0-9]{4,10}$")) return BadRequest(new { message = "Invalid verification code format." });
        var pending = subscriptions.TakeSmsVerificationAttempt(id, clock.GetUtcNow().UtcDateTime);
        if (pending?.Sid is null) return BadRequest(new { message = "Request a new verification code." });
        if (!await sms.CheckVerificationAsync(pending.Sid, pending.PhoneNumber, request.Code, token))
            return BadRequest(new { message = "The verification code was not approved." });
        return subscriptions.ConfirmSms(id, pending, clock.GetUtcNow().UtcDateTime) ? NoContent() : Conflict();
    }

    [HttpDelete("subscriptions/{id:guid}/channels/sms")]
    [EnableRateLimiting("Monitoring")]
    public IActionResult DisableSms(Guid id) => subscriptions.DisableSms(id) ? NoContent() : NotFound();

    [HttpPost("subscriptions/{id:guid}/channels/{channel}/test")]
    [EnableRateLimiting("TestChannel")]
    public async Task<IActionResult> Test(Guid id, string channel, CancellationToken token)
    {
        if (channel is not ("push" or "sms")) return NotFound();
        var subscription = subscriptions.Get(id);
        return subscription is null ? NotFound() : Ok(await delivery.TestAsync(subscription, channel, token));
    }
}
