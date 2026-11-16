using System.Text.Json.Serialization;

namespace NearEarth.Api.Models.Nasa;

public class NasaMissDistance
{
    [JsonPropertyName("astronomical")]
    public string Astronomical { get; set; } = "";

    [JsonPropertyName("lunar")]
    public string Lunar { get; set; } = "";

    [JsonPropertyName("kilometers")]
    public string Kilometers { get; set; } = "";

    [JsonPropertyName("miles")]
    public string Miles { get; set; } = "";
}