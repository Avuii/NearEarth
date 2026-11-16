using System.Text.Json.Serialization;

namespace NearEarth.Api.Models.Nasa;

public class NasaNeoObject
{
    [JsonPropertyName("id")]
    public string Id { get; set; } = "";

    [JsonPropertyName("neo_reference_id")]
    public string NeoReferenceId { get; set; } = "";

    [JsonPropertyName("name")]
    public string Name { get; set; } = "";

    [JsonPropertyName("nasa_jpl_url")]
    public string NasaJplUrl { get; set; } = "";

    [JsonPropertyName("absolute_magnitude_h")]
    public double AbsoluteMagnitudeH { get; set; }

    [JsonPropertyName("estimated_diameter")]
    public NasaEstimatedDiameter EstimatedDiameter { get; set; } = new();

    [JsonPropertyName("is_potentially_hazardous_asteroid")]
    public bool IsPotentiallyHazardousAsteroid { get; set; }

    [JsonPropertyName("close_approach_data")]
    public List<NasaCloseApproachData> CloseApproachData { get; set; } = new();
}