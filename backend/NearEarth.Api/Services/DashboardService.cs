using System.Globalization;
using System.Text.Json;
using NearEarth.Api.Models.Dashboard;
using NearEarth.Api.Models.Nasa;

using NearEarth.Api.Data;

namespace NearEarth.Api.Services;

public class DashboardService
{
    private readonly NasaNeoWsService _nasaNeoWsService;
    private readonly AsteroidArchive? _archive;

    public DashboardService(NasaNeoWsService nasaNeoWsService, AsteroidArchive? archive = null)
    {
        _nasaNeoWsService = nasaNeoWsService;
        _archive = archive;
    }

    public async Task<DashboardResponse> GetDashboardAsync(string startDate, string endDate, bool forceRefresh = false, CancellationToken cancellationToken = default, bool allowArchivedFallback = false)
    {
        NasaFeedData feed;
        try
        {
            feed = await _nasaNeoWsService.GetFeedDataAsync(startDate, endDate, forceRefresh, cancellationToken);
        }
        catch (HttpRequestException) when (allowArchivedFallback && _archive is not null)
        {
            var archived = await _archive.ReadAsync(startDate, endDate, cancellationToken);
            var first = DateOnly.Parse(startDate, CultureInfo.InvariantCulture);
            var last = DateOnly.Parse(endDate, CultureInfo.InvariantCulture);
            var daysCovered = Enumerable.Range(0, last.DayNumber - first.DayNumber + 1)
                .Select(offset => first.AddDays(offset).ToString("yyyy-MM-dd", CultureInfo.InvariantCulture))
                .All(day => archived.SyncWindows.Any(window => string.CompareOrdinal(window.StartDate, day) <= 0 &&
                    string.CompareOrdinal(window.EndDate, day) >= 0));
            if (!daysCovered || archived.Items.Length != archived.Total || archived.SyncWindows.Length == 0) throw;
            var timestamp = archived.SyncWindows.Max(window => window.RetrievedAtUtc);
            var fallback = BuildDashboardResponse(startDate, endDate, archived.Items.Select(row => row.Object).ToList(), timestamp);
            fallback.Status = "stale";
            return fallback;
        }

        var options = new JsonSerializerOptions
        {
            PropertyNameCaseInsensitive = true
        };

        var nasaData = JsonSerializer.Deserialize<NasaFeedResponse>(feed.Json, options);

        if (nasaData == null)
        {
            throw new Exception("NASA data could not be parsed");
        }

        var objects = new List<DashboardNeoItem>();

        foreach (var dateGroup in nasaData.NearEarthObjects)
        {
            foreach (var neo in dateGroup.Value)
            {
                foreach (var approach in neo.CloseApproachData)
                {
                    var item = CreateDashboardItem(neo, approach);
                    objects.Add(item);
                }
            }
        }

        if (_archive is not null)
            await _archive.RecordAsync(startDate, endDate, feed.SyncedAtUtc, objects, cancellationToken);
        return BuildDashboardResponse(startDate, endDate, objects, feed.SyncedAtUtc);
    }

    public async Task<DashboardResponse> GetDashboardRangeAsync(string startDate, int days, bool forceRefresh = false, CancellationToken cancellationToken = default, bool allowArchivedFallback = false)
    {
        var start = DateTime.Parse(startDate, CultureInfo.InvariantCulture);
        var end = start.AddDays(days - 1);

        var allObjects = new List<DashboardNeoItem>();
        var lastSyncedAtUtc = DateTime.MinValue;
        var stale = false;

        var currentStart = start;

        while (currentStart <= end)
        {
            var currentEnd = currentStart.AddDays(7);

            if (currentEnd > end)
            {
                currentEnd = end;
            }

            var chunkStart = currentStart.ToString("yyyy-MM-dd", CultureInfo.InvariantCulture);
            var chunkEnd = currentEnd.ToString("yyyy-MM-dd", CultureInfo.InvariantCulture);

            var chunk = await GetDashboardAsync(chunkStart, chunkEnd, forceRefresh, cancellationToken, allowArchivedFallback);

            allObjects.AddRange(chunk.Objects);
            stale |= chunk.Status == "stale";
            if (chunk.LastSyncedAtUtc > lastSyncedAtUtc)
            {
                lastSyncedAtUtc = chunk.LastSyncedAtUtc;
            }

            currentStart = currentEnd.AddDays(1);
        }

        var result = BuildDashboardResponse(
            start.ToString("yyyy-MM-dd", CultureInfo.InvariantCulture),
            end.ToString("yyyy-MM-dd", CultureInfo.InvariantCulture),
            allObjects,
            lastSyncedAtUtc
        );
        if (stale) result.Status = "stale";
        return result;
    }

    private DashboardResponse BuildDashboardResponse(string startDate, string endDate, List<DashboardNeoItem> objects, DateTime lastSyncedAtUtc)
    {
        objects = objects
            .OrderBy(x => x.CloseApproachDate)
            .ThenBy(x => x.MissDistanceKilometers)
            .ToList();

        var dailyApproaches = objects
            .GroupBy(x => x.CloseApproachDate)
            .OrderBy(x => x.Key)
            .Select(group => new DailyApproachCount
            {
                Date = group.Key,
                Count = group.Count(),
                HazardousCount = group.Count(x => x.IsPotentiallyHazardous)
            })
            .ToList();

        var totalObjects = objects.Count;
        var hazardousObjects = objects.Count(x => x.IsPotentiallyHazardous);
        var safeObjects = totalObjects - hazardousObjects;

        var averageDistance = objects.Count > 0
            ? Math.Round(objects.Average(x => x.MissDistanceLunar), 2)
            : 0;

        var averageVelocity = objects.Count > 0
            ? Math.Round(objects.Average(x => x.VelocityKilometersPerHour), 2)
            : 0;

        return new DashboardResponse
        {
            StartDate = startDate,
            EndDate = endDate,
            GeneratedAtUtc = DateTime.UtcNow,
            LastSyncedAtUtc = lastSyncedAtUtc,
            Summary = new DashboardSummaryCard
            {
                TotalObjects = totalObjects,
                HazardousObjects = hazardousObjects,
                SafeObjects = safeObjects,
                AverageDistanceLunar = averageDistance,
                AverageVelocityKilometersPerHour = averageVelocity
            },
            ClosestObject = objects.OrderBy(x => x.MissDistanceKilometers).FirstOrDefault(),
            FastestObject = objects.OrderByDescending(x => x.VelocityKilometersPerHour).FirstOrDefault(),
            LargestObject = objects.OrderByDescending(x => x.DiameterAverageMeters).FirstOrDefault(),
            DailyApproaches = dailyApproaches,
            Objects = objects
        };
    }

    private DashboardNeoItem CreateDashboardItem(NasaNeoObject neo, NasaCloseApproachData approach)
    {
        var diameterMin = neo.EstimatedDiameter.Meters.EstimatedDiameterMin;
        var diameterMax = neo.EstimatedDiameter.Meters.EstimatedDiameterMax;
        var diameterAverage = (diameterMin + diameterMax) / 2;

        var velocityKph = ParseDouble(approach.RelativeVelocity.KilometersPerHour);
        var velocityKps = ParseDouble(approach.RelativeVelocity.KilometersPerSecond);
        var distanceKm = ParseDouble(approach.MissDistance.Kilometers);
        var distanceLunar = ParseDouble(approach.MissDistance.Lunar);
        var distanceAstronomical = ParseDouble(approach.MissDistance.Astronomical);

        return new DashboardNeoItem
        {
            Id = neo.Id,
            Name = neo.Name,
            NasaJplUrl = neo.NasaJplUrl,
            CloseApproachDate = approach.CloseApproachDate,
            CloseApproachDateFull = approach.CloseApproachDateFull,
            CloseApproachEpochMs = approach.EpochDateCloseApproach > 0 ? approach.EpochDateCloseApproach : null,
            AbsoluteMagnitudeH = neo.AbsoluteMagnitudeH,
            DiameterMinMeters = Math.Round(diameterMin, 2),
            DiameterMaxMeters = Math.Round(diameterMax, 2),
            DiameterAverageMeters = Math.Round(diameterAverage, 2),
            VelocityKilometersPerHour = Math.Round(velocityKph, 2),
            VelocityKilometersPerSecond = Math.Round(velocityKps, 2),
            MissDistanceKilometers = Math.Round(distanceKm, 2),
            MissDistanceLunar = Math.Round(distanceLunar, 2),
            MissDistanceAstronomical = Math.Round(distanceAstronomical, 6),
            IsPotentiallyHazardous = neo.IsPotentiallyHazardousAsteroid,
            OrbitingBody = approach.OrbitingBody
        };
    }

    private double ParseDouble(string value)
    {
        if (double.TryParse(value, NumberStyles.Any, CultureInfo.InvariantCulture, out var result))
        {
            return result;
        }

        return 0;
    }
}
