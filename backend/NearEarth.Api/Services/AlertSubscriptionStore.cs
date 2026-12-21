using NearEarth.Api.Models.Alerts;

using NearEarth.Api.Data;

namespace NearEarth.Api.Services;

public class AlertSubscription
{
    public Guid Id { get; set; }
    public EmailAlertSettings Settings { get; set; } = new();
    public bool Enabled { get; set; }
    public DateTime UpdatedAtUtc { get; set; }
    public DateTime? LastCheckedAtUtc { get; set; }
    public DateTime? LastSentAtUtc { get; set; }
    public string? LastError { get; set; }
}

public class AlertSubscriptionStore
{
    private readonly object _lock = new();
    private readonly SemaphoreSlim _changed = new(0, 1);
    private readonly string? _path;
    private readonly DatabaseAlertStore? _database;
    private readonly List<AlertSubscription> _subscriptions;

    public AlertSubscriptionStore(IHostEnvironment environment)
        : this(Path.Combine(environment.ContentRootPath, "App_Data", "email-alert-subscriptions.json")) { }

    public AlertSubscriptionStore(string path)
    {
        _path = path;
        _subscriptions = AlertStorage.Read(path, new List<AlertSubscription>());
    }

    public AlertSubscriptionStore(DatabaseAlertStore database)
    {
        _database = database;
        _subscriptions = database.ReadSubscriptions();
    }

    public AlertSubscription? Get(Guid id)
    {
        lock (_lock)
        {
            var subscription = _subscriptions.Find(item => item.Id == id);
            return subscription == null ? null : AlertStorage.Copy(subscription);
        }
    }

    public AlertSubscription? Save(Guid? id, EmailAlertSettings settings, bool enabled = true)
    {
        lock (_lock)
        {
            var next = AlertStorage.Copy(_subscriptions);
            var subscription = id.HasValue ? next.Find(item => item.Id == id.Value) : null;
            if (id.HasValue && subscription == null) return null;
            if (subscription == null)
            {
                subscription = new AlertSubscription { Id = Guid.NewGuid() };
                next.Add(subscription);
            }

            if (!string.Equals(subscription.Settings.Email, settings.Email, StringComparison.OrdinalIgnoreCase))
            {
                subscription.LastSentAtUtc = null;
                subscription.LastCheckedAtUtc = null;
                subscription.LastError = null;
            }
            subscription.Settings = AlertStorage.Copy(settings);
            subscription.Settings.StartDate = null;
            subscription.Enabled = enabled;
            subscription.UpdatedAtUtc = DateTime.UtcNow;
            Commit(next);
            SignalChange();
            return AlertStorage.Copy(subscription);
        }
    }

    public bool Disable(Guid id)
    {
        lock (_lock)
        {
            var next = AlertStorage.Copy(_subscriptions);
            var subscription = next.Find(item => item.Id == id);
            if (subscription == null) return false;
            subscription.Enabled = false;
            subscription.UpdatedAtUtc = DateTime.UtcNow;
            Commit(next);
            SignalChange();
            return true;
        }
    }

    public List<AlertSubscription> GetDue(DateTime nowUtc, TimeSpan interval)
    {
        lock (_lock)
        {
            return AlertStorage.Copy(_subscriptions.Where(item => item.Enabled &&
                NextCheckAt(item, nowUtc, interval) <= nowUtc).ToList());
        }
    }

    public void CompleteCheck(AlertSubscription checkedSubscription, DateTime startedAtUtc, bool sent, string? error)
    {
        lock (_lock)
        {
            var next = AlertStorage.Copy(_subscriptions);
            var subscription = next.Find(item => item.Id == checkedSubscription.Id);
            if (subscription == null || !string.Equals(subscription.Settings.Email, checkedSubscription.Settings.Email,
                    StringComparison.OrdinalIgnoreCase)) return;
            if (subscription.UpdatedAtUtc != checkedSubscription.UpdatedAtUtc && !sent) return;
            subscription.LastCheckedAtUtc = startedAtUtc;
            if (sent) subscription.LastSentAtUtc = DateTime.UtcNow;
            subscription.LastError = error;
            Commit(next);
        }
    }

    public TimeSpan GetNextDelay(DateTime nowUtc, TimeSpan interval)
    {
        lock (_lock)
        {
            var active = _subscriptions.Where(item => item.Enabled).ToList();
            if (active.Count == 0) return Timeout.InfiniteTimeSpan;
            var next = active.Min(item => NextCheckAt(item, nowUtc, interval));
            return next > nowUtc ? next - nowUtc : TimeSpan.Zero;
        }
    }

    internal static DateTime NextCheckAt(AlertSubscription subscription, DateTime nowUtc, TimeSpan retryInterval)
    {
        var settings = subscription.Settings;
        var zone = TimeZoneInfo.FindSystemTimeZoneById(settings.TimeZoneId);
        var today = TimeZoneInfo.ConvertTimeFromUtc(nowUtc, zone).Date;
        var weekly = settings.Frequency == "weekly";
        var periodStart = weekly ? today.AddDays(-((int)today.DayOfWeek + 6) % 7) : today;
        var nextPeriod = periodStart.AddDays(weekly ? 7 : 1);
        var scheduled = ToUtc(periodStart.Add(settings.DeliveryTime.ToTimeSpan()), zone);
        var nextScheduled = ToUtc(nextPeriod.Add(settings.DeliveryTime.ToTimeSpan()), zone);

        if (subscription.LastCheckedAtUtc is not DateTime lastCheck ||
            TimeZoneInfo.ConvertTimeFromUtc(lastCheck, zone) < periodStart) return scheduled;

        if (subscription.LastError == null) return nextScheduled;
        var retry = lastCheck + retryInterval;
        if (retry < scheduled) retry = scheduled;
        return retry < nextScheduled ? retry : nextScheduled;
    }

    private static DateTime ToUtc(DateTime localTime, TimeZoneInfo zone)
    {
        localTime = DateTime.SpecifyKind(localTime, DateTimeKind.Unspecified);
        while (zone.IsInvalidTime(localTime)) localTime = localTime.AddMinutes(1);
        if (zone.IsAmbiguousTime(localTime))
            return new DateTimeOffset(localTime, zone.GetAmbiguousTimeOffsets(localTime).Max()).UtcDateTime;
        return TimeZoneInfo.ConvertTimeToUtc(localTime, zone);
    }

    public Task<bool> WaitForChangeAsync(TimeSpan delay, CancellationToken cancellationToken) => _changed.WaitAsync(delay, cancellationToken);

    private void SignalChange()
    {
        if (_changed.CurrentCount == 0) _changed.Release();
    }

    private void Commit(List<AlertSubscription> next)
    {
        if (_database is not null) _database.WriteSubscriptions(next);
        else AlertStorage.Write(_path!, next);
        _subscriptions.Clear();
        _subscriptions.AddRange(next);
    }
}
