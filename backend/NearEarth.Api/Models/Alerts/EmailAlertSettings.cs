namespace NearEarth.Api.Models.Alerts;

public class EmailAlertSettings
{
    public string Email { get; set; } = "";
    public bool EmailEnabled { get; set; } = true;
    public string Language { get; set; } = "en";
    public bool EnableVeryClose { get; set; } = true;
    public bool EnableLargeObject { get; set; } = true;
    public bool EnablePotentiallyHazardous { get; set; } = true;
    public double VeryCloseMaxLd { get; set; } = 5;
    public double LargeMinDiameterMeters { get; set; } = 300;
    public string? StartDate { get; set; }
    public int Days { get; set; } = 7;
    public int MaxEmailsPerCheck { get; set; } = 10;
    public string Frequency { get; set; } = "daily";
    public TimeOnly DeliveryTime { get; set; } = new(9, 0);
    public string TimeZoneId { get; set; } = "Europe/Warsaw";
    public string? ObjectQuery { get; set; }
    public bool HazardousOnly { get; set; }
    public double? MaxDistanceLd { get; set; }
    public double? MinDiameterMeters { get; set; }
    public double? MinVelocityKmS { get; set; }
    public double? MinimumKp { get; set; }
    public int? MinimumRadioBlackout { get; set; }
    public int? MinimumSolarRadiation { get; set; }
    public int? MinimumGeomagneticStorm { get; set; }
    public double? AlertMinimumVelocityKmS { get; set; }
    public int? AlertUpcomingWithinDays { get; set; }
    public bool HasAsteroidRules() => EnableVeryClose || EnableLargeObject || EnablePotentiallyHazardous ||
        AlertMinimumVelocityKmS.HasValue || AlertUpcomingWithinDays.HasValue;
    public bool HasScaleRules() => MinimumRadioBlackout.HasValue || MinimumSolarRadiation.HasValue || MinimumGeomagneticStorm.HasValue;
    public bool HasWeatherRules() => MinimumKp.HasValue || HasScaleRules();
}
