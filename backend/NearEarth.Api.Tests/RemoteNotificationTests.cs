using System.Net;
using System.Security.Cryptography;
using System.Text;
using Microsoft.AspNetCore.WebUtilities;
using Microsoft.Extensions.Configuration;
using Microsoft.Extensions.Caching.Memory;
using Microsoft.Extensions.FileProviders;
using Microsoft.Extensions.Hosting;
using Microsoft.Extensions.Logging.Abstractions;
using NearEarth.Api.Models.Alerts;
using NearEarth.Api.Options;
using NearEarth.Api.Services;
using Xunit;

namespace NearEarth.Api.Tests;

public sealed class RemoteNotificationTests : IDisposable
{
    private readonly string directory = Path.Combine(Path.GetTempPath(), "NearEarth-channels-" + Guid.NewGuid().ToString("N"));
    private const string Phone = "+15551234567";
    private static readonly string VerificationSid = "VE" + new string('1', 32);
    private static readonly string MessageSid = "SM" + new string('2', 32);

    [Fact]
    public async Task PushUsesEncryptedVapidRequestAndRejectsUntrustedOrExpiredEndpoints()
    {
        var keys = Keys();
        var publicKey = Assert.IsType<string>(keys.Get()!.PublicKey);
        Assert.Equal(publicKey, Keys().Get()!.PublicKey); // persistent across restarts
        var registration = Registration(publicKey);
        var encrypted = false;
        using var handler = new StubHandler(async request =>
        {
            Assert.Equal("fcm.googleapis.com", request.RequestUri!.Host);
            Assert.Contains("vapid", request.Headers.GetValues("Authorization").Single(), StringComparison.OrdinalIgnoreCase);
            Assert.Contains("aes128gcm", request.Content!.Headers.ContentEncoding);
            var bytes = await request.Content.ReadAsByteArrayAsync();
            encrypted = !Encoding.UTF8.GetString(bytes).Contains("example private notification");
            return new HttpResponseMessage(HttpStatusCode.Created);
        });
        var sender = new WebPushNotificationSender(new HttpClient(handler), keys);
        Assert.False(WebPushNotificationSender.IsValidRegistration(registration with { Endpoint = "https://127.0.0.1/internal" }));
        Assert.False(WebPushNotificationSender.IsValidRegistration(registration with { Endpoint = "https://fcm.googleapis.com.attacker.example/" }));
        Assert.False(WebPushNotificationSender.IsValidRegistration(registration with { Endpoint = "https://fcm.googleapis.com:444/" }));
        Assert.Equal("expired", (await sender.SendAsync(registration with { Endpoint = "https://127.0.0.1/internal" }, "test", "private", "test", default)).Status);
        Assert.Equal(0, handler.Calls);
        Assert.True((await sender.SendAsync(registration, "test", "example private notification", "test", default)).Accepted);
        Assert.True(encrypted);
        using var expired = new StubHandler(_ => Task.FromResult(new HttpResponseMessage(HttpStatusCode.Gone)));
        Assert.Equal("expired", (await new WebPushNotificationSender(new HttpClient(expired), keys)
            .SendAsync(registration, "test", "test", "test", default)).Status);
    }

    [Fact]
    public async Task TwilioVerificationBindsCodeToSidAndSmsRequiresProviderAcceptance()
    {
        using var handler = new StubHandler(async request =>
        {
            Assert.Equal("Basic", request.Headers.Authorization!.Scheme);
            Assert.Equal("application/x-www-form-urlencoded", request.Content!.Headers.ContentType!.MediaType);
            var fields = await request.Content.ReadAsStringAsync();
            if (request.RequestUri!.AbsolutePath.EndsWith("/Verifications"))
            {
                Assert.Contains("To=%2B15551234567", fields);
                Assert.Contains("Channel=sms", fields);
                return Json(HttpStatusCode.Created, $$"""{"sid":"{{VerificationSid}}","to":"{{Phone}}","status":"pending"}""");
            }
            if (request.RequestUri.AbsolutePath.EndsWith("/VerificationCheck"))
            {
                Assert.Contains("VerificationSid=" + VerificationSid, fields);
                var status = fields.Contains("Code=123456") ? "approved" : "pending";
                return Json(HttpStatusCode.OK, $$"""{"sid":"{{VerificationSid}}","to":"{{Phone}}","status":"{{status}}"}""");
            }
            Assert.Equal("api.twilio.com", request.RequestUri.Host);
            Assert.Contains("MessagingServiceSid=MG", fields);
            Assert.Contains("To=%2B15551234567", fields);
            return Json(HttpStatusCode.Created, $$"""{"sid":"{{MessageSid}}","status":"accepted"}""");
        });
        var sender = new SmsNotificationSender(new HttpClient(handler), SmsConfiguration());
        Assert.True(sender.Configured);
        Assert.Null(await sender.StartVerificationAsync("invalid", default));
        Assert.Equal(VerificationSid, await sender.StartVerificationAsync(Phone, default));
        Assert.False(await sender.CheckVerificationAsync(VerificationSid, Phone, "111111", default));
        Assert.True(await sender.CheckVerificationAsync(VerificationSid, Phone, "123456", default));
        Assert.True((await sender.SendAsync(Phone, "NearEarth test", default)).Accepted);
        Assert.Equal(4, handler.Calls);
        using var optedOut = new StubHandler(_ => Task.FromResult(Json(HttpStatusCode.BadRequest, "{\"code\":21610}")));
        Assert.Equal("opted-out", (await new SmsNotificationSender(new HttpClient(optedOut), SmsConfiguration()).SendAsync(Phone, "test", default)).Status);
    }

    [Fact]
    public async Task ChannelDeliveryIsIndependentAndDeduplicatedAcrossRestarts()
    {
        var storePath = Path.Combine(directory, "subscriptions.json");
        var historyPath = Path.Combine(directory, "history.json");
        var subscriptions = new AlertSubscriptionStore(storePath);
        var saved = subscriptions.Save(null, new EmailAlertSettings { EmailEnabled = false })!;
        var now = DateTime.UtcNow;
        Assert.Empty(subscriptions.GetDue(now, TimeSpan.FromMinutes(15)));
        var keys = Keys();
        var registration = Registration(keys.Get()!.PublicKey);
        Assert.True(subscriptions.SetPush(saved.Id, registration));
        var pending = subscriptions.ReserveSmsVerification(saved.Id, Phone, now)!;
        Assert.Null(subscriptions.ReserveSmsVerification(saved.Id, Phone, now));
        Assert.False(subscriptions.ConfirmSms(saved.Id, pending, now));
        Assert.True(subscriptions.SetSmsVerificationSid(saved.Id, pending, VerificationSid));
        var attempt = subscriptions.TakeSmsVerificationAttempt(saved.Id, now)!;
        Assert.True(subscriptions.ConfirmSms(saved.Id, attempt, now));
        Assert.True(subscriptions.Get(saved.Id)!.HasDeliveryChannel());
        using var pushHandler = new StubHandler(_ => Task.FromResult(new HttpResponseMessage(HttpStatusCode.Created)));
        using var smsHandler = new StubHandler(_ => Task.FromResult(Json(HttpStatusCode.Created, $$"""{"sid":"{{MessageSid}}","status":"queued"}""")));
        var push = new WebPushNotificationSender(new HttpClient(pushHandler), keys);
        var sms = new SmsNotificationSender(new HttpClient(smsHandler), SmsConfiguration());
        var history = new NotificationHistoryService(historyPath);
        var service = new ChannelNotificationService(push, sms, history, subscriptions, TimeProvider.System);
        var alerts = new[] { new NeoAlert { AlertId = "one", ObjectId = "123", ObjectName = "Example", CloseApproachDate = "2026-12-22", RuleType = AlertRuleType.VeryClose } };
        Assert.True((await service.SendAsync(subscriptions.Get(saved.Id)!, alerts, default, () => true)).NewlyAccepted);
        var restored = new AlertSubscriptionStore(storePath);
        var restoredHistory = new NotificationHistoryService(historyPath);
        var restarted = new ChannelNotificationService(push, sms, restoredHistory, restored, TimeProvider.System);
        Assert.False((await restarted.SendAsync(restored.Get(saved.Id)!, alerts, default, () => true)).NewlyAccepted);
        Assert.Equal(1, pushHandler.Calls);
        Assert.Equal(1, smsHandler.Calls);
        Assert.Equal(2, restored.Get(saved.Id)!.ChannelHistory.Count);
        Assert.True(restored.SetPush(saved.Id, null));
        Assert.True(restored.DisableSms(saved.Id));
        Assert.Empty(restored.GetDue(now, TimeSpan.FromMinutes(15)));
    }

    [Fact]
    public async Task UnknownSmsOutcomeIsNotRetriedAndOptOutDisablesTheChannel()
    {
        var subscriptions = new AlertSubscriptionStore(Path.Combine(directory, "subscriptions.json"));
        var saved = subscriptions.Save(null, new EmailAlertSettings { EmailEnabled = false })!;
        var now = DateTime.UtcNow;
        var pending = subscriptions.ReserveSmsVerification(saved.Id, Phone, now)!;
        subscriptions.SetSmsVerificationSid(saved.Id, pending, VerificationSid);
        subscriptions.ConfirmSms(saved.Id, subscriptions.TakeSmsVerificationAttempt(saved.Id, now)!, now);
        using var handler = new StubHandler(_ => throw new HttpRequestException("Connection lost after request"));
        var push = new WebPushNotificationSender(new HttpClient(handler), Keys());
        var history = new NotificationHistoryService();
        var service = new ChannelNotificationService(push, new SmsNotificationSender(new HttpClient(handler), SmsConfiguration()), history, subscriptions, TimeProvider.System);
        var alert = new NeoAlert { AlertId = "one", ObjectId = "123", ObjectName = "Example", CloseApproachDate = "2026-12-22" };
        Assert.True((await service.SendAsync(subscriptions.Get(saved.Id)!, [alert], default, () => true)).Unknown);
        await service.SendAsync(subscriptions.Get(saved.Id)!, [alert], default, () => true);
        Assert.Equal(1, handler.Calls);
        using var optedOut = new StubHandler(_ => Task.FromResult(Json(HttpStatusCode.BadRequest, "{\"code\":21610}")));
        var optedService = new ChannelNotificationService(push, new SmsNotificationSender(new HttpClient(optedOut), SmsConfiguration()), history, subscriptions, TimeProvider.System);
        alert.CloseApproachDate = "2026-12-23";
        await optedService.SendAsync(subscriptions.Get(saved.Id)!, [alert], default, () => true);
        Assert.Null(subscriptions.Get(saved.Id)!.SmsPhoneNumber);
    }

    [Fact]
    public async Task ServerPassWorkerDeliversThroughPushWithoutAnEmailAddress()
    {
        var store = new AlertSubscriptionStore(Path.Combine(directory, "subscriptions.json"));
        var saved = store.Save(null, new EmailAlertSettings { EmailEnabled = false, EnableVeryClose = false,
            EnableLargeObject = false, EnablePotentiallyHazardous = false })!;
        var keys = Keys();
        store.SetPush(saved.Id, Registration(keys.Get()!.PublicKey));
        var now = DateTime.UtcNow;
        Assert.NotNull(store.SchedulePass(saved.Id, new SatellitePassReminderRequest(25544, "ISS", new DateTimeOffset(now.AddMinutes(20))), now));
        using var prohibited = new StubHandler(_ => throw new InvalidOperationException("Email and NASA must not be called for a push-only pass"));
        using var pushHandler = new StubHandler(_ => Task.FromResult(new HttpResponseMessage(HttpStatusCode.Created)));
        var history = new NotificationHistoryService();
        var channels = new ChannelNotificationService(new WebPushNotificationSender(new HttpClient(pushHandler), keys),
            new SmsNotificationSender(new HttpClient(prohibited), SmsConfiguration()), history, store, TimeProvider.System);
        var dashboard = new DashboardService(new NasaNeoWsService(new HttpClient(prohibited), new MemoryCache(new MemoryCacheOptions()),
            Microsoft.Extensions.Options.Options.Create(new NasaOptions { BaseUrl = "https://nasa.example", ApiKey = "test" })));
        var notification = new NotificationService(new EmailNotificationSender(new HttpClient(prohibited), new ConfigurationBuilder().Build()), history);
        var processor = new AutomaticAlertProcessor(store, dashboard, new AlertEvaluationService(), notification,
            NullLogger<AutomaticAlertProcessor>.Instance, channels: channels);
        await processor.CheckDueAsync(TimeSpan.FromMinutes(15), default);
        await processor.CheckDueAsync(TimeSpan.FromMinutes(15), default);
        Assert.Equal(1, pushHandler.Calls);
        Assert.Equal(0, prohibited.Calls);
        Assert.Equal("sent", Assert.Single(store.Get(saved.Id)!.PassReminders).Status);
    }

    [Fact]
    public void PartialPassDeliveryPreservesAcceptanceWhenTheOtherChannelExpires()
    {
        var store = new AlertSubscriptionStore(Path.Combine(directory, "subscriptions.json"));
        var saved = store.Save(null, new EmailAlertSettings { Email = "viewer@example.org" })!;
        var now = DateTime.UtcNow;
        var reminder = store.SchedulePass(saved.Id, new SatellitePassReminderRequest(25544, "ISS", new DateTimeOffset(now.AddMinutes(20))), now)!;
        store.CompletePass(saved.Id, reminder.Id, saved.Settings.Email, now, false, "Other channel failed", acceptedSoFar: true);
        var pending = Assert.Single(store.Get(saved.Id)!.PassReminders);
        Assert.Equal("pending", pending.Status);
        Assert.Equal(now, pending.SentAtUtc);
        store.CompletePass(saved.Id, reminder.Id, saved.Settings.Email, now.AddMinutes(21), false, null);
        var completed = Assert.Single(store.Get(saved.Id)!.PassReminders);
        Assert.Equal("partial", completed.Status);
        Assert.Equal(now, completed.SentAtUtc);
    }

    private WebPushKeys Keys() => new(new ConfigurationBuilder().Build(), new TestEnvironment { ContentRootPath = directory }, NullLogger<WebPushKeys>.Instance);

    private static BrowserPushRegistration Registration(string key)
    {
        using var ecdh = ECDiffieHellman.Create(ECCurve.NamedCurves.nistP256);
        var parameters = ecdh.ExportParameters(false);
        var point = new byte[] { 4 }.Concat(parameters.Q.X!).Concat(parameters.Q.Y!).ToArray();
        return new("https://fcm.googleapis.com/fcm/send/test-only", WebEncoders.Base64UrlEncode(point),
            WebEncoders.Base64UrlEncode(RandomNumberGenerator.GetBytes(16)), key);
    }

    private static IConfiguration SmsConfiguration() => new ConfigurationBuilder().AddInMemoryCollection(new Dictionary<string, string?>
    {
        ["Twilio:AccountSid"] = "AC" + new string('a', 32),
        ["Twilio:AuthToken"] = "fake-token-for-tests",
        ["Twilio:MessagingServiceSid"] = "MG" + new string('b', 32),
        ["Twilio:VerifyServiceSid"] = "VA" + new string('c', 32),
    }).Build();

    private static HttpResponseMessage Json(HttpStatusCode status, string body) => new(status) { Content = new StringContent(body) };

    public void Dispose() { if (Directory.Exists(directory)) Directory.Delete(directory, recursive: true); }

    private sealed class TestEnvironment : IHostEnvironment
    {
        public string EnvironmentName { get; set; } = "Testing";
        public string ApplicationName { get; set; } = "NearEarth.Tests";
        public string ContentRootPath { get; set; } = "";
        public IFileProvider ContentRootFileProvider { get; set; } = new NullFileProvider();
    }
}
