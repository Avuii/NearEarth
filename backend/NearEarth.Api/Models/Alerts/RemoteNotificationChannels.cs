namespace NearEarth.Api.Models.Alerts;

public sealed record BrowserPushRegistration(string Endpoint, string P256dh, string Auth, string ApplicationServerKey);

public sealed class SmsVerification
{
    public string PhoneNumber { get; set; } = "";
    public string? Sid { get; set; }
    public DateTime StartedAtUtc { get; set; }
    public int Attempts { get; set; }
}

public sealed record SmsVerificationRequest(string PhoneNumber, bool Consent);
public sealed record SmsCodeRequest(string Code);

public sealed record ChannelDelivery(string Channel, string Status, DateTime AtUtc, int AlertCount, string Message);

public sealed record ChannelSendResult(string Status, string Message)
{
    public bool Accepted => Status == "accepted";
    public bool Retryable => Status == "failed";
    public bool Terminal => Accepted || Status == "unknown";
}
