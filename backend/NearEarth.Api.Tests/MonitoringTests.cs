using System.Net;
using System.Text.Json;
using Microsoft.AspNetCore.Mvc;
using Microsoft.Extensions.Configuration;
using Microsoft.Extensions.FileProviders;
using Microsoft.Extensions.Hosting;
using Microsoft.Extensions.Logging.Abstractions;
using NearEarth.Api.Controllers;
using NearEarth.Api.Features;
using Xunit;

namespace NearEarth.Api.Tests;

public class MonitoringTests
{
    private const string Header = "OBJECT_NAME,OBJECT_ID,NORAD_CAT_ID,EPOCH,MEAN_MOTION,ECCENTRICITY,INCLINATION,RA_OF_ASC_NODE,ARG_OF_PERICENTER,MEAN_ANOMALY,BSTAR,MEAN_MOTION_DOT,MEAN_MOTION_DDOT,EPHEMERIS_TYPE";
    private const string Valid = "\"ISS, ZARYA\",1998-067A,25544,2026-11-28T21:05:16.896192,15.49647047,0.0007434,51.6313,205.0615,75.453,284.7282,0.000093977,0.00004847,0,0";

    [Fact]
    public async Task CatalogReadsLastSuccessfulSnapshotAfterRestartAndDiscardsExpiredData()
    {
        var directory = Directory.CreateTempSubdirectory("nearearth-monitoring-");
        try
        {
            using var handler = new StubHandler(_ => new HttpResponseMessage(HttpStatusCode.OK) { Content = new StringContent(Header + "\n" + Valid) });
            var clock = new ManualClock();
            var config = new ConfigurationBuilder().Build();
            SatelliteCatalog Restart() => new(new ClientFactory(handler), clock, config, NullLogger<SatelliteCatalog>.Instance,
                new SourceSnapshotStore(new TestEnvironment(directory.FullName), config, NullLogger<SourceSnapshotStore>.Instance));

            var fetched = await Restart().GetAsync("stations", default);
            Assert.Equal("available", fetched.Status);
            handler.Answer = _ => new HttpResponseMessage(HttpStatusCode.ServiceUnavailable);
            clock.Now += TimeSpan.FromHours(1);
            var cached = await Restart().GetAsync("stations", default);
            Assert.Equal(fetched.RetrievedAtUtc, cached.RetrievedAtUtc);
            Assert.Equal(1, handler.Calls);

            clock.Now += TimeSpan.FromHours(2);
            var stale = await Restart().GetAsync("stations", default);
            Assert.Equal("stale", stale.Status);
            Assert.Equal(fetched.RetrievedAtUtc, stale.RetrievedAtUtc);
            Assert.Equal(25544, Assert.Single(stale.Data!).NoradId);
            Assert.Equal(2, handler.Calls);

            clock.Now += TimeSpan.FromDays(7);
            var expired = await Restart().GetAsync("stations", default);
            Assert.Equal("unavailable", expired.Status);
            Assert.Null(expired.Data);
        }
        finally
        {
            var appData = Path.Combine(directory.FullName, "App_Data");
            var cache = Path.Combine(appData, "monitoring");
            if (Directory.Exists(cache))
            {
                foreach (var file in Directory.EnumerateFiles(cache)) File.Delete(file);
                Directory.Delete(cache);
            }
            if (Directory.Exists(appData)) Directory.Delete(appData);
            directory.Delete();
        }
    }

    [Fact]
    public async Task CatalogDensityUsesEveryFilteredObjectAndSceneIsIndependentOfPage()
    {
        var records = Enumerable.Range(0, 5).Select(i => Valid.Replace("25544", (25544 + i).ToString()));
        using var handler = new StubHandler(_ => new HttpResponseMessage(HttpStatusCode.OK)
        { Content = new StringContent(Header + "\n" + string.Join('\n', records)) });
        var controller = new SatellitesController(new SatelliteCatalog(new ClientFactory(handler), new ManualClock(),
            new ConfigurationBuilder().Build(), NullLogger<SatelliteCatalog>.Instance));
        Assert.IsType<BadRequestResult>(await controller.List(default, sceneSize: 2001));
        Assert.Equal(0, handler.Calls);
        var result = Assert.IsType<OkObjectResult>(await controller.List(default, page: 2, size: 2, sceneSize: 2));
        var payload = JsonSerializer.SerializeToElement(result.Value);
        Assert.Equal(5, payload.GetProperty("total").GetInt32());
        Assert.Equal(2, payload.GetProperty("items").GetArrayLength());
        Assert.Equal(5, payload.GetProperty("density")[0][2].GetInt32());
        Assert.Equal(5, payload.GetProperty("density").EnumerateArray().Sum(row => row.EnumerateArray().Sum(cell => cell.GetInt32())));
        Assert.Equal([25544, 25546], payload.GetProperty("sceneItems").EnumerateArray().Select(row => row.GetProperty("NoradId").GetInt32()));
        var filtered = Assert.IsType<OkObjectResult>(await controller.List(default, regime: "GEO", sceneSize: 2));
        var empty = JsonSerializer.SerializeToElement(filtered.Value);
        Assert.Equal(0, empty.GetProperty("sceneItems").GetArrayLength());
        Assert.Equal(0, empty.GetProperty("density").EnumerateArray().Sum(row => row.EnumerateArray().Sum(cell => cell.GetInt32())));
        Assert.Equal(1, handler.Calls);
    }

    [Fact]
    public async Task CatalogBatchUsesExactIdsAndRejectsInvalidRequestsBeforeFetching()
    {
        var second = Valid.Replace("25544", "255441", StringComparison.Ordinal);
        using var handler = new StubHandler(_ => new HttpResponseMessage(HttpStatusCode.OK)
        { Content = new StringContent(string.Join('\n', Header, Valid, second)) });
        var controller = new SatellitesController(new SatelliteCatalog(new ClientFactory(handler), new ManualClock(),
            new ConfigurationBuilder().Build(), NullLogger<SatelliteCatalog>.Instance));
        Assert.IsType<BadRequestResult>(await controller.List(default, noradIds: "25544,abc"));
        Assert.Equal(0, handler.Calls);
        var result = Assert.IsType<OkObjectResult>(await controller.List(default, noradIds: "25544,999999999"));
        var item = Assert.Single(JsonSerializer.SerializeToElement(result.Value).GetProperty("items").EnumerateArray());
        Assert.Equal(25544, item.GetProperty("NoradId").GetInt32());
        Assert.Equal(1, handler.Calls);
    }

    [Fact]
    public async Task ExplorerSearchesDesignatorsAndIncludesSceneMetadataOutsideThePage()
    {
        var second = Valid.Replace("25544", "25545", StringComparison.Ordinal).Replace("1998-067A", "1998-067B", StringComparison.Ordinal);
        using var handler = new StubHandler(request => new HttpResponseMessage(HttpStatusCode.OK)
        {
            Content = new StringContent(request.RequestUri!.AbsolutePath.Contains("satcat")
                ? "NORAD_CAT_ID,OBJECT_TYPE,OPS_STATUS_CODE,OWNER,LAUNCH_DATE\n25544,PAY,+,ISS,1998-11-20\n25545,DEB,,,"
                : string.Join('\n', Header, Valid, second))
        });
        var catalog = new SatelliteCatalog(new ClientFactory(handler), new ManualClock(), new ConfigurationBuilder().Build(), NullLogger<SatelliteCatalog>.Instance);
        var controller = new SatellitesController(catalog);
        var result = Assert.IsType<OkObjectResult>(await controller.List(default, size: 1, sceneSize: 2, metadata: true));
        var metadata = JsonSerializer.SerializeToElement(result.Value).GetProperty("metadata");
        Assert.Equal("payload", metadata.GetProperty("25544").GetProperty("ObjectType").GetString());
        Assert.Equal("debris", metadata.GetProperty("25545").GetProperty("ObjectType").GetString());
        var search = Assert.IsType<OkObjectResult>(await controller.List(default, q: "1998-067B"));
        Assert.Equal(25545, Assert.Single(JsonSerializer.SerializeToElement(search.Value).GetProperty("items").EnumerateArray()).GetProperty("NoradId").GetInt32());
        Assert.Equal(25545, Assert.Single((await catalog.SearchLoadedGroupsAsync("1998-067B", default)).Items).NoradId);
    }

    [Fact]
    public async Task MixedOverviewDeduplicatesGroupsAndSamplesAllAvailableClasses()
    {
        var payload = Valid;
        var debris = Valid.Replace("25544", "25545", StringComparison.Ordinal);
        var rocket = Valid.Replace("25544", "25546", StringComparison.Ordinal);
        var unknown = Valid.Replace("25544", "25547", StringComparison.Ordinal);
        using var handler = new StubHandler(request => new HttpResponseMessage(HttpStatusCode.OK)
        {
            Content = new StringContent(request.RequestUri!.AbsolutePath.Contains("satcat")
                ? "NORAD_CAT_ID,OBJECT_TYPE,OPS_STATUS_CODE,OWNER,LAUNCH_DATE\n25544,PAY,+,ISS,1998-11-20\n25545,DEB,,,\n25546,R/B,,,"
                : string.Join('\n', Header, payload, debris, rocket, unknown))
        });
        var catalog = new SatelliteCatalog(new ClientFactory(handler), new ManualClock(), new ConfigurationBuilder().Build(), NullLogger<SatelliteCatalog>.Instance);
        var controller = new SatellitesController(catalog);
        var result = Assert.IsType<OkObjectResult>(await controller.List(default, group: "overview", size: 1, sceneSize: 4, metadata: true));
        var data = JsonSerializer.SerializeToElement(result.Value);
        Assert.Equal(4, data.GetProperty("total").GetInt32());
        Assert.Equal(4, data.GetProperty("sceneItems").GetArrayLength());
        foreach (var type in new[] { "payload", "debris", "rocket", "unknown" })
            Assert.Equal(1, data.GetProperty("classification").GetProperty(type).GetProperty("LEO").GetInt32());
        var calls = handler.Calls;
        Assert.IsType<OkObjectResult>(await controller.List(default, group: "overview", q: "25545", metadata: true));
        Assert.Equal(calls, handler.Calls);
    }

    [Fact]
    public void GpValidatesCardsAndKeepsNewestEpoch()
    {
        var older = Valid.Replace("2026-11-28", "2026-11-27", StringComparison.Ordinal);
        var sixDigits = Valid.Replace("25544", "100123", StringComparison.Ordinal);
        var invalid = Valid.Replace("25544", "12345", StringComparison.Ordinal).Replace("0.0007434", "NaN", StringComparison.Ordinal);
        var unsupported = Valid.Replace("25544", "65432", StringComparison.Ordinal)[..^1] + "4";
        var rows = SatelliteCatalog.Parse(string.Join('\n', Header, older, Valid, invalid, unsupported, sixDigits));
        Assert.Equal([25544, 100123], rows.Select(row => row.NoradId));
        var station = rows[0];
        Assert.Equal("ISS, ZARYA", station.Name);
        Assert.Equal(TimeSpan.Zero, station.EpochUtc.Offset);
        Assert.Equal(28, station.EpochUtc.Day);
        Assert.Equal("LEO", station.Regime);
        Assert.InRange(station.PerigeeKm, 412.7, 412.8);
        Assert.InRange(station.PeriodMinutes, 92.9, 93.0);
    }

    [Fact]
    public void SatcatUsesSourceCodesForClassification()
    {
        const string csv = "NORAD_CAT_ID,OBJECT_TYPE,OPS_STATUS_CODE,OWNER,LAUNCH_DATE\n" +
                           "100123,R/B,-,US,2026-01-01\n25544,PAY,+,ISS,1998-11-20\n12345,DEB,,,";
        var metadata = SatelliteCatalog.ParseMetadata(csv);
        Assert.Equal("rocket", metadata[100123].ObjectType);
        Assert.Equal("+", metadata[25544].OperationalStatus);
        Assert.Equal("debris", metadata[12345].ObjectType);
        Assert.True(string.IsNullOrEmpty(metadata[12345].OwnerCode));
    }

    [Fact]
    public async Task JplLookupMapsAsteroidsAndCachesConfirmedEmptyQueries()
    {
        using var handler = new StubHandler(request =>
        {
            var query = request.RequestUri!.Query;
            Assert.Contains("neo=1", query);
            return new HttpResponseMessage(HttpStatusCode.OK) { Content = new StringContent(query.Contains("spk=2000433")
                ? """
                  {"signature":{"version":"1.3"},"object":{"neo":true,"kind":"an","spkid":"20000433",
                   "des":"433","fullname":"433 Eros","pha":false,"orbit_class":{"name":"Amor"}},
                   "orbit":{"epoch":"2461200.5","elements":[{"name":"i","value":"10.8"},{"name":"e","value":"0.223"},
                   {"name":"a","value":"1.46"},{"name":"om","value":"304"},{"name":"w","value":"178"},{"name":"ma","value":"120"},{"name":"per","value":"643"}]}}
                  """
                : """{"code":"200","message":"specified NEO was not found"}""") };
        });
        using var lookup = new JplAsteroidSearch(new ClientFactory(handler), new ManualClock(), NullLogger<JplAsteroidSearch>.Instance);
        var controller = new AsteroidSearchController(lookup);
        Assert.IsType<BadRequestResult>(await controller.Search("A*", default));
        Assert.Equal(0, handler.Calls);
        var eros = Assert.Single((await lookup.FindAsync("SPK 2000433", default))!.Data!);
        Assert.Equal("20000433", eros.SpkId);
        Assert.Equal(2461200.5, eros.EpochJdTdb);
        Assert.Equal(10.8, eros.InclinationDeg);
        Assert.Equal(0.223, eros.Eccentricity);
        Assert.Equal(304, eros.AscendingNodeDeg);
        Assert.Equal(178, eros.PerihelionArgumentDeg);
        Assert.Equal(120, eros.MeanAnomalyDeg);
        Assert.Equal(643, eros.OrbitalPeriodDays);
        Assert.Empty((await lookup.FindAsync("Ceres", default))!.Data!);
        Assert.Empty((await lookup.FindAsync("Ceres", default))!.Data!);
        Assert.Equal(2, handler.Calls);
    }

    [Fact]
    public async Task JplCadMapsByFieldNameAndPreservesMissingDiameter()
    {
        using var handler = new StubHandler(request =>
        {
            Assert.Equal("/cad.api", request.RequestUri!.AbsolutePath);
            Assert.Contains("dist-max=0.05", request.RequestUri.Query);
            return new HttpResponseMessage(HttpStatusCode.OK)
            {
                Content = new StringContent("""
                    {"signature":{"version":"1.5"},"count":1,"total":2,
                    "fields":["cd","des","orbit_id","jd","dist","dist_min","dist_max","v_rel","diameter","fullname"],
                    "data":[["2026-Nov-29 12:00","2026 AB","5","2461374.0","0.01","0.009","0.011","15.5",null," (2026 AB)"]]}
                    """)
            };
        });
        using var lookup = new JplAsteroidSearch(new ClientFactory(handler), new ManualClock(), NullLogger<JplAsteroidSearch>.Instance);
        var first = await lookup.GetCloseApproachesAsync(default);
        var row = Assert.Single(first!.Data!.Items);
        Assert.Equal(2, first.Data.Total);
        Assert.Equal("2026 AB", row.Designation);
        Assert.Equal(0.009, row.MinimumDistanceAu);
        Assert.Null(row.DiameterKm);
        Assert.Same(first, await lookup.GetCloseApproachesAsync(default));
        Assert.Equal(1, handler.Calls);
    }

    [Fact]
    public async Task JplLookupBacksOffOnUnexpectedSchemaAndPreservesAmbiguousDesignations()
    {
        var clock = new ManualClock();
        using var handler = new StubHandler(_ => new HttpResponseMessage(HttpStatusCode.OK)
        {
            Content = new StringContent("""{"signature":{"version":"9.0"}}""")
        });
        using var lookup = new JplAsteroidSearch(new ClientFactory(handler), clock, NullLogger<JplAsteroidSearch>.Instance);
        Assert.Null(await lookup.FindAsync("object one", default));
        Assert.Null(await lookup.FindAsync("object two", default));
        Assert.Equal(1, handler.Calls);
        clock.Now += TimeSpan.FromMinutes(1);
        handler.Answer = _ => new HttpResponseMessage(HttpStatusCode.MultipleChoices)
        {
            Content = new StringContent("""
                {"signature":{"version":"1.3"},"code":300,"list":[{"pdes":"2002 AB","name":"(2002 AB)"}]}
                """)
        };
        var alternative = Assert.Single((await lookup.FindAsync("object two", default))!.Data!);
        Assert.Equal("2002 AB", alternative.Designation);
        Assert.Null(alternative.SpkId);
        Assert.Equal(2, handler.Calls);
    }

    [Fact]
    public async Task GlobalSatelliteSearchUsesAvailableGroupsWithoutDownloadingTheRest()
    {
        using var handler = new StubHandler(request =>
        {
            var rows = request.RequestUri!.Query.Contains("GROUP=stations")
                ? Valid : Valid.Replace("25544", "255441", StringComparison.Ordinal).Replace("ISS, ZARYA", "ISS TEST", StringComparison.Ordinal);
            return new HttpResponseMessage(HttpStatusCode.OK) { Content = new StringContent(Header + "\n" + rows) };
        });
        var clock = new ManualClock();
        var catalog = new SatelliteCatalog(new ClientFactory(handler), clock,
            new ConfigurationBuilder().Build(), NullLogger<SatelliteCatalog>.Instance);
        await catalog.GetAsync("stations", default);
        await catalog.GetAsync("active", default);
        var found = await catalog.SearchLoadedGroupsAsync("25544", default);
        Assert.Equal(["active", "stations"], found.GroupsSearched);
        Assert.Equal([25544, 255441], found.Items.Select(item => item.NoradId));
        Assert.Equal("stations", found.Items[0].Group);

        clock.Now += TimeSpan.FromHours(3);
        var stale = await catalog.SearchLoadedGroupsAsync("25544", default);
        Assert.All(stale.Items, item => Assert.Equal("stale", item.Status));
        Assert.Equal(2, handler.Calls);
    }

    [Fact]
    public async Task GpCoalescesRefreshAndPreservesLastSuccessDuringOutage()
    {
        using var handler = new StubHandler(_ => new HttpResponseMessage(HttpStatusCode.OK) { Content = new StringContent(Header + "\n" + Valid) });
        var clock = new ManualClock();
        var catalog = new SatelliteCatalog(new ClientFactory(handler), clock,
            new ConfigurationBuilder().AddInMemoryCollection(new Dictionary<string, string?> { ["Monitoring:SatelliteRefreshMinutes"] = "2" }).Build(),
            NullLogger<SatelliteCatalog>.Instance);

        var snapshots = await Task.WhenAll(Enumerable.Range(0, 6).Select(_ => catalog.GetAsync("stations", default)));
        Assert.All(snapshots, snapshot => Assert.Equal("available", snapshot.Status));
        Assert.Equal(1, handler.Calls);
        var retrieved = snapshots[0].RetrievedAtUtc;
        clock.Now += TimeSpan.FromHours(1);
        await catalog.GetAsync("stations", default);
        Assert.Equal(1, handler.Calls);
        clock.Now += TimeSpan.FromHours(1);
        handler.Answer = _ => new HttpResponseMessage(HttpStatusCode.ServiceUnavailable);
        var stale = await catalog.GetAsync("stations", default);
        var missing = await catalog.GetAsync("active", default);
        Assert.Equal("unavailable", missing.Status);
        Assert.Equal("stale", stale.Status);
        Assert.Equal(retrieved, stale.RetrievedAtUtc);
        Assert.Equal(25544, Assert.Single(stale.Data!).NoradId);
        Assert.Equal(2, handler.Calls);
    }

    [Fact]
    public async Task GfzArchiveMapsOnlyDefinitiveValuesWithValidAlignedTimestamps()
    {
        using var handler = new StubHandler(request =>
        {
            Assert.Equal("kp.gfz.de", request.RequestUri!.Host);
            Assert.Contains("index=Kp&status=def", request.RequestUri.Query);
            return new HttpResponseMessage(HttpStatusCode.OK) { Content = new StringContent(
                """
                {"datetime":["2026-11-01T03:00:00Z","2026-10-31T00:00:00Z","2026-11-01T00:00:00Z"],
                 "Kp":[5.333,3,1],"status":["def","def","now"] }
                """) };
        });
        var service = new SpaceWeather(new ClientFactory(handler), new ManualClock(),
            new ConfigurationBuilder().Build(), NullLogger<SpaceWeather>.Instance);
        var response = await service.GetAsync("kp-archive", default);
        Assert.Equal("available", response.Status);
        Assert.Equal("https://kp.gfz.de/en/data", response.SourceUrl);
        Assert.Equal(new[] { 3, 5.333 }, response.Data!.Value.EnumerateArray().Select(row => row.GetProperty("Kp").GetDouble()));
    }

    [Fact]
    public async Task WeatherCachesProductsIndependentlyAndRedactsUnneededDonkiFields()
    {
        using var handler = new StubHandler(request =>
        {
            if (request.RequestUri!.AbsolutePath.Contains("FLR", StringComparison.Ordinal))
                return new HttpResponseMessage(HttpStatusCode.OK) { Content = new StringContent(
                    """[{"flrID":"flare-1","classType":"M1","beginTime":"2026-11-29T15:00Z","endTime":"2026-11-29T15:20Z","sourceLocation":"N10W20","linkedEvents":[{"activityID":"CME-1"}],"internal":"raw"}]""") };
            return new HttpResponseMessage(HttpStatusCode.OK) { Content = new StringContent("\"wrong-shape\"") };
        });
        var service = new SpaceWeather(new ClientFactory(handler), new ManualClock(),
            new ConfigurationBuilder().Build(), NullLogger<SpaceWeather>.Instance);
        var events = await service.GetEventsAsync("flares", default);
        var scales = await service.GetAsync("scales", default);
        Assert.Equal("available", events.Status);
        var item = Assert.Single(events.Data!);
        Assert.Equal("flare-1", item.GetProperty("flrID").GetString());
        Assert.False(item.TryGetProperty("internal", out _));
        Assert.Equal("N10W20", item.GetProperty("sourceLocation").GetString());
        Assert.Equal("CME-1", item.GetProperty("linkedEvents")[0].GetProperty("activityID").GetString());
        Assert.Equal("2026-11-22", events.WindowStartUtc);
        Assert.Equal("2026-11-29", events.WindowEndUtc);
        Assert.Equal("unavailable", scales.Status);
        await service.GetEventsAsync("flares", default);
        Assert.Equal(2, handler.Calls);
    }

    [Fact]
    public async Task WeatherRetainsOneDayOfActiveSolarWindSamples()
    {
        var clock = new ManualClock();
        var rows = Enumerable.Range(0, 1500).Select(index => new { time_tag = clock.Now.AddMinutes(-index).ToString("O"), active = true, overall_quality = 0, proton_speed = 420 + index });
        using var handler = new StubHandler(_ => new HttpResponseMessage(HttpStatusCode.OK) { Content = new StringContent(JsonSerializer.Serialize(rows)) });
        var weather = new SpaceWeather(new ClientFactory(handler), clock, new ConfigurationBuilder().Build(), NullLogger<SpaceWeather>.Instance);
        var snapshot = await weather.GetAsync("wind", default);
        Assert.Equal(1440, snapshot.Data!.Value.GetArrayLength());
        Assert.Equal(420, snapshot.Data.Value[0].GetProperty("proton_speed").GetInt32());
        Assert.Equal(1859, snapshot.Data.Value[1439].GetProperty("proton_speed").GetInt32());
    }

    private sealed class ManualClock : TimeProvider
    {
        public DateTimeOffset Now { get; set; } = new(2026, 11, 29, 19, 0, 0, TimeSpan.Zero);
        public override DateTimeOffset GetUtcNow() => Now;
    }

    private sealed class TestEnvironment(string root) : IHostEnvironment
    {
        public string EnvironmentName { get; set; } = "Testing";
        public string ApplicationName { get; set; } = "NearEarth";
        public string ContentRootPath { get; set; } = root;
        public IFileProvider ContentRootFileProvider { get; set; } = new NullFileProvider();
    }

    private sealed class ClientFactory(HttpMessageHandler handler) : IHttpClientFactory
    {
        public HttpClient CreateClient(string name) => new(handler, disposeHandler: false);
    }

    private sealed class StubHandler(Func<HttpRequestMessage, HttpResponseMessage> answer) : HttpMessageHandler
    {
        public Func<HttpRequestMessage, HttpResponseMessage> Answer { get; set; } = answer;
        public int Calls { get; private set; }

        protected override Task<HttpResponseMessage> SendAsync(HttpRequestMessage request, CancellationToken cancellationToken)
        {
            Calls++;
            return Task.FromResult(Answer(request));
        }
    }
}
