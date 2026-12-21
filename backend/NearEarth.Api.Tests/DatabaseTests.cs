using Microsoft.EntityFrameworkCore;
using System.Net;
using Microsoft.Extensions.Caching.Memory;
using NearEarth.Api.Options;
using Microsoft.Extensions.FileProviders;
using Microsoft.Extensions.Hosting;
using Microsoft.Extensions.Logging.Abstractions;
using NearEarth.Api.Data;
using NearEarth.Api.Models.Alerts;
using NearEarth.Api.Models.Dashboard;
using NearEarth.Api.Services;
using Xunit;

namespace NearEarth.Api.Tests;

public sealed class DatabaseTests : IDisposable
{
    private readonly string directory = Path.Combine(Path.GetTempPath(), "NearEarth-db-tests-" + Guid.NewGuid().ToString("N"));

    [Fact]
    public async Task DashboardCanUseCoveredArchiveWhenLiveFeedFails()
    {
        var factory = CreateFactory();
        await using (var db = factory.CreateDbContext()) await db.Database.MigrateAsync();
        var archive = new AsteroidArchive(factory, NullLogger<AsteroidArchive>.Instance);
        var synced = new DateTime(2026, 12, 18, 12, 0, 0, DateTimeKind.Utc);
        await archive.RecordAsync("2026-12-18", "2026-12-20", synced,
            [new DashboardNeoItem { Id="123", Name="Example", CloseApproachDate="2026-12-19", OrbitingBody="Earth" }], default);
        using var cache = new MemoryCache(new MemoryCacheOptions());
        var handler = new StubHandler(_ => Task.FromResult(new HttpResponseMessage(HttpStatusCode.ServiceUnavailable)));
        var nasa = new NasaNeoWsService(new HttpClient(handler),cache,
            Microsoft.Extensions.Options.Options.Create(new NasaOptions { BaseUrl="https://nasa.example", ApiKey="test" }));
        var dashboard = new DashboardService(nasa,archive);
        var result = await dashboard.GetDashboardAsync("2026-12-18", "2026-12-20", allowArchivedFallback:true);
        Assert.Equal("stale",result.Status);
        Assert.Equal(synced,result.LastSyncedAtUtc);
        Assert.Equal("123",Assert.Single(result.Objects).Id);
        await Assert.ThrowsAsync<HttpRequestException>(()=>dashboard.GetDashboardAsync("2026-12-18","2026-12-21",allowArchivedFallback:true));
        await Assert.ThrowsAsync<HttpRequestException>(()=>dashboard.GetDashboardAsync("2026-12-18","2026-12-20"));
    }

    [Fact]
    public async Task ArchiveMigratesAndRetainsLatestEncounterWithoutDuplicateSyncs()
    {
        var factory = CreateFactory();
        await using (var db = factory.CreateDbContext())
            await db.Database.MigrateAsync();
        var archive = new AsteroidArchive(factory, NullLogger<AsteroidArchive>.Instance);
        var retrieved = new DateTime(2026, 12, 18, 12, 0, 0, DateTimeKind.Utc);
        var item = new DashboardNeoItem { Id = "123", Name = "Example", CloseApproachDate = "2026-12-19",
            CloseApproachEpochMs = 1797638400000, OrbitingBody = "Earth", MissDistanceLunar = 5 };
        await archive.RecordAsync("2026-12-18", "2026-12-20", retrieved, [item], default);
        await archive.RecordAsync("2026-12-18", "2026-12-20", retrieved, [item], default);
        item.MissDistanceLunar = 4;
        await archive.RecordAsync("2026-12-18", "2026-12-20", retrieved.AddMinutes(1), [item], default);
        item.MissDistanceLunar = 7;
        await archive.RecordAsync("2026-12-18", "2026-12-20", retrieved.AddMinutes(-1), [item], default);
        var restarted = new AsteroidArchive(factory, NullLogger<AsteroidArchive>.Instance);
        var data = await restarted.ReadAsync("2026-12-19", "2026-12-19", default);
        Assert.Equal(1, data.Total);
        Assert.Equal(4, Assert.Single(data.Items).Object.MissDistanceLunar);
        Assert.Equal(retrieved.AddMinutes(1), data.Items[0].RetrievedAtUtc);
        Assert.Equal(3, data.SyncWindows.Length);
        Assert.Equal(DateTimeKind.Utc, data.SyncWindows[0].RetrievedAtUtc.Kind);
    }

    [Fact]
    public async Task LegacyAlertsImportOnceAndPreserveDeliveryKeysAndUpdates()
    {
        var factory = CreateFactory();
        await using (var db = factory.CreateDbContext())
            await db.Database.MigrateAsync();
        var environment = new TestEnvironment { ContentRootPath = directory };
        var subscriptionFile = Path.Combine(directory, "App_Data", "email-alert-subscriptions.json");
        var historyFile = Path.Combine(directory, "App_Data", "email-alert-history.json");
        var legacy = new AlertSubscriptionStore(subscriptionFile);
        var saved = legacy.Save(null, new EmailAlertSettings { Email = "example@example.org", MinimumKp = 5 })!;
        new NotificationHistoryService(historyFile).MarkAsSent("already-sent", new NeoAlert { AlertId = "legacy" });
        var originalSubscriptions = File.ReadAllText(subscriptionFile);
        var originalHistory = File.ReadAllText(historyFile);

        var database = new DatabaseAlertStore(factory, environment);
        var subscriptions = new AlertSubscriptionStore(database);
        var history = new NotificationHistoryService(database);
        Assert.Equal(5, subscriptions.Get(saved.Id)!.Settings.MinimumKp);
        var now = DateTime.UtcNow;
        var pass = subscriptions.SchedulePass(saved.Id, new SatellitePassReminderRequest(25544, "ISS", new DateTimeOffset(now.AddHours(1))), now)!;
        Assert.True(subscriptions.Disable(saved.Id));
        Assert.True(history.WasSent("already-sent"));
        history.MarkAsSent("new-key", new NeoAlert { AlertId = "new" });
        history.MarkAsSent("new-key", new NeoAlert { AlertId = "duplicate" });

        var restarted = new DatabaseAlertStore(factory, environment);
        var restoredSubscription = new AlertSubscriptionStore(restarted).Get(saved.Id)!;
        Assert.False(restoredSubscription.Enabled);
        Assert.Equal(pass.Id, Assert.Single(restoredSubscription.PassReminders).Id);
        var restoredHistory = new NotificationHistoryService(restarted);
        Assert.True(restoredHistory.WasSent("new-key"));
        Assert.True(restoredHistory.WasSent("already-sent"));
        Assert.Equal(2, restoredHistory.GetHistory().Count);
        Assert.Equal(originalSubscriptions, File.ReadAllText(subscriptionFile));
        Assert.Equal(originalHistory, File.ReadAllText(historyFile));
    }

    private TestFactory CreateFactory()
    {
        Directory.CreateDirectory(Path.Combine(directory, "App_Data"));
        return new TestFactory(new DbContextOptionsBuilder<NearEarthDbContext>()
            .UseSqlite($"Data Source={Path.Combine(directory, "App_Data", "nearearth.db")};Pooling=False").Options);
    }

    public void Dispose()
    {
        if (Directory.Exists(directory)) Directory.Delete(directory, recursive: true);
    }

    private sealed class TestFactory(DbContextOptions<NearEarthDbContext> options) : IDbContextFactory<NearEarthDbContext>
    {
        public NearEarthDbContext CreateDbContext() => new(options);
    }

    private sealed class TestEnvironment : IHostEnvironment
    {
        public string EnvironmentName { get; set; } = "Testing";
        public string ApplicationName { get; set; } = "NearEarth.Tests";
        public string ContentRootPath { get; set; } = "";
        public IFileProvider ContentRootFileProvider { get; set; } = new NullFileProvider();
    }
}
