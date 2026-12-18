using System.Net;
using System.Threading.RateLimiting;
using Microsoft.AspNetCore.RateLimiting;
using NearEarth.Api.Features;
using NearEarth.Api.Options;
using NearEarth.Api.Services;

var builder = WebApplication.CreateBuilder(args);

builder.Services.Configure<NasaOptions>(builder.Configuration.GetSection("Nasa"));

builder.Services.AddMemoryCache();

builder.Services.AddHttpClient<NasaNeoWsService>(client => client.Timeout = TimeSpan.FromSeconds(18))
    .RemoveAllLoggers();
builder.Services.AddHttpClient<EmailNotificationSender>();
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
builder.Services.AddSingleton<NotificationHistoryService>();
builder.Services.AddSingleton<AlertSubscriptionStore>();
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

app.UseSwagger();
app.UseSwaggerUI();

app.UseHttpsRedirection();

app.UseCors("Frontend");
app.UseRateLimiter();

app.MapControllers();
app.MapHealthChecks("/health");

app.Run();
