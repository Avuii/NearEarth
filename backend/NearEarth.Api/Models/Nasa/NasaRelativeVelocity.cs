using System.Text.Json.Serialization;

namespace NearEarth.Api.Models.Nasa;

public class NasaRelativeVelocity
{
    [JsonPropertyName("kilometers_per_second")]
    public string KilometersPerSecond { get; set; } = "";

    [JsonPropertyName("kilometers_per_hour")]
    public string KilometersPerHour { get; set; } = "";

    [JsonPropertyName("miles_per_hour")]
    public string MilesPerHour { get; set; } = "";
}