using System.Text.Json.Serialization;

namespace NearEarth.Api.Models.Nasa;

public class NasaEstimatedDiameter
{
    [JsonPropertyName("kilometers")]
    public NasaEstimatedDiameterRange Kilometers { get; set; } = new();

    [JsonPropertyName("meters")]
    public NasaEstimatedDiameterRange Meters { get; set; } = new();

    [JsonPropertyName("miles")]
    public NasaEstimatedDiameterRange Miles { get; set; } = new();

    [JsonPropertyName("feet")]
    public NasaEstimatedDiameterRange Feet { get; set; } = new();
}