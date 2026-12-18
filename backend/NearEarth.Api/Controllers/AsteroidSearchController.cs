using Microsoft.AspNetCore.Mvc;
using Microsoft.AspNetCore.RateLimiting;
using NearEarth.Api.Features;

namespace NearEarth.Api.Controllers;

[ApiController]
[EnableRateLimiting("Monitoring")]
[Route("api/neos/search")]
public sealed class AsteroidSearchController(JplAsteroidSearch search) : ControllerBase
{
    [HttpGet("/api/neos/close-approaches")]
    public async Task<IActionResult> CloseApproaches(CancellationToken token)
    {
        var result = await search.GetCloseApproachesAsync(token);
        return result is null ? StatusCode(503) : Ok(result);
    }

    [HttpGet]
    public async Task<IActionResult> Search(string? q, CancellationToken token)
    {
        var query = q?.Trim();
        if (query is null || !JplAsteroidSearch.IsValidQuery(query)) return BadRequest();
        var result = await search.FindAsync(query, token);
        return result is null ? StatusCode(503) : Ok(result);
    }
}
