using System.Collections.Concurrent;
using System.Security.Cryptography;
using System.Text;
using System.Text.Json;

namespace NearEarth.Api.Features;

public sealed record SourceSnapshot<T>(string SourceUrl, DateTimeOffset? RetrievedAtUtc, string Status, T? Data)
    where T : class;

public sealed class SourceSnapshotStore(IHostEnvironment environment, IConfiguration config, ILogger<SourceSnapshotStore> logger)
{
    private readonly string directory = Path.Combine(environment.ContentRootPath, "App_Data", "monitoring");
    private readonly bool enabled = config.GetValue("Monitoring:PersistSnapshots", true);
    internal TimeSpan MaxAge { get; } = TimeSpan.FromDays(Math.Clamp(config.GetValue("Monitoring:MaxSnapshotAgeDays", 7), 1, 30));

    private string PathFor(string url) =>
        Path.Combine(directory, Convert.ToHexString(SHA256.HashData(Encoding.UTF8.GetBytes(url))) + ".json");

    internal async Task<SourceSnapshot<T>?> ReadAsync<T>(string url) where T : class
    {
        if (!enabled) return null;
        try
        {
            await using var file = File.OpenRead(PathFor(url));
            var snapshot = await JsonSerializer.DeserializeAsync<SourceSnapshot<T>>(file);
            return snapshot is { Status: "available", Data: not null } && snapshot.SourceUrl == url ? snapshot : null;
        }
        catch (Exception ex) when (ex is FileNotFoundException or DirectoryNotFoundException) { return null; }
        catch (Exception ex) when (ex is IOException or UnauthorizedAccessException or JsonException)
        {
            logger.LogWarning("Could not read a monitoring snapshot for {Source}. Error type {ErrorType}", url, ex.GetType().Name);
            return null;
        }
    }

    internal async Task WriteAsync<T>(SourceSnapshot<T> snapshot) where T : class
    {
        if (!enabled) return;
        var path = PathFor(snapshot.SourceUrl);
        var temporary = path + "." + Guid.NewGuid().ToString("N") + ".tmp";
        try
        {
            Directory.CreateDirectory(directory);
            await using (var file = File.Create(temporary))
            {
                await JsonSerializer.SerializeAsync(file, snapshot);
            }
            File.Move(temporary, path, overwrite: true);
        }
        catch (Exception ex) when (ex is IOException or UnauthorizedAccessException or JsonException)
        {
            logger.LogWarning("Could not save a monitoring snapshot for {Source}. Error type {ErrorType}",
                snapshot.SourceUrl, ex.GetType().Name);
            try { File.Delete(temporary); }
            catch (Exception cleanup) when (cleanup is IOException or UnauthorizedAccessException) { }
        }
    }
}

internal sealed class SourceCache<T>(TimeProvider clock, SourceSnapshotStore? store) where T : class
{
    private sealed class Entry
    {
        public readonly SemaphoreSlim Gate = new(1);
        public DateTimeOffset NextAttempt;
        public SourceSnapshot<T>? Snapshot;
        public bool DiskChecked;
    }

    private readonly ConcurrentDictionary<string, Entry> entries = new();
    private TimeSpan MaxAge => store?.MaxAge ?? TimeSpan.FromDays(7);

    public async Task<SourceSnapshot<T>?> ReadCachedAsync(string url, TimeSpan interval, CancellationToken token)
    {
        var entry = entries.GetOrAdd(url, _ => new Entry());
        await entry.Gate.WaitAsync(token);
        try
        {
            await RestoreAsync(entry, url, interval);
            var now = clock.GetUtcNow();
            var snapshot = entry.Snapshot;
            if (snapshot is not { Data: not null, RetrievedAtUtc: { } retrieved } || now - retrieved >= MaxAge) return null;
            return now - retrieved >= interval ? snapshot with { Status = "stale" } : snapshot;
        }
        finally { entry.Gate.Release(); }
    }

    private async Task RestoreAsync(Entry entry, string url, TimeSpan interval)
    {
        if (entry.DiskChecked) return;
        entry.DiskChecked = true;
        if (store is null) return;
        var saved = await store.ReadAsync<T>(url);
        var now = clock.GetUtcNow();
        if (saved?.RetrievedAtUtc is { } retained && retained <= now && now - retained < MaxAge)
        {
            entry.Snapshot = saved;
            entry.NextAttempt = retained + interval;
        }
    }

    public async Task<SourceSnapshot<T>> ReadAsync(
        string url, TimeSpan interval, Func<Task<T>> fetch, ILogger logger, CancellationToken cancellationToken)
    {
        var entry = entries.GetOrAdd(url, _ => new Entry());
        await entry.Gate.WaitAsync(cancellationToken);
        try
        {
            var now = clock.GetUtcNow();
            await RestoreAsync(entry, url, interval);
            if (entry.Snapshot is { Status: "stale", RetrievedAtUtc: { } staleAt } && now - staleAt >= MaxAge)
                entry.Snapshot = new(url, null, "unavailable", null);

            if (clock.GetUtcNow() < entry.NextAttempt && entry.Snapshot is not null)
                return entry.Snapshot;

            try
            {
                var data = await fetch();
                var retrievedAt = clock.GetUtcNow();
                entry.NextAttempt = retrievedAt + interval;
                var snapshot = new SourceSnapshot<T>(url, retrievedAt, "available", data);
                entry.Snapshot = snapshot;
                if (store is not null) await store.WriteAsync(snapshot);
                return snapshot;
            }
            catch (Exception ex) when (ex is HttpRequestException or OperationCanceledException
                                       or FormatException or System.Text.Json.JsonException or IOException)
            {
                logger.LogWarning("Source refresh failed for {Source}. Error type {ErrorType}", url, ex.GetType().Name);
                var prior = entry.Snapshot?.RetrievedAtUtc is { } priorAt && clock.GetUtcNow() - priorAt < MaxAge
                    ? entry.Snapshot : null;
                entry.NextAttempt = clock.GetUtcNow() + interval;
                return entry.Snapshot = new(url, prior?.RetrievedAtUtc,
                    prior?.Data is null ? "unavailable" : "stale", prior?.Data);
            }
        }
        finally
        {
            entry.Gate.Release();
        }
    }
}
