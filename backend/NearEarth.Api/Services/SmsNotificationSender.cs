using System.Net.Http.Headers;
using System.Text;
using System.Text.Json;
using System.Text.RegularExpressions;
using NearEarth.Api.Models.Alerts;

namespace NearEarth.Api.Services;

public sealed class SmsNotificationSender(HttpClient client, IConfiguration configuration)
{
    private string? AccountSid => configuration["Twilio:AccountSid"];
    private string? VerifyServiceSid => configuration["Twilio:VerifyServiceSid"];
    private string? MessagingServiceSid => configuration["Twilio:MessagingServiceSid"];
    private string? From => configuration["Twilio:From"];
    private string? Username => configuration["Twilio:ApiKeySid"] ?? AccountSid;
    private string? Password => configuration["Twilio:ApiKeySecret"] ?? configuration["Twilio:AuthToken"];

    public bool Configured => IsSid(AccountSid, "AC") && IsSid(VerifyServiceSid, "VA") &&
        (IsSid(MessagingServiceSid, "MG") || IsPhoneNumber(From)) &&
        !string.IsNullOrWhiteSpace(Username) && !string.IsNullOrWhiteSpace(Password);

    public static bool IsPhoneNumber(string? value) => value is not null && Regex.IsMatch(value, @"^\+[1-9][0-9]{7,14}$");
    private static bool IsSid(string? value, string prefix) => value is not null && Regex.IsMatch(value, $"^{prefix}[0-9a-fA-F]{{32}}$");

    public async Task<string?> StartVerificationAsync(string phone, CancellationToken token)
    {
        if (!Configured || !IsPhoneNumber(phone)) return null;
        var (response, _) = await PostAsync($"https://verify.twilio.com/v2/Services/{VerifyServiceSid}/Verifications",
            new Dictionary<string, string> { ["To"] = phone, ["Channel"] = "sms" }, token);
        if (response is not JsonElement json || Read(json, "status") != "pending") return null;
        var sid = Read(json, "sid");
        return IsSid(sid, "VE") && Read(json, "to") == phone ? sid : null;
    }

    public async Task<bool> CheckVerificationAsync(string sid, string phone, string code, CancellationToken token)
    {
        if (!Configured || !IsSid(sid, "VE") || !IsPhoneNumber(phone) || !Regex.IsMatch(code, @"^[0-9]{4,10}$")) return false;
        var (response, _) = await PostAsync($"https://verify.twilio.com/v2/Services/{VerifyServiceSid}/VerificationCheck",
            new Dictionary<string, string> { ["VerificationSid"] = sid, ["Code"] = code }, token);
        return response is JsonElement json && Read(json, "status") == "approved" && Read(json, "to") == phone && Read(json, "sid") == sid;
    }

    public async Task<ChannelSendResult> SendAsync(string phone, string text, CancellationToken token)
    {
        if (!Configured || !IsPhoneNumber(phone)) return new("failed", "Twilio SMS is not configured.");
        var fields = new Dictionary<string, string> { ["To"] = phone, ["Body"] = text, ["ValidityPeriod"] = "900" };
        if (IsSid(MessagingServiceSid, "MG")) fields["MessagingServiceSid"] = MessagingServiceSid!;
        else fields["From"] = From!;
        var (response, failure) = await PostAsync($"https://api.twilio.com/2010-04-01/Accounts/{AccountSid}/Messages.json", fields, token);
        if (response is not JsonElement json) return failure ?? new("unknown", "SMS acceptance could not be confirmed.");
        if (IsSid(Read(json, "sid"), "SM") && Read(json, "status") is "accepted" or "queued" or "sending" or "sent" or "delivered")
            return new("accepted", "Accepted by Twilio.");
        return new("unknown", "Twilio did not confirm SMS acceptance.");
    }

    private async Task<(JsonElement? Response, ChannelSendResult? Failure)> PostAsync(string url, Dictionary<string, string> fields, CancellationToken token)
    {
        token.ThrowIfCancellationRequested();
        using var request = new HttpRequestMessage(HttpMethod.Post, url);
        request.Headers.Authorization = new AuthenticationHeaderValue("Basic", Convert.ToBase64String(Encoding.UTF8.GetBytes($"{Username}:{Password}")));
        request.Content = new FormUrlEncodedContent(fields);
        try
        {
            using var response = await client.SendAsync(request, token);
            using var document = JsonDocument.Parse(await response.Content.ReadAsStringAsync(token));
            var json = document.RootElement;
            if (response.IsSuccessStatusCode) return (json.Clone(), null);
            if (json.ValueKind == JsonValueKind.Object && json.TryGetProperty("code", out var error) && error.TryGetInt32(out var code) && code == 21610)
                return (null, new("opted-out", "Recipient opted out of SMS."));
            return (null, new("failed", $"Twilio returned HTTP {(int)response.StatusCode}."));
        }
        catch (Exception ex) when (ex is HttpRequestException or OperationCanceledException or JsonException)
        {
            return (null, new("unknown", "Twilio acceptance could not be confirmed."));
        }
    }

    private static string? Read(JsonElement json, string name) => json.ValueKind == JsonValueKind.Object && json.TryGetProperty(name, out var value) && value.ValueKind == JsonValueKind.String ? value.GetString() : null;
}
