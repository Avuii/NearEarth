using System.Globalization;
using Microsoft.AspNetCore.Mvc;
using Microsoft.AspNetCore.RateLimiting;
using NearEarth.Api.Data;

namespace NearEarth.Api.Controllers;

[ApiController]
[EnableRateLimiting("Monitoring")]
[Route("api/archive/asteroids")]
public sealed class ArchiveController(AsteroidArchive archive) : ControllerBase
{
    [HttpGet]
    public async Task<IActionResult> Get(string? startDate, string? endDate, CancellationToken token)
    {
        if (!DateOnly.TryParseExact(startDate, "yyyy-MM-dd", CultureInfo.InvariantCulture, DateTimeStyles.None, out var start) ||
            !DateOnly.TryParseExact(endDate, "yyyy-MM-dd", CultureInfo.InvariantCulture, DateTimeStyles.None, out var end) ||
            end < start || end.DayNumber - start.DayNumber > 365) return BadRequest();
        return Ok(await archive.ReadAsync(startDate!, endDate!, token));
    }
}
