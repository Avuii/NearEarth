using System.Net;
using System.Threading.RateLimiting;
using Microsoft.AspNetCore.RateLimiting;
using NearEarth.Api.Features;
using NearEarth.Api.Options;
using NearEarth.Api.Services;
using Microsoft.EntityFrameworkCore;
using Microsoft.Data.Sqlite;
using NearEarth.Api.Data;

var builder = WebApplication.CreateBuilder(args);

builder.Services.Configure<NasaOptions>(builder.Configuration.GetSection("Nasa"));

builder.Services.AddMemoryCache();
var databaseDirectory = Path.Combine(builder.Environment.ContentRootPath, "App_Data");
var databasePath = Path.Combine(databaseDirectory, "nearearth.db");
builder.Services.AddDbContextFactory<NearEarthDbContext>(options => options.UseSqlite(
    new SqliteConnectionStringBuilder { DataSource = databasePath }.ToString()));
builder.Services.AddSingleton<AsteroidArchive>();
builder.Services.AddSingleton<DatabaseAlertStore>();

builder.Services.AddHttpClient<NasaNeoWsService>(client => client.Timeout = TimeSpan.FromSeconds(18))
    .RemoveAllLoggers();
builder.Services.AddHttpClient<EmailNotificationSender>();
builder.Services.AddSingleton<WebPushKeys>();
builder.Services.AddHttpClient<WebPushNotificationSender>(client => client.Timeout = TimeSpan.FromSeconds(15))
    .ConfigurePrimaryHttpMessageHandler(() => new HttpClientHandler { AllowAutoRedirect = false }).RemoveAllLoggers();
builder.Services.AddHttpClient<SmsNotificationSender>(client => client.Timeout = TimeSpan.FromSeconds(15))
    .ConfigurePrimaryHttpMessageHandler(() => new HttpClientHandler { AllowAutoRedirect = false }).RemoveAllLoggers();
builder.Services.AddScoped<ChannelNotificationService>();
builder.Services.AddSingleton(TimeProvider.System);
builder.Services.AddSingleton<SourceSnapshotStore>();
builder.Services.AddSingleton<SatelliteCatalog>();
builder.Services.AddSingleton<SpaceWeather>();
builder.Services.AddSingleton<JplAsteroidSearch>();
foreach (var source in new[] { "CelesTrak", "Swpc", "Donki", "Gfz", "JplSbdb" })
{
    builder.Services.AddHttpClient(source, client =>
        {
            client.Timeout = TimeSpan.FromSeconds(15);
            if (source == "JplSbdb")
                client.DefaultRequestHeaders.UserAgent.ParseAdd("NearEarth/2.0 (+https://github.com/Avuii/NearEarth/issues)");
        })
        .ConfigurePrimaryHttpMessageHandler(() => new HttpClientHandler
        {
            AllowAutoRedirect = false,
            AutomaticDecompression = DecompressionMethods.All
        })
        .RemoveAllLoggers();
}
builder.Services.AddHealthChecks();
builder.Services.AddRateLimiter(options =>
{
    options.RejectionStatusCode = StatusCodes.Status429TooManyRequests;
    options.AddPolicy("TestEmail", context => RateLimitPartition.GetFixedWindowLimiter(
        context.Connection.RemoteIpAddress?.ToString() ?? "unknown", _ => new FixedWindowRateLimiterOptions { PermitLimit = 1, Window = TimeSpan.FromMinutes(5) }));
    options.AddPolicy("SmsVerification", context => RateLimitPartition.GetFixedWindowLimiter(
        context.Connection.RemoteIpAddress?.ToString() ?? "unknown", _ => new FixedWindowRateLimiterOptions { PermitLimit = 3, Window = TimeSpan.FromMinutes(5) }));
    options.AddPolicy("SmsConfirmation", context => RateLimitPartition.GetFixedWindowLimiter(
        context.Connection.RemoteIpAddress?.ToString() ?? "unknown", _ => new FixedWindowRateLimiterOptions { PermitLimit = 10, Window = TimeSpan.FromMinutes(5) }));
    options.AddPolicy("TestChannel", context => RateLimitPartition.GetFixedWindowLimiter(
        (context.Connection.RemoteIpAddress?.ToString() ?? "unknown") + ":" + context.Request.RouteValues["channel"],
        _ => new FixedWindowRateLimiterOptions { PermitLimit = 1, Window = TimeSpan.FromMinutes(5) }));
    options.AddPolicy("Monitoring", context => RateLimitPartition.GetFixedWindowLimiter(
        context.Connection.RemoteIpAddress?.ToString() ?? "unknown", _ => new FixedWindowRateLimiterOptions
        {
            PermitLimit = 120,
            Window = TimeSpan.FromMinutes(1)
        }));
});

builder.Services.AddScoped<DashboardService>();
builder.Services.AddScoped<AlertEvaluationService>();
builder.Services.AddScoped<NotificationService>();
builder.Services.AddSingleton(service => new NotificationHistoryService(service.GetRequiredService<DatabaseAlertStore>()));
builder.Services.AddSingleton(service => new AlertSubscriptionStore(service.GetRequiredService<DatabaseAlertStore>()));
builder.Services.AddScoped<AutomaticAlertProcessor>();
builder.Services.AddHostedService<AutomaticAlertWorker>();

builder.Services.AddControllers();

builder.Services.AddEndpointsApiExplorer();
builder.Services.AddSwaggerGen();

var allowedOrigins = builder.Configuration.GetSection("AllowedOrigins").Get<string[]>() ?? [];

builder.Services.AddCors(options =>
{
    options.AddPolicy("Frontend", policy =>
    {
        policy.WithOrigins(allowedOrigins)
            .AllowAnyHeader()
            .AllowAnyMethod();
    });
});

var app = builder.Build();

Directory.CreateDirectory(databaseDirectory);
using (var context = app.Services.GetRequiredService<IDbContextFactory<NearEarthDbContext>>().CreateDbContext())
    context.Database.Migrate();

app.UseSwagger();
app.UseSwaggerUI();

app.UseHttpsRedirection();

app.UseCors("Frontend");
app.UseRateLimiter();

app.MapControllers();
app.MapHealthChecks("/health");

app.Run();
