using Microsoft.EntityFrameworkCore;

namespace NearEarth.Api.Data;

public sealed class NearEarthDbContext(DbContextOptions<NearEarthDbContext> options) : DbContext(options)
{
    public DbSet<ArchivedAsteroid> Asteroids => Set<ArchivedAsteroid>();
    public DbSet<ArchivedApproach> CloseApproaches => Set<ArchivedApproach>();
    public DbSet<ArchiveSyncLog> SyncLogs => Set<ArchiveSyncLog>();
    public DbSet<StoredAlertSubscription> AlertSubscriptions => Set<StoredAlertSubscription>();
    public DbSet<StoredDeliveryKey> AlertDeliveryKeys => Set<StoredDeliveryKey>();
    public DbSet<StoredAlertHistory> AlertHistory => Set<StoredAlertHistory>();
    public DbSet<DatabaseImport> Imports => Set<DatabaseImport>();

    protected override void OnModelCreating(ModelBuilder model)
    {
        model.Entity<ArchivedAsteroid>().HasKey(x => x.Id);
        model.Entity<ArchivedApproach>().HasKey(x => new { x.AsteroidId, x.EncounterKey });
        model.Entity<ArchivedApproach>().HasIndex(x => x.Date);
        model.Entity<ArchivedApproach>().HasOne<ArchivedAsteroid>().WithMany().HasForeignKey(x => x.AsteroidId);
        model.Entity<ArchiveSyncLog>().HasIndex(x => new { x.StartDate, x.EndDate, x.RetrievedAtUtc }).IsUnique();
        model.Entity<StoredAlertSubscription>().HasKey(x => x.Id);
        model.Entity<StoredDeliveryKey>().HasKey(x => x.Key);
        model.Entity<DatabaseImport>().HasKey(x => x.Name);
    }
}

public sealed class ArchivedAsteroid
{
    public string Id { get; set; } = "";
    public string Name { get; set; } = "";
    public DateTime RetrievedAtUtc { get; set; }
}

public sealed class ArchivedApproach
{
    public string AsteroidId { get; set; } = "";
    public string EncounterKey { get; set; } = "";
    public string Date { get; set; } = "";
    public DateTime RetrievedAtUtc { get; set; }
    public string Payload { get; set; } = "";
}

public sealed class ArchiveSyncLog
{
    public long Id { get; set; }
    public string StartDate { get; set; } = "";
    public string EndDate { get; set; } = "";
    public DateTime RetrievedAtUtc { get; set; }
    public int RecordCount { get; set; }
}

public sealed class StoredAlertSubscription
{
    public Guid Id { get; set; }
    public string Payload { get; set; } = "";
}

public sealed class StoredDeliveryKey
{
    public string Key { get; set; } = "";
}

public sealed class StoredAlertHistory
{
    public long Id { get; set; }
    public string Payload { get; set; } = "";
}

public sealed class DatabaseImport
{
    public string Name { get; set; } = "";
}
