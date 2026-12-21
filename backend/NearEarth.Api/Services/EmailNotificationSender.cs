using System.Net.Http.Headers;
using System.Net;
using System.Net.Mail;
using System.Text;
using System.Text.Json;
using System.Security.Cryptography;
using NearEarth.Api.Models.Alerts;

namespace NearEarth.Api.Services;

public class EmailNotificationSender
{
    private readonly HttpClient _httpClient;
    private readonly IConfiguration _configuration;

    public EmailNotificationSender(HttpClient httpClient, IConfiguration configuration)
    {
        _httpClient = httpClient;
        _configuration = configuration;
    }

    public Task<NotificationResult> SendTestAsync(string email, string language, CancellationToken token)
    {
        var text = language == "pl" ? "To test konfiguracji powiadomień NearEarth." : "This is a NearEarth notification configuration test.";
        return SendMessageAsync("test-" + Guid.NewGuid(), email, language, "NearEarth · Test", text, "<p>" + text + "</p>", token);
    }

    public Task<NotificationResult> SendAsync(NeoAlert alert, string toEmail, string language, CancellationToken cancellationToken = default)
        => SendMessageAsync(alert.AlertId, toEmail, language, BuildSubject(alert, language),
            BuildTextBody(alert, language), BuildHtmlBody(alert, language), cancellationToken,
            alert.RuleType == AlertRuleType.SatellitePass ? Convert.ToHexString(SHA256.HashData(Encoding.UTF8.GetBytes(
                $"{toEmail.Trim().ToLowerInvariant()}\n{alert.AlertId}"))) : null);

    public Task<NotificationResult> SendDigestAsync(IReadOnlyList<NeoAlert> alerts, string toEmail, string language,
        CancellationToken cancellationToken)
    {
        var weather = alerts.Any(alert => alert.IsWeatherAlert());
        var title = weather
            ? (language == "pl" ? "NearEarth — alerty monitoringu" : "NearEarth — monitoring digest")
            : (language == "pl" ? "NearEarth — zbiorcze alerty o przelotach" : "NearEarth — close approach digest");
        var text = string.Join("\n\n", alerts.Select(alert => BuildTextBody(alert, language)));
        var html = string.Join("\n", alerts.Select(alert => BuildHtmlBody(alert, language)));
        return SendMessageAsync(alerts[0].AlertId, toEmail, language, title, text, html, cancellationToken);
    }

    private async Task<NotificationResult> SendMessageAsync(string alertId, string toEmail, string language,
        string subject, string text, string html, CancellationToken cancellationToken, string? idempotencyKey = null)
    {
        var provider = _configuration["Email:Provider"] ?? "Resend";

        if (provider.Equals("Smtp", StringComparison.OrdinalIgnoreCase))
        {
            return await SendWithSmtpAsync(alertId, toEmail, language, subject, text, html, cancellationToken);
        }

        if (provider.Equals("Resend", StringComparison.OrdinalIgnoreCase))
        {
            return await SendWithResendAsync(alertId, toEmail, subject, text, html, cancellationToken, idempotencyKey);
        }

        return new NotificationResult
        {
            Success = false,
            AlertId = alertId,
            Message = "Unsupported email provider"
        };
    }

    private async Task<NotificationResult> SendWithSmtpAsync(string alertId, string toEmail, string language, string subject,
        string text, string html, CancellationToken cancellationToken)
    {
        var host = _configuration["Email:Smtp:Host"] ?? "smtp.gmail.com";
        var username = _configuration["Email:Smtp:Username"]?.Trim() ?? "";
        var password = _configuration["Email:Smtp:Password"] ?? "";

        if (!MailAddress.TryCreate(username, out var sender) || string.IsNullOrWhiteSpace(password))
        {
            return new NotificationResult
            {
                AlertId = alertId,
                Message = language == "pl" ? "Nie skonfigurowano konta e-mail nadawcy." : "The sender email account has not been configured."
            };
        }

        if (string.IsNullOrWhiteSpace(host) ||
            !int.TryParse(_configuration["Email:Smtp:Port"] ?? "587", out var port) || port < 1 || port > 65535)
        {
            return new NotificationResult
            {
                AlertId = alertId,
                Message = language == "pl" ? "Nieprawidłowa konfiguracja serwera poczty." : "Invalid email server configuration."
            };
        }

        try
        {
            using var message = new MailMessage
            {
                From = new MailAddress(sender.Address, "NearEarth", Encoding.UTF8),
                Subject = subject,
                SubjectEncoding = Encoding.UTF8,
                Body = text,
                BodyEncoding = Encoding.UTF8
            };
            message.To.Add(new MailAddress(toEmail));
            message.AlternateViews.Add(AlternateView.CreateAlternateViewFromString(html, Encoding.UTF8, "text/html"));

            using var client = new SmtpClient(host, port)
            {
                EnableSsl = true,
                UseDefaultCredentials = false,
                Credentials = new NetworkCredential(username, password)
            };
            using var timeout = CancellationTokenSource.CreateLinkedTokenSource(cancellationToken);
            timeout.CancelAfter(TimeSpan.FromSeconds(30));
            await client.SendMailAsync(message, timeout.Token);

            return new NotificationResult { Success = true, AlertId = alertId, Message = "Email sent" };
        }
        catch (OperationCanceledException) when (cancellationToken.IsCancellationRequested)
        {
            throw;
        }
        catch (Exception ex) when (ex is SmtpException or FormatException or OperationCanceledException)
        {
            return new NotificationResult
            {
                AlertId = alertId,
                Message = language == "pl"
                    ? "Nie udało się wysłać maila. Sprawdź połączenie, adres nadawcy i hasło aplikacji do poczty."
                    : "Could not send email. Check the connection, sender address and email app password."
            };
        }
    }

    private async Task<NotificationResult> SendWithResendAsync(string alertId, string toEmail, string subject,
        string text, string html, CancellationToken cancellationToken, string? idempotencyKey)
    {
        var apiKey = _configuration["Email:ResendApiKey"] ?? "";
        var from = _configuration["Email:From"] ?? "NearEarth <onboarding@resend.dev>";

        if (string.IsNullOrWhiteSpace(apiKey))
        {
            return new NotificationResult
            {
                Success = false,
                AlertId = alertId,
                Message = "Missing Resend API key"
            };
        }

        var payload = new
        {
            from,
            to = new[] { toEmail },
            subject,
            html,
            text
        };

        var json = JsonSerializer.Serialize(payload);

        using var request = new HttpRequestMessage(HttpMethod.Post, "https://api.resend.com/emails");
        request.Headers.Authorization = new AuthenticationHeaderValue("Bearer", apiKey);
        if (idempotencyKey is not null) request.Headers.Add("Idempotency-Key", idempotencyKey);
        request.Headers.UserAgent.ParseAdd("NearEarth.Api/1.0");
        request.Content = new StringContent(json, Encoding.UTF8, "application/json");

        try
        {
            using var response = await _httpClient.SendAsync(request, cancellationToken);
            var content = await response.Content.ReadAsStringAsync();

            if (!response.IsSuccessStatusCode)
            {
                var message = $"Email service returned HTTP {(int)response.StatusCode}.";

                try
                {
                    using var error = JsonDocument.Parse(content);
                    if (error.RootElement.TryGetProperty("message", out var detail))
                    {
                        message = detail.GetString() ?? message;
                    }
                }
                catch (JsonException)
                {
                    // Keep a readable error if the provider returns a non-JSON response.
                }

                return new NotificationResult
                {
                    Success = false,
                    AlertId = alertId,
                    Message = message
                };
            }

            using var result = JsonDocument.Parse(content);
            if (!result.RootElement.TryGetProperty("id", out var id) ||
                string.IsNullOrWhiteSpace(id.GetString()))
            {
                return new NotificationResult
                {
                    Success = false,
                    AlertId = alertId,
                    Message = "Email service did not confirm sending the message."
                };
            }

            return new NotificationResult
            {
                Success = true,
                AlertId = alertId,
                Message = "Email sent"
            };
        }
        catch (OperationCanceledException) when (cancellationToken.IsCancellationRequested)
        {
            throw;
        }
        catch (Exception ex) when (ex is HttpRequestException or TaskCanceledException or JsonException)
        {
            return new NotificationResult
            {
                Success = false,
                AlertId = alertId,
                Message = "Could not contact the email service. Please try again."
            };
        }
    }

    private string BuildSubject(NeoAlert alert, string language)
    {
        if (language == "pl")
        {
            return alert.RuleType switch
            {
                AlertRuleType.VeryClose => "NearEarth Alert: bardzo bliski obiekt NEO",
                AlertRuleType.LargeObject => "NearEarth Alert: duży obiekt NEO",
                AlertRuleType.PotentiallyHazardous => "NearEarth Alert: obiekt PHA",
                AlertRuleType.SatellitePass => "NearEarth: przypomnienie o przelocie satelity",
                _ => "NearEarth Alert"
            };
        }

        return alert.RuleType switch
        {
            AlertRuleType.VeryClose => "NearEarth Alert: very close NEO",
            AlertRuleType.LargeObject => "NearEarth Alert: large NEO detected",
            AlertRuleType.PotentiallyHazardous => "NearEarth Alert: PHA object detected",
            AlertRuleType.SatellitePass => "NearEarth: satellite pass reminder",
            _ => "NearEarth Alert"
        };
    }

    private string BuildTextBody(NeoAlert alert, string language)
    {
        var reason = language == "pl" ? alert.ReasonPl : alert.ReasonEn;
        if (alert.RuleType == AlertRuleType.SatellitePass)
        {
            var rise = language == "pl" ? "Prognozowany początek" : "Predicted rise";
            return $"{alert.ObjectName} (NORAD {alert.ObjectId})\n{rise}: {alert.ObservedAtUtc:yyyy-MM-dd HH:mm} UTC\n{reason}";
        }
        if (alert.IsWeatherAlert())
            return $"{alert.ObjectName}\n{reason}\n{alert.ObservedAtUtc:yyyy-MM-dd HH:mm} UTC";

        if (language == "pl")
        {
            return $"""
            Alert NearEarth

            Obiekt: {alert.ObjectName}
            ID: {alert.ObjectId}
            Data przelotu: {alert.CloseApproachDate}
            Odległość: {alert.MissDistanceLunar:F2} LD
            Średnica: ~{Math.Round(alert.DiameterAverageMeters)} m
            Prędkość: {alert.VelocityKilometersPerSecond:F1} km/s
            PHA: {(alert.IsPotentiallyHazardous ? "TAK" : "NIE")}

            Powód: {reason}
            """;
        }

        return $"""
        NearEarth Alert

        Object: {alert.ObjectName}
        ID: {alert.ObjectId}
        Close approach date: {alert.CloseApproachDate}
        Distance: {alert.MissDistanceLunar:F2} LD
        Diameter: ~{Math.Round(alert.DiameterAverageMeters)} m
        Velocity: {alert.VelocityKilometersPerSecond:F1} km/s
        PHA: {(alert.IsPotentiallyHazardous ? "YES" : "NO")}

        Reason: {reason}
        """;
    }

    private string BuildHtmlBody(NeoAlert alert, string language)
    {
        if (alert.IsStandaloneAlert())
            return $"<p>{WebUtility.HtmlEncode(BuildTextBody(alert, language)).Replace("\n", "<br>")}</p>";
        var reason = WebUtility.HtmlEncode(language == "pl" ? alert.ReasonPl : alert.ReasonEn);
        var title = language == "pl" ? "Alert NearEarth" : "NearEarth Alert";
        var objectLabel = language == "pl" ? "Obiekt" : "Object";
        var dateLabel = language == "pl" ? "Data przelotu" : "Close approach date";
        var distanceLabel = language == "pl" ? "Odległość" : "Distance";
        var diameterLabel = language == "pl" ? "Średnica" : "Diameter";
        var velocityLabel = language == "pl" ? "Prędkość" : "Velocity";
        var reasonLabel = language == "pl" ? "Powód" : "Reason";

        return $"""
        <div style="font-family:Arial,sans-serif;background:#020617;color:#e5e7eb;padding:24px;border-radius:16px">
            <h2 style="margin:0 0 16px;color:#38bdf8">{title}</h2>
            <p style="margin:0 0 16px;color:#cbd5e1">{reason}</p>

            <table style="width:100%;border-collapse:collapse">
                <tr><td style="padding:6px;color:#94a3b8">{objectLabel}</td><td style="padding:6px">{WebUtility.HtmlEncode(alert.ObjectName)}</td></tr>
                <tr><td style="padding:6px;color:#94a3b8">ID</td><td style="padding:6px">{WebUtility.HtmlEncode(alert.ObjectId)}</td></tr>
                <tr><td style="padding:6px;color:#94a3b8">{dateLabel}</td><td style="padding:6px">{WebUtility.HtmlEncode(alert.CloseApproachDate)}</td></tr>
                <tr><td style="padding:6px;color:#94a3b8">{distanceLabel}</td><td style="padding:6px">{alert.MissDistanceLunar:F2} LD</td></tr>
                <tr><td style="padding:6px;color:#94a3b8">{diameterLabel}</td><td style="padding:6px">~{Math.Round(alert.DiameterAverageMeters)} m</td></tr>
                <tr><td style="padding:6px;color:#94a3b8">{velocityLabel}</td><td style="padding:6px">{alert.VelocityKilometersPerSecond:F1} km/s</td></tr>
                <tr><td style="padding:6px;color:#94a3b8">PHA</td><td style="padding:6px">{(alert.IsPotentiallyHazardous ? "YES" : "NO")}</td></tr>
            </table>

            <p style="margin-top:18px;color:#94a3b8;font-size:13px">{reasonLabel}: {reason}</p>
        </div>
        """;
    }
}
