using System.Text.Json.Serialization;

namespace NearEarth.Api.Models.Nasa;

public class NasaEstimatedDiameterRange
{
    [JsonPropertyName("estimated_diameter_min")]
    public double EstimatedDiameterMin { get; set; }

    [JsonPropertyName("estimated_diameter_max")]
    public double EstimatedDiameterMax { get; set; }
}