using System.Globalization;
using System.Text.Json;
using Microsoft.EntityFrameworkCore;
using NearEarth.Api.Models.Dashboard;

namespace NearEarth.Api.Data;

public sealed record ArchiveWindow(string StartDate, string EndDate, int Total, ArchivedEncounter[] Items,
    ArchiveSyncLog[] SyncWindows);
public sealed record ArchivedEncounter(DashboardNeoItem Object, DateTime RetrievedAtUtc);

public sealed class AsteroidArchive(IDbContextFactory<NearEarthDbContext> factory, ILogger<AsteroidArchive> logger)
{
    private readonly SemaphoreSlim gate = new(1);
    private static readonly JsonSerializerOptions JsonOptions = new(JsonSerializerDefaults.Web);

    public async Task RecordAsync(string start, string end, DateTime retrievedAtUtc, List<DashboardNeoItem> objects,
        CancellationToken token)
    {
        await gate.WaitAsync(token);
        try
        {
            await using var db = await factory.CreateDbContextAsync(token);
            if (await db.SyncLogs.AnyAsync(x => x.StartDate == start && x.EndDate == end && x.RetrievedAtUtc == retrievedAtUtc, token))
                return;
            var valid = objects.Where(x => !string.IsNullOrWhiteSpace(x.Id) &&
                DateOnly.TryParseExact(x.CloseApproachDate, "yyyy-MM-dd", CultureInfo.InvariantCulture, DateTimeStyles.None, out _) &&
                string.CompareOrdinal(x.CloseApproachDate, start) >= 0 && string.CompareOrdinal(x.CloseApproachDate, end) <= 0).ToArray();
            var ids = valid.Select(x => x.Id).Distinct().ToArray();
            var asteroids = await db.Asteroids.Where(x => ids.Contains(x.Id)).ToDictionaryAsync(x => x.Id, token);
            var approaches = await db.CloseApproaches.Where(x => ids.Contains(x.AsteroidId) &&
                string.Compare(x.Date, start) >= 0 && string.Compare(x.Date, end) <= 0)
                .ToDictionaryAsync(x => (x.AsteroidId, x.EncounterKey), token);
            foreach (var item in valid)
            {
                if (!asteroids.TryGetValue(item.Id, out var asteroid))
                {
                    asteroid = new ArchivedAsteroid { Id = item.Id };
                    db.Asteroids.Add(asteroid);
                    asteroids.Add(item.Id, asteroid);
                }
                if (asteroid.RetrievedAtUtc <= retrievedAtUtc)
                {
                    asteroid.Name = item.Name;
                    asteroid.RetrievedAtUtc = retrievedAtUtc;
                }
                var encounterKey = item.OrbitingBody + ":" + (item.CloseApproachEpochMs?.ToString(CultureInfo.InvariantCulture)
                    ?? (string.IsNullOrWhiteSpace(item.CloseApproachDateFull) ? item.CloseApproachDate : item.CloseApproachDateFull));
                if (!approaches.TryGetValue((item.Id, encounterKey), out var approach))
                {
                    approach = new ArchivedApproach { AsteroidId = item.Id, EncounterKey = encounterKey };
                    db.CloseApproaches.Add(approach);
                    approaches.Add((item.Id, encounterKey), approach);
                }
                if (approach.RetrievedAtUtc <= retrievedAtUtc)
                {
                    approach.Date = item.CloseApproachDate;
                    approach.RetrievedAtUtc = retrievedAtUtc;
                    approach.Payload = JsonSerializer.Serialize(item, JsonOptions);
                }
            }
            db.SyncLogs.Add(new ArchiveSyncLog { StartDate = start, EndDate = end, RetrievedAtUtc = retrievedAtUtc, RecordCount = valid.Length });
            await db.SaveChangesAsync(token);
        }
        catch (Exception ex) when (ex is DbUpdateException or Microsoft.Data.Sqlite.SqliteException)
        {
            logger.LogWarning("Could not archive NASA encounter data. Error type {ErrorType}", ex.GetType().Name);
        }
        finally { gate.Release(); }
    }

    public async Task<ArchiveWindow> ReadAsync(string start, string end, CancellationToken token)
    {
        await using var db = await factory.CreateDbContextAsync(token);
        var matches = db.CloseApproaches.AsNoTracking().Where(x => string.Compare(x.Date, start) >= 0 &&
            string.Compare(x.Date, end) <= 0);
        var total = await matches.CountAsync(token);
        var rows = await matches.OrderBy(x => x.Date).ThenBy(x => x.AsteroidId).ThenBy(x => x.EncounterKey).Take(5000).ToArrayAsync(token);
        var windows = await db.SyncLogs.AsNoTracking().Where(x => string.Compare(x.StartDate, end) <= 0 &&
            string.Compare(x.EndDate, start) >= 0).OrderByDescending(x => x.RetrievedAtUtc).Take(100).ToArrayAsync(token);
        foreach (var window in windows)
            window.RetrievedAtUtc = DateTime.SpecifyKind(window.RetrievedAtUtc, DateTimeKind.Utc);
        return new(start, end, total, rows.Select(row => new ArchivedEncounter(
            JsonSerializer.Deserialize<DashboardNeoItem>(row.Payload, JsonOptions)!,
            DateTime.SpecifyKind(row.RetrievedAtUtc, DateTimeKind.Utc))).ToArray(), windows);
    }
}
