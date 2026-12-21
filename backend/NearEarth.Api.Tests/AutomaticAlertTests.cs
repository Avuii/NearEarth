using System.Net;
using System.Text.Json;
using Microsoft.Extensions.Caching.Memory;
using Microsoft.Extensions.Configuration;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.Logging.Abstractions;
using NearEarth.Api.Features;
using NearEarth.Api.Models.Alerts;
using NearEarth.Api.Models.Dashboard;
using NearEarth.Api.Models.Nasa;
using NearEarth.Api.Options;
using NearEarth.Api.Services;
using Xunit;

namespace NearEarth.Api.Tests;

public class AutomaticAlertTests : IDisposable
{
    private readonly string _directory = Path.Combine(Path.GetTempPath(), "NearEarth-alert-tests-" + Guid.NewGuid().ToString("N"));
    private string SubscriptionsPath => Path.Combine(_directory, "subscriptions.json");
    private string HistoryPath => Path.Combine(_directory, "history.json");

    [Fact]
    public async Task SatellitePassRemindersSurviveRestartAndSendOnceBeforeThePass()
    {
        var clock = new WeatherClock();
        var store = new AlertSubscriptionStore(SubscriptionsPath);
        var settings = Settings("viewer@example.org");
        settings.EnableVeryClose = false;
        var subscription = store.Save(null, settings)!;
        var start = clock.Now.UtcDateTime;
        Assert.Equal(Timeout.InfiniteTimeSpan, store.GetNextDelay(start, TimeSpan.FromMinutes(15)));
        var request = new SatellitePassReminderRequest(25544, "ISS (ZARYA)", clock.Now.AddHours(1));
        var reminder = store.SchedulePass(subscription.Id, request, start)!;
        Assert.Equal(reminder.Id, store.SchedulePass(subscription.Id, request, start)!.Id);
        Assert.Equal(TimeSpan.FromMinutes(30), store.GetNextDelay(start, TimeSpan.FromMinutes(15)));
        var deliveries = 0;
        using var handler = new StubHandler(async message =>
        {
            Assert.Equal("api.resend.com", message.RequestUri!.Host);
            using var body = JsonDocument.Parse(await message.Content!.ReadAsStringAsync());
            Assert.Equal("viewer@example.org", body.RootElement.GetProperty("to")[0].GetString());
            Assert.Contains("satellite pass reminder", body.RootElement.GetProperty("subject").GetString());
            Assert.Contains("NORAD 25544", body.RootElement.GetProperty("text").GetString());
            Assert.DoesNotContain("Diameter", body.RootElement.GetProperty("text").GetString());
            deliveries++;
            return new HttpResponseMessage(HttpStatusCode.OK) { Content = new StringContent("{\"id\":\"accepted\"}") };
        });
        var restored = new AlertSubscriptionStore(SubscriptionsPath);
        var history = new NotificationHistoryService(HistoryPath);
        await Processor(restored, handler, history, clock: clock).CheckDueAsync(TimeSpan.FromMinutes(15), default);
        Assert.Equal(0, deliveries);
        clock.Now = clock.Now.AddMinutes(30);
        await Processor(restored, handler, history, clock: clock).CheckDueAsync(TimeSpan.FromMinutes(15), default);
        Assert.Equal(1, deliveries);
        Assert.Equal("sent", Assert.Single(restored.Get(subscription.Id)!.PassReminders).Status);
        await Processor(new AlertSubscriptionStore(SubscriptionsPath), handler, new NotificationHistoryService(HistoryPath), clock: clock).CheckDuePassesAsync(default);
        Assert.Equal(1, deliveries);
        Assert.Equal(AlertRuleType.SatellitePass, Assert.Single(history.GetHistory()).RuleType);
    }

    [Fact]
    public async Task FailedPassRemindersRetryBeforeRiseButCancelledAndExpiredPassesDoNotSend()
    {
        var clock = new WeatherClock();
        var store = new AlertSubscriptionStore(SubscriptionsPath);
        var subscription = store.Save(null, Settings("viewer@example.org"))!;
        var request = new SatellitePassReminderRequest(25544, "ISS", clock.Now.AddMinutes(20));
        var reminder = store.SchedulePass(subscription.Id, request, clock.Now.UtcDateTime)!;
        var cancelled = store.SchedulePass(subscription.Id, new SatellitePassReminderRequest(20580, "Hubble", clock.Now.AddMinutes(10)), clock.Now.UtcDateTime)!;
        Assert.True(store.CancelPass(subscription.Id, cancelled.Id));
        var idempotencyKeys = new HashSet<string>();
        using var handler = new StubHandler(message =>
        {
            idempotencyKeys.Add(Assert.Single(message.Headers.GetValues("Idempotency-Key")));
            return Task.FromResult(new HttpResponseMessage(HttpStatusCode.ServiceUnavailable));
        });
        var processor = Processor(store, handler, new NotificationHistoryService(), clock: clock);
        await processor.CheckDuePassesAsync(default);
        Assert.Equal(1, handler.Calls);
        Assert.NotNull(store.Get(subscription.Id)!.PassReminders.Single(item => item.Id == reminder.Id).LastError);
        await processor.CheckDuePassesAsync(default);
        Assert.Equal(1, handler.Calls);
        clock.Now = clock.Now.AddMinutes(5);
        await processor.CheckDuePassesAsync(default);
        Assert.Equal(2, handler.Calls);
        clock.Now = clock.Now.AddMinutes(16);
        await processor.CheckDuePassesAsync(default);
        Assert.Equal(2, handler.Calls);
        Assert.Equal("expired", store.Get(subscription.Id)!.PassReminders.Single(item => item.Id == reminder.Id).Status);
        Assert.Single(idempotencyKeys);
    }

    [Fact]
    public void ChangingRecipientClearsPassRemindersAndDisabledSubscriptionCannotSchedule()
    {
        var clock = new WeatherClock();
        var store = new AlertSubscriptionStore(SubscriptionsPath);
        var subscription = store.Save(null, Settings("first@example.org"))!;
        var request = new SatellitePassReminderRequest(25544, "ISS", clock.Now.AddHours(1));
        var reminder = store.SchedulePass(subscription.Id, request, clock.Now.UtcDateTime)!;
        Assert.True(store.CancelPass(subscription.Id, reminder.Id));
        // A provider confirmation arriving just after cancellation must preserve the true delivery status.
        store.CompletePass(subscription.Id, reminder.Id, "first@example.org", clock.Now.UtcDateTime, true, null);
        Assert.Equal("sent", Assert.Single(store.Get(subscription.Id)!.PassReminders).Status);
        Assert.Empty(store.Save(subscription.Id, Settings("second@example.org"))!.PassReminders);
        Assert.True(store.Disable(subscription.Id));
        Assert.Null(store.SchedulePass(subscription.Id, request, clock.Now.UtcDateTime));
    }

    [Fact]
    public async Task ScheduledNoaaScalesUseObservedLevelsAndDeduplicateAcrossUpdates()
    {
        var store = new AlertSubscriptionStore(SubscriptionsPath);
        var settings = Settings("scales@example.org");
        settings.EnableVeryClose = false;
        settings.MinimumRadioBlackout = 2;
        settings.MinimumSolarRadiation = 3;
        settings.MinimumGeomagneticStorm = 2;
        var subscription = store.Save(null, settings)!;
        var clock = new WeatherClock();
        var sent = 0;
        using var handler = new StubHandler(async request =>
        {
            if (request.RequestUri!.Host == "services.swpc.noaa.gov")
            {
                var observed = clock.Now.AddMinutes(-5);
                return new HttpResponseMessage(HttpStatusCode.OK) { Content = new StringContent(
                    $$$"""
                    {"0":{"DateStamp":"{{{observed:yyyy-MM-dd}}}","TimeStamp":"{{{observed:HH:mm:ss}}}",
                    "R":{"Scale":"2"},"S":{"Scale":1},"G":{"Scale":3}},
                    "1":{"R":{"Scale":"5"},"S":{"Scale":"5"},"G":{"Scale":"5"}} }
                    """) };
            }
            Assert.Equal("api.resend.com", request.RequestUri.Host);
            using var body = JsonDocument.Parse(await request.Content!.ReadAsStringAsync());
            var text = body.RootElement.GetProperty("text").GetString()!;
            Assert.Contains("R2", text);
            Assert.Contains("G3", text);
            Assert.DoesNotContain("S5", text);
            Assert.DoesNotContain("Diameter", text);
            sent++;
            return new HttpResponseMessage(HttpStatusCode.OK) { Content = new StringContent("{\"id\":\"confirmed\"}") };
        });
        AutomaticAlertProcessor Restart() => Processor(store, handler, new NotificationHistoryService(HistoryPath),
            new SpaceWeather(new WeatherClients(handler), clock, new ConfigurationBuilder().Build(), NullLogger<SpaceWeather>.Instance), clock);
        await Restart().CheckDueAsync(TimeSpan.FromMinutes(15), default);
        Assert.Null(store.Get(subscription.Id)!.LastError);
        Assert.Equal(2, new NotificationHistoryService(HistoryPath).GetHistory().Count);
        clock.Now += TimeSpan.FromMinutes(20);
        store.Save(null, settings);
        await Restart().CheckDueAsync(TimeSpan.FromMinutes(15), default);
        Assert.Equal(1, sent);
    }

    [Fact]
    public async Task ScheduledKpAlertsRetryAndDeduplicateWithoutRequestingAsteroids()
    {
        var store = new AlertSubscriptionStore(SubscriptionsPath);
        var settings = Settings("weather@example.org");
        settings.EnableVeryClose = false;
        settings.MinimumKp = 5;
        var subscription = store.Save(null, settings)!;
        var clock = new WeatherClock();
        var observationEpoch = clock.Now.AddMinutes(-25);
        var sent = 0;
        var weatherReads = 0;
        using var handler = new StubHandler(async request =>
        {
            if (request.RequestUri!.Host == "services.swpc.noaa.gov")
            {
                weatherReads++;
                return new HttpResponseMessage(HttpStatusCode.OK) { Content = new StringContent(
                    $$"""[{"time_tag":"{{observationEpoch:O}}","Kp":6.33},{"time_tag":"{{observationEpoch.AddHours(-8):O}}","Kp":8}]""") };
            }
            Assert.Equal("api.resend.com", request.RequestUri.Host);
            using var body = JsonDocument.Parse(await request.Content!.ReadAsStringAsync());
            var text = body.RootElement.GetProperty("text").GetString()!;
            Assert.Contains("6.33", text);
            Assert.DoesNotContain("Diameter", text);
            return ++sent == 1
                ? new HttpResponseMessage(HttpStatusCode.ServiceUnavailable) { Content = new StringContent("{}") }
                : new HttpResponseMessage(HttpStatusCode.OK) { Content = new StringContent("{\"id\":\"confirmed\"}") };
        });

        AutomaticAlertProcessor Restart(AlertSubscriptionStore subscriptions) =>
            Processor(subscriptions, handler, new NotificationHistoryService(HistoryPath),
                new SpaceWeather(new WeatherClients(handler), clock, new ConfigurationBuilder().Build(), NullLogger<SpaceWeather>.Instance), clock);
        await Restart(store).CheckDueAsync(TimeSpan.FromMinutes(15), default);
        Assert.NotNull(store.Get(subscription.Id)!.LastError);
        Assert.Empty(new NotificationHistoryService(HistoryPath).GetHistory());
        clock.Now += TimeSpan.FromMinutes(16);
        await Restart(store).CheckDueAsync(TimeSpan.FromMinutes(15), default);
        var alert = Assert.Single(new NotificationHistoryService(HistoryPath).GetHistory());
        Assert.Equal(AlertRuleType.PlanetaryKp, alert.RuleType);
        Assert.Equal(observationEpoch, alert.ObservedAtUtc);

        var restored = new AlertSubscriptionStore(SubscriptionsPath);
        restored.Save(null, settings);
        await Restart(restored).CheckDueAsync(TimeSpan.FromMinutes(15), default);
        Assert.Equal(2, sent);
        Assert.Equal(3, weatherReads);
    }

    private sealed class WeatherClock : TimeProvider
    {
        public DateTimeOffset Now { get; set; } = new(2026, 11, 30, 12, 0, 0, TimeSpan.Zero);
        public override DateTimeOffset GetUtcNow() => Now;
    }

    private sealed class WeatherClients(HttpMessageHandler handler) : IHttpClientFactory
    {
        public HttpClient CreateClient(string name) => new(handler, disposeHandler: false);
    }

    [Fact]
    public void SavedSettingsAndDisabledStateSurviveRestart()
    {
        var store = new AlertSubscriptionStore(SubscriptionsPath);
        var settings = Settings("viewer@example.org");
        settings.Language = "pl";
        settings.VeryCloseMaxLd = 3;
        settings.StartDate = "2020-01-01";
        var saved = store.Save(null, settings)!;
        var restored = new AlertSubscriptionStore(SubscriptionsPath).Get(saved.Id)!;

        Assert.Equal("viewer@example.org", restored.Settings.Email);
        Assert.Equal("pl", restored.Settings.Language);
        Assert.Equal(3, restored.Settings.VeryCloseMaxLd);
        Assert.Null(restored.Settings.StartDate);
        Assert.True(restored.Enabled);
        restored.Settings.Email = "mutated@example.com";
        Assert.Equal("viewer@example.org", store.Get(saved.Id)!.Settings.Email);

        Assert.True(store.Disable(saved.Id));
        var restarted = new AlertSubscriptionStore(SubscriptionsPath);
        Assert.False(restarted.Get(saved.Id)!.Enabled);
        Assert.Empty(restarted.GetDue(DateTime.UtcNow, TimeSpan.FromMinutes(15)));
        Assert.Equal(Timeout.InfiniteTimeSpan, restarted.GetNextDelay(DateTime.UtcNow, TimeSpan.FromMinutes(15)));
    }

    [Fact]
    public async Task SavingASubscriptionWakesTheWaitingWorker()
    {
        var store = new AlertSubscriptionStore(SubscriptionsPath);
        using var cancellation = new CancellationTokenSource(TimeSpan.FromSeconds(5));
        var waiting = store.WaitForChangeAsync(Timeout.InfiniteTimeSpan, cancellation.Token);
        store.Save(null, Settings("viewer@example.com"));
        Assert.True(await waiting);
    }

    [Fact]
    public async Task HostedWorkerSendsSavedAlertsWithoutAnyBrowserRequest()
    {
        var store = new AlertSubscriptionStore(SubscriptionsPath);
        var history = new NotificationHistoryService(HistoryPath);
        var delivered = new TaskCompletionSource(TaskCreationOptions.RunContinuationsAsynchronously);
        var handler = new StubHandler(request =>
        {
            if (request.RequestUri!.Host == "nasa.example") return Task.FromResult(Feed());
            delivered.TrySetResult();
            return Task.FromResult(new HttpResponseMessage(HttpStatusCode.OK) { Content = new StringContent("{\"id\":\"confirmed\"}") });
        });
        await using var services = new ServiceCollection()
            .AddScoped(_ => Processor(store, handler, history)).BuildServiceProvider();
        using var worker = new AutomaticAlertWorker(services.GetRequiredService<IServiceScopeFactory>(), store,
            new ConfigurationBuilder().Build(), NullLogger<AutomaticAlertWorker>.Instance);

        await worker.StartAsync(CancellationToken.None);
        var saved = store.Save(null, Settings("viewer@example.org"))!;
        await delivered.Task.WaitAsync(TimeSpan.FromSeconds(5));
        await worker.StopAsync(CancellationToken.None);

        Assert.NotNull(store.Get(saved.Id)!.LastSentAtUtc);
        Assert.Single(history.GetHistory());
    }

    [Fact]
    public async Task AutomaticChecksUseEachRecipientsRulesAndShareFreshNasaData()
    {
        var store = new AlertSubscriptionStore(SubscriptionsPath);
        var first = store.Save(null, Settings("first@example.com"))!;
        var secondSettings = Settings("second@example.org");
        secondSettings.EnableVeryClose = false;
        secondSettings.EnableLargeObject = true;
        var second = store.Save(null, secondSettings)!;
        var nonMatching = Settings("unmatched@example.net");
        nonMatching.EnableVeryClose = false;
        nonMatching.EnablePotentiallyHazardous = true;
        var third = store.Save(null, nonMatching)!;
        var recipients = new List<string>();
        var nasaCalls = 0;
        var handler = Handler(recipients, () => nasaCalls++);
        var processor = Processor(store, handler, new NotificationHistoryService(HistoryPath));

        await processor.CheckDueAsync(TimeSpan.FromMinutes(15), CancellationToken.None);
        Assert.Equal(new[] { "first@example.com", "second@example.org" }, recipients);
        Assert.Equal(1, nasaCalls);
        Assert.NotNull(store.Get(first.Id)!.LastSentAtUtc);
        Assert.NotNull(store.Get(second.Id)!.LastSentAtUtc);
        Assert.NotNull(store.Get(third.Id)!.LastCheckedAtUtc);
        Assert.Null(store.Get(third.Id)!.LastSentAtUtc);

        await processor.CheckDueAsync(TimeSpan.FromMinutes(15), CancellationToken.None);
        Assert.Equal(1, nasaCalls);
        Assert.Equal(2, recipients.Count);
    }

    [Fact]
    public async Task RestartDoesNotResendAlreadyDeliveredAlerts()
    {
        var store = new AlertSubscriptionStore(SubscriptionsPath);
        store.Save(null, Settings("viewer@example.org"));
        var recipients = new List<string>();
        var handler = Handler(recipients);
        await Processor(store, handler, new NotificationHistoryService(HistoryPath)).CheckDueAsync(TimeSpan.Zero, CancellationToken.None);

        var restoredStore = new AlertSubscriptionStore(SubscriptionsPath);
        var restoredHistory = new NotificationHistoryService(HistoryPath);
        await Processor(restoredStore, handler, restoredHistory).CheckDueAsync(TimeSpan.Zero, CancellationToken.None);

        Assert.Single(recipients);
        Assert.Single(restoredHistory.GetHistory());
    }

    [Fact]
    public void DailyChecksFollowLocalTimeAndSavingDoesNotReopenTheSameDay()
    {
        var store = new AlertSubscriptionStore(SubscriptionsPath);
        var settings = new EmailAlertSettings { Email = "viewer@example.org" };
        var saved = store.Save(null, settings)!;
        var slot = new DateTime(2026, 3, 29, 7, 0, 0, DateTimeKind.Utc);
        var interval = TimeSpan.FromMinutes(15);
        Assert.Empty(store.GetDue(slot.AddMinutes(-1), interval));
        Assert.Single(store.GetDue(slot, interval));
        store.CompleteCheck(saved, slot, false, null);
        store.Save(saved.Id, settings);
        var restored = new AlertSubscriptionStore(SubscriptionsPath);
        Assert.Empty(restored.GetDue(slot.AddHours(1), interval));
        Assert.Equal(TimeSpan.FromHours(23), restored.GetNextDelay(slot.AddHours(1), interval));
    }

    [Fact]
    public void WeeklyCheckWaitsForTheNextMondayAfterCompleting()
    {
        var store = new AlertSubscriptionStore(SubscriptionsPath);
        var settings = Settings("viewer@example.org");
        settings.Frequency = "weekly";
        settings.DeliveryTime = new TimeOnly(9, 0);
        var saved = store.Save(null, settings)!;
        var slot = new DateTime(2026, 11, 16, 9, 0, 0, DateTimeKind.Utc);
        var interval = TimeSpan.FromMinutes(15);
        Assert.Empty(store.GetDue(slot.AddMinutes(-1), interval));
        Assert.Single(store.GetDue(slot, interval));
        store.CompleteCheck(saved, slot, false, null);
        Assert.Empty(store.GetDue(slot.AddDays(6), interval));
        Assert.Single(store.GetDue(slot.AddDays(7), interval));
    }

    [Fact]
    public void AdditionalFiltersApplyToEveryEnabledRule()
    {
        var settings = Settings("viewer@example.org");
        settings.ObjectQuery = " 123 , apophis";
        settings.HazardousOnly = true;
        settings.MaxDistanceLd = 3;
        settings.MinDiameterMeters = 200;
        settings.MinVelocityKmS = 15;
        var dashboard = new DashboardResponse
        {
            Objects =
            [
                new() { Id = "123", Name = "First", MissDistanceLunar = 3, DiameterAverageMeters = 200,
                    VelocityKilometersPerSecond = 15, IsPotentiallyHazardous = true },
                new() { Id = "456", Name = "99942 Apophis", MissDistanceLunar = 2, DiameterAverageMeters = 250,
                    VelocityKilometersPerSecond = 14, IsPotentiallyHazardous = true },
                new() { Id = "789", Name = "Another object", MissDistanceLunar = 2, DiameterAverageMeters = 250,
                    VelocityKilometersPerSecond = 20, IsPotentiallyHazardous = true }
            ]
        };
        Assert.Equal("123", Assert.Single(new AlertEvaluationService().Evaluate(dashboard, settings)).ObjectId);
    }

    [Fact]
    public void StandaloneSpeedAndUpcomingRulesRespectExactEncounterTime()
    {
        var now = new DateTimeOffset(2026, 12, 18, 12, 0, 0, TimeSpan.Zero);
        var settings = Settings("observer@example.org");
        settings.EnableVeryClose = false;
        settings.AlertMinimumVelocityKmS = 15;
        settings.AlertUpcomingWithinDays = 1;
        var dashboard = new DashboardResponse { Objects = [
            new() { Id = "past", VelocityKilometersPerSecond = 15, CloseApproachEpochMs = now.AddSeconds(-1).ToUnixTimeMilliseconds() },
            new() { Id = "future", VelocityKilometersPerSecond = 2, CloseApproachEpochMs = now.AddDays(1).ToUnixTimeMilliseconds() },
            new() { Id = "late", VelocityKilometersPerSecond = 2, CloseApproachEpochMs = now.AddDays(1).AddSeconds(1).ToUnixTimeMilliseconds() },
            new() { Id = "unknown", VelocityKilometersPerSecond = 2 }
        ] };
        var alerts = new AlertEvaluationService().Evaluate(dashboard, settings, now);
        Assert.Equal(2, alerts.Count);
        Assert.Contains(alerts, alert => alert.ObjectId == "past" && alert.RuleType == AlertRuleType.HighVelocity);
        Assert.Contains(alerts, alert => alert.ObjectId == "future" && alert.RuleType == AlertRuleType.UpcomingApproach);
        Assert.True(settings.HasAsteroidRules());
        Assert.Null(AlertSettingsValidation.Normalize(settings));
    }

    [Fact]
    public async Task DigestMergesRulesAndSendsMultipleApproachesInOneEmail()
    {
        var history = new NotificationHistoryService(HistoryPath);
        var handler = new StubHandler(async request =>
        {
            using var payload = JsonDocument.Parse(await request.Content!.ReadAsStringAsync());
            var body = payload.RootElement.GetProperty("text").GetString();
            Assert.Contains("First asteroid", body);
            Assert.Contains("Second asteroid", body);
            Assert.Contains("Close approach. Large object.", body);
            return new HttpResponseMessage(HttpStatusCode.OK) { Content = new StringContent("{\"id\":\"confirmed\"}") };
        });
        var settings = Settings("viewer@example.org");
        var alerts = new List<NeoAlert>
        {
            new() { ObjectId = "1", ObjectName = "First asteroid", CloseApproachDate = "2026-11-16", ReasonEn = "Close approach." },
            new() { ObjectId = "1", ObjectName = "First asteroid", CloseApproachDate = "2026-11-16", ReasonEn = "Large object." },
            new() { ObjectId = "2", ObjectName = "Second asteroid", CloseApproachDate = "2026-11-16" }
        };
        Assert.True((await new NotificationService(Sender(handler), history)
            .SendDigestAsync(alerts, settings, CancellationToken.None))!.Success);
        var restored = new NotificationHistoryService(HistoryPath);
        Assert.Null(await new NotificationService(Sender(handler), restored)
            .SendDigestAsync(alerts, settings, CancellationToken.None));
        Assert.Equal(1, handler.Calls);
        Assert.Equal(2, restored.GetHistory().Count);
    }

    [Fact]
    public async Task FailedEmailsRemainRetryableAndStatusShowsTheFailure()
    {
        var store = new AlertSubscriptionStore(SubscriptionsPath);
        var saved = store.Save(null, Settings("viewer@example.com"))!;
        var fail = true;
        var history = new NotificationHistoryService(HistoryPath);
        var handler = new StubHandler(request => Task.FromResult(request.RequestUri!.Host == "nasa.example" ? Feed() :
            new HttpResponseMessage(fail ? HttpStatusCode.ServiceUnavailable : HttpStatusCode.OK)
            {
                Content = new StringContent(fail ? "{\"message\":\"Try again\"}" : "{\"id\":\"confirmed\"}")
            }));
        var processor = Processor(store, handler, history);

        await processor.CheckDueAsync(TimeSpan.Zero, CancellationToken.None);
        Assert.Equal("Try again", store.Get(saved.Id)!.LastError);
        Assert.Null(store.Get(saved.Id)!.LastSentAtUtc);
        Assert.Empty(history.GetHistory());
        fail = false;
        await processor.CheckDueAsync(TimeSpan.Zero, CancellationToken.None);
        Assert.Null(store.Get(saved.Id)!.LastError);
        Assert.NotNull(store.Get(saved.Id)!.LastSentAtUtc);
        Assert.Single(history.GetHistory());
    }

    [Fact]
    public async Task DisablingDuringDataFetchPreventsPendingEmails()
    {
        var store = new AlertSubscriptionStore(SubscriptionsPath);
        var saved = store.Save(null, Settings("viewer@example.com"))!;
        var recipients = new List<string>();
        var handler = Handler(recipients, () => store.Disable(saved.Id));
        await Processor(store, handler, new NotificationHistoryService(HistoryPath)).CheckDueAsync(TimeSpan.Zero, CancellationToken.None);
        Assert.Empty(recipients);
        Assert.False(store.Get(saved.Id)!.Enabled);
    }

    [Fact]
    public async Task ConcurrentManualChecksDoNotSendDuplicateEmails()
    {
        var history = new NotificationHistoryService(HistoryPath);
        var handler = new StubHandler(async _ =>
        {
            await Task.Delay(30);
            return new HttpResponseMessage(HttpStatusCode.OK) { Content = new StringContent("{\"id\":\"confirmed\"}") };
        });
        var sender = Sender(handler);
        var alerts = new List<NeoAlert> { new() { AlertId = "same-alert" } };
        var results = await Task.WhenAll(
            new NotificationService(sender, history).SendEmailAlertsAsync(alerts, Settings("viewer@example.com")),
            new NotificationService(sender, history).SendEmailAlertsAsync(alerts, Settings("VIEWER@example.com")));

        Assert.Equal(1, handler.Calls);
        Assert.Single(results.SelectMany(result => result), result => result.Skipped);
    }

    [Fact]
    public async Task CancelledChecksDoNotSendEmailsOrAdvanceTheLastCheck()
    {
        var store = new AlertSubscriptionStore(SubscriptionsPath);
        var saved = store.Save(null, Settings("viewer@example.com"))!;
        var recipients = new List<string>();
        using var cancellation = new CancellationTokenSource();
        cancellation.Cancel();
        await Assert.ThrowsAnyAsync<OperationCanceledException>(() =>
            Processor(store, Handler(recipients), new NotificationHistoryService(HistoryPath))
                .CheckDueAsync(TimeSpan.Zero, cancellation.Token));
        Assert.Empty(recipients);
        Assert.Null(store.Get(saved.Id)!.LastCheckedAtUtc);
    }

    private static EmailAlertSettings Settings(string email) => new()
    {
        Email = email, EnableVeryClose = true, EnableLargeObject = false,
        EnablePotentiallyHazardous = false, MaxEmailsPerCheck = 1,
        DeliveryTime = TimeOnly.MinValue, TimeZoneId = "UTC"
    };

    private static EmailNotificationSender Sender(StubHandler handler) => new(new HttpClient(handler),
        new ConfigurationBuilder().AddInMemoryCollection(new Dictionary<string, string?> { ["Email:ResendApiKey"] = "test-key" }).Build());

    private static AutomaticAlertProcessor Processor(AlertSubscriptionStore store, StubHandler handler, NotificationHistoryService history,
        SpaceWeather? weather = null, TimeProvider? clock = null) => new(
        store,
        new DashboardService(new NasaNeoWsService(new HttpClient(handler), new MemoryCache(new MemoryCacheOptions()),
            Microsoft.Extensions.Options.Options.Create(new NasaOptions { BaseUrl = "https://nasa.example", ApiKey = "test-key" }))),
        new AlertEvaluationService(), new NotificationService(Sender(handler), history), NullLogger<AutomaticAlertProcessor>.Instance, weather, clock);

    private static StubHandler Handler(List<string> recipients, Action? nasaCalled = null) => new(async request =>
    {
        if (request.RequestUri!.Host == "nasa.example")
        {
            nasaCalled?.Invoke();
            return Feed();
        }
        using var body = JsonDocument.Parse(await request.Content!.ReadAsStringAsync());
        recipients.Add(body.RootElement.GetProperty("to")[0].GetString()!);
        return new HttpResponseMessage(HttpStatusCode.OK) { Content = new StringContent("{\"id\":\"confirmed\"}") };
    });

    private static HttpResponseMessage Feed()
    {
        var today = DateTime.UtcNow.ToString("yyyy-MM-dd");
        var data = new NasaFeedResponse
        {
            NearEarthObjects = new() { [today] = [new NasaNeoObject
            {
                Id = "test-neo", Name = "Test asteroid",
                EstimatedDiameter = new NasaEstimatedDiameter { Meters = new NasaEstimatedDiameterRange { EstimatedDiameterMin = 400, EstimatedDiameterMax = 400 } },
                CloseApproachData = [new NasaCloseApproachData { CloseApproachDate = today,
                    MissDistance = new NasaMissDistance { Lunar = "1.5", Kilometers = "576600" } }]
            }] }
        };
        return new HttpResponseMessage(HttpStatusCode.OK) { Content = new StringContent(JsonSerializer.Serialize(data)) };
    }

    public void Dispose()
    {
        if (File.Exists(SubscriptionsPath)) File.Delete(SubscriptionsPath);
        if (File.Exists(HistoryPath)) File.Delete(HistoryPath);
        if (Directory.Exists(_directory)) Directory.Delete(_directory);
    }
}
