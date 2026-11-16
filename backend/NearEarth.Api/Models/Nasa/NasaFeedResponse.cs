using System.Text.Json.Serialization;

namespace NearEarth.Api.Models.Nasa;

public class NasaFeedResponse
{
    [JsonPropertyName("element_count")]
    public int ElementCount { get; set; }

    [JsonPropertyName("near_earth_objects")]
    public Dictionary<string, List<NasaNeoObject>> NearEarthObjects { get; set; } = new();
}