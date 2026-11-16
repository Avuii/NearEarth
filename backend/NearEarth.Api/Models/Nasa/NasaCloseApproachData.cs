using System.Text.Json.Serialization;

namespace NearEarth.Api.Models.Nasa;

public class NasaCloseApproachData
{
    [JsonPropertyName("close_approach_date")]
    public string CloseApproachDate { get; set; } = "";

    [JsonPropertyName("close_approach_date_full")]
    public string CloseApproachDateFull { get; set; } = "";

    [JsonPropertyName("epoch_date_close_approach")]
    public long EpochDateCloseApproach { get; set; }

    [JsonPropertyName("relative_velocity")]
    public NasaRelativeVelocity RelativeVelocity { get; set; } = new();

    [JsonPropertyName("miss_distance")]
    public NasaMissDistance MissDistance { get; set; } = new();

    [JsonPropertyName("orbiting_body")]
    public string OrbitingBody { get; set; } = "";
}