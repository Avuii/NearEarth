using NearEarth.Api.Models.Alerts;

using NearEarth.Api.Data;

namespace NearEarth.Api.Services;

public class NotificationHistoryService
{
    private readonly object _lock = new();
    private readonly HashSet<string> _sentKeys = new();
    private readonly List<NeoAlert> _history = new();
    private readonly string? _path;
    private readonly DatabaseAlertStore? _database;
    public SemaphoreSlim DeliveryLock { get; } = new(1, 1);

    public NotificationHistoryService() { }

    public NotificationHistoryService(IHostEnvironment environment)
        : this(Path.Combine(environment.ContentRootPath, "App_Data", "email-alert-history.json")) { }

    public NotificationHistoryService(string path)
    {
        _path = path;
        var state = AlertStorage.Read(path, new NotificationHistoryState());
        _sentKeys.UnionWith(state.SentKeys);
        _history.AddRange(state.History);
    }

    public NotificationHistoryService(DatabaseAlertStore database)
    {
        _database = database;
        var state = database.ReadHistory();
        _sentKeys.UnionWith(state.SentKeys);
        _history.AddRange(state.History);
    }

    public bool WasSent(string key)
    {
        lock (_lock)
        {
            return _sentKeys.Contains(key);
        }
    }

    public string? GetChannelStatus(string key)
    {
        lock (_lock)
        {
            return _history.LastOrDefault(alert => alert.ChannelDeliveryKey == key)?.DeliveryStatus;
        }
    }

    public void MarkAsSent(string key, NeoAlert alert) => MarkAsSent([(key, alert)]);

    public void MarkAsSent(IEnumerable<(string Key, NeoAlert Alert)> deliveries) => RecordDeliveryOutcomes(deliveries);

    public void RecordDeliveryOutcomes(IEnumerable<(string Key, NeoAlert Alert)> deliveries)
    {
        lock (_lock)
        {
            var pending = deliveries.Where(item => !_sentKeys.Contains(item.Key)).DistinctBy(item => item.Key).ToArray();
            if (_database is not null) _database.AppendHistory(pending);
            foreach (var (key, alert) in pending)
            {
                if (_sentKeys.Add(key)) _history.Add(alert);
            }
            if (_path != null)
            {
                AlertStorage.Write(_path, new NotificationHistoryState { SentKeys = _sentKeys.ToList(), History = _history });
            }
        }
    }

    public List<NeoAlert> GetHistory()
    {
        lock (_lock)
        {
            return _history
                .OrderByDescending(x => x.CreatedAtUtc)
                .ToList();
        }
    }

    public List<NeoAlert> GetRecipientHistory(string email)
    {
        var recipient = email.Trim().ToLowerInvariant();
        lock (_lock)
        {
            return _history.Where(alert => alert.RuleType != AlertRuleType.SatellitePass && alert.DeliveryChannel is null &&
                    (_sentKeys.Contains($"{recipient}_{alert.AlertId}") ||
                    (!alert.IsStandaloneAlert() && _sentKeys.Contains($"{recipient}_approach_{alert.ObjectId}_{alert.CloseApproachDate}"))))
                .OrderByDescending(alert => alert.CreatedAtUtc).DistinctBy(alert => alert.AlertId).ToList();
        }
    }
}

public class NotificationHistoryState
{
    public List<string> SentKeys { get; set; } = new();
    public List<NeoAlert> History { get; set; } = new();
}
