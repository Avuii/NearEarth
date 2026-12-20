using System.Text.Json;
using Microsoft.EntityFrameworkCore;
using NearEarth.Api.Models.Alerts;
using NearEarth.Api.Services;

namespace NearEarth.Api.Data;

public sealed class DatabaseAlertStore(IDbContextFactory<NearEarthDbContext> factory, IHostEnvironment environment)
{
    private static readonly JsonSerializerOptions JsonOptions = new(JsonSerializerDefaults.Web);
    private readonly string directory = Path.Combine(environment.ContentRootPath, "App_Data");

    public List<AlertSubscription> ReadSubscriptions()
    {
        using var db = factory.CreateDbContext();
        using var transaction = db.Database.BeginTransaction();
        if (!db.Imports.Any(x => x.Name == "alert-subscriptions-v1"))
        {
            var legacy = AlertStorage.Read(Path.Combine(directory, "email-alert-subscriptions.json"), new List<AlertSubscription>());
            foreach (var subscription in legacy)
                db.AlertSubscriptions.Add(new StoredAlertSubscription { Id = subscription.Id, Payload = Serialize(subscription) });
            db.Imports.Add(new DatabaseImport { Name = "alert-subscriptions-v1" });
            db.SaveChanges();
        }
        var result = db.AlertSubscriptions.AsNoTracking().ToList().Select(row => Deserialize<AlertSubscription>(row.Payload)).ToList();
        transaction.Commit();
        return result;
    }

    public void WriteSubscriptions(IReadOnlyCollection<AlertSubscription> subscriptions)
    {
        using var db = factory.CreateDbContext();
        var existing = db.AlertSubscriptions.ToDictionary(x => x.Id);
        foreach (var subscription in subscriptions)
        {
            if (existing.TryGetValue(subscription.Id, out var row))
                row.Payload = Serialize(subscription);
            else db.AlertSubscriptions.Add(new StoredAlertSubscription { Id = subscription.Id, Payload = Serialize(subscription) });
        }
        db.SaveChanges();
    }

    public NotificationHistoryState ReadHistory()
    {
        using var db = factory.CreateDbContext();
        using var transaction = db.Database.BeginTransaction();
        if (!db.Imports.Any(x => x.Name == "alert-history-v1"))
        {
            var legacy = AlertStorage.Read(Path.Combine(directory, "email-alert-history.json"), new NotificationHistoryState());
            db.AlertDeliveryKeys.AddRange(legacy.SentKeys.Distinct().Select(key => new StoredDeliveryKey { Key = key }));
            db.AlertHistory.AddRange(legacy.History.Select(alert => new StoredAlertHistory { Payload = Serialize(alert) }));
            db.Imports.Add(new DatabaseImport { Name = "alert-history-v1" });
            db.SaveChanges();
        }
        var result = new NotificationHistoryState
        {
            SentKeys = db.AlertDeliveryKeys.AsNoTracking().Select(row => row.Key).ToList(),
            History = db.AlertHistory.AsNoTracking().OrderBy(row => row.Id).ToList().Select(row => Deserialize<NeoAlert>(row.Payload)).ToList()
        };
        transaction.Commit();
        return result;
    }

    public void AppendHistory(IReadOnlyCollection<(string Key, NeoAlert Alert)> deliveries)
    {
        using var db = factory.CreateDbContext();
        foreach (var (key, alert) in deliveries)
        {
            db.AlertDeliveryKeys.Add(new StoredDeliveryKey { Key = key });
            db.AlertHistory.Add(new StoredAlertHistory { Payload = Serialize(alert) });
        }
        db.SaveChanges();
    }

    private static string Serialize<T>(T value) => JsonSerializer.Serialize(value, JsonOptions);
    private static T Deserialize<T>(string payload) => JsonSerializer.Deserialize<T>(payload, JsonOptions)
        ?? throw new InvalidDataException("Invalid stored alert data.");
}
