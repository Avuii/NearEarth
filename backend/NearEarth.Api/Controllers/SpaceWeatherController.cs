using Microsoft.AspNetCore.Mvc;
using Microsoft.AspNetCore.RateLimiting;
using NearEarth.Api.Features;
using System.Text.Json;

namespace NearEarth.Api.Controllers;

[ApiController]
[EnableRateLimiting("Monitoring")]
[Route("api/space-weather")]
public sealed class SpaceWeatherController(SpaceWeather weather) : ControllerBase
{
    [HttpGet("{product}")]
    public async Task<IActionResult> Get(string product, CancellationToken token, bool summary = false)
    {
        if (!SpaceWeather.Products.ContainsKey(product)) return NotFound();
        if (product is "flares" or "cmes" or "particles" or "arrivals")
        {
            var events = await weather.GetEventsAsync(product, token);
            return events.Data is null ? StatusCode(503, events) : Ok(events);
        }
        var snapshot = await weather.GetAsync(product, token);
        if (snapshot.Data is null) return StatusCode(503, snapshot);
        var data = snapshot.Data.Value;
        if (summary && product == "aurora")
            data = JsonSerializer.SerializeToElement(data.EnumerateObject()
                .Where(field => field.Name is "Observation Time" or "Forecast Time")
                .ToDictionary(field => field.Name, field => field.Value));
        return Ok(new { snapshot.SourceUrl, snapshot.RetrievedAtUtc, snapshot.Status, data });
    }
}
