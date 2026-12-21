using System.ComponentModel.DataAnnotations;
using NearEarth.Api.Models.Alerts;

namespace NearEarth.Api.Services;

public static class AlertSettingsValidation
{
    public static string? Normalize(EmailAlertSettings settings, bool requireEmail = true)
    {
        settings.Email = settings.Email?.Trim() ?? "";
        if ((requireEmail || settings.EmailEnabled || settings.Email.Length > 0) &&
            (!new EmailAddressAttribute().IsValid(settings.Email) || string.IsNullOrWhiteSpace(settings.Email)))
            return "A valid email address is required";
        if (settings.Language != "pl" && settings.Language != "en") settings.Language = "en";
        if (settings.Days < 1 || settings.Days > 30) return "Days must be between 1 and 30";
        if (!double.IsFinite(settings.VeryCloseMaxLd) || settings.VeryCloseMaxLd <= 0 ||
            !double.IsFinite(settings.LargeMinDiameterMeters) || settings.LargeMinDiameterMeters <= 0)
            return "Alert thresholds must be positive numbers";
        if (settings.MaxEmailsPerCheck < 1 || settings.MaxEmailsPerCheck > 20) settings.MaxEmailsPerCheck = 10;
        if (settings.MinimumKp is double kp && (!double.IsFinite(kp) || kp is < 1 or > 9))
            return "Minimum Kp must be between 1 and 9";
        if (new[] { settings.MinimumRadioBlackout, settings.MinimumSolarRadiation, settings.MinimumGeomagneticStorm }
            .Any(level => level is < 1 or > 5))
            return "NOAA scale thresholds must be between 1 and 5";
        if (settings.AlertMinimumVelocityKmS is double speed && (!double.IsFinite(speed) || speed <= 0))
            return "Alert velocity must be positive";
        if (settings.AlertUpcomingWithinDays is int days && (days < 1 || days > settings.Days))
            return "Upcoming alert days must be within the selected data range";
        if (settings.Frequency is not ("daily" or "weekly")) return "Choose daily or weekly delivery";
        if (string.IsNullOrWhiteSpace(settings.TimeZoneId) ||
            !TimeZoneInfo.TryFindSystemTimeZoneById(settings.TimeZoneId, out _)) return "Choose a valid time zone";
        settings.ObjectQuery = settings.ObjectQuery?.Trim();
        if (settings.ObjectQuery?.Length > 100) return "Object names or IDs must be at most 100 characters";
        foreach (var threshold in new[] { settings.MaxDistanceLd, settings.MinDiameterMeters, settings.MinVelocityKmS })
        {
            if (threshold is double value && (!double.IsFinite(value) || value <= 0))
                return "Optional filters must be positive numbers";
        }
        return null;
    }
}
