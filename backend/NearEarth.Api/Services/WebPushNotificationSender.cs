using System.Net;
using System.Security.Cryptography;
using System.Text.Json;
using Lib.Net.Http.WebPush;
using Lib.Net.Http.WebPush.Authentication;
using Microsoft.AspNetCore.WebUtilities;
using NearEarth.Api.Models.Alerts;

namespace NearEarth.Api.Services;

public sealed class WebPushKeys(IConfiguration configuration, IHostEnvironment environment, ILogger<WebPushKeys> logger)
{
    private readonly object gate = new();
    private VapidConfiguration? details;

    public VapidConfiguration? Get()
    {
        if (!configuration.GetValue("WebPush:Enabled", true)) return null;
        lock (gate)
        {
            if (details is not null) return details;
            try
            {
                var subject = configuration["WebPush:Subject"] ?? "https://github.com/Avuii/NearEarth/issues";
                var publicKey = configuration["WebPush:PublicKey"];
                var privateKey = configuration["WebPush:PrivateKey"];
                if (string.IsNullOrWhiteSpace(publicKey) && string.IsNullOrWhiteSpace(privateKey))
                {
                    var path = Path.Combine(environment.ContentRootPath, "App_Data", "web-push-vapid.json");
                    var pair = AlertStorage.Read<KeyPair?>(path, null);
                    if (pair is null)
                    {
                        using var signer = ECDsa.Create(ECCurve.NamedCurves.nistP256);
                        var parameters = signer.ExportParameters(true);
                        var point = new byte[] { 4 }.Concat(parameters.Q.X!).Concat(parameters.Q.Y!).ToArray();
                        pair = new KeyPair(WebEncoders.Base64UrlEncode(point), WebEncoders.Base64UrlEncode(parameters.D!));
                        AlertStorage.Write(path, pair);
                        if (!OperatingSystem.IsWindows()) File.SetUnixFileMode(path, UnixFileMode.UserRead | UnixFileMode.UserWrite);
                    }
                    publicKey = pair.PublicKey;
                    privateKey = pair.PrivateKey;
                }
                if (string.IsNullOrWhiteSpace(publicKey) || string.IsNullOrWhiteSpace(privateKey)) return null;
                if (!Uri.TryCreate(subject, UriKind.Absolute, out var contact) || contact.Scheme is not ("mailto" or "https")) return null;
                using var authentication = new VapidAuthentication(publicKey, privateKey) { Subject = subject };
                return details = new VapidConfiguration(subject, publicKey, privateKey);
            }
            catch (Exception ex) when (ex is IOException or UnauthorizedAccessException or ArgumentException or FormatException or CryptographicException or JsonException)
            {
                logger.LogWarning("Web Push VAPID configuration is unavailable.");
                return null;
            }
        }
    }

    private sealed record KeyPair(string PublicKey, string PrivateKey);
    public sealed record VapidConfiguration(string Subject, string PublicKey, string PrivateKey);
}

public sealed class WebPushNotificationSender(HttpClient httpClient, WebPushKeys keys)
{
    public string? PublicKey => keys.Get()?.PublicKey;

    public static bool IsValidRegistration(BrowserPushRegistration registration)
    {
        if (registration.Endpoint is null || registration.Endpoint.Length > 2048 ||
            !Uri.TryCreate(registration.Endpoint, UriKind.Absolute, out var uri) || uri.Scheme != Uri.UriSchemeHttps ||
            uri.Port != 443 || uri.UserInfo.Length != 0 || uri.Fragment.Length != 0) return false;
        var host = uri.IdnHost.ToLowerInvariant();
        if (host != "fcm.googleapis.com" && host != "web.push.apple.com" && host != "push.services.mozilla.com" &&
            !host.EndsWith(".push.services.mozilla.com", StringComparison.Ordinal) &&
            !host.EndsWith(".notify.windows.com", StringComparison.Ordinal) &&
            !host.EndsWith(".push.apple.com", StringComparison.Ordinal)) return false;
        try
        {
            if (registration.P256dh is null || registration.Auth is null || registration.ApplicationServerKey is null) return false;
            var point = WebEncoders.Base64UrlDecode(registration.P256dh);
            var auth = WebEncoders.Base64UrlDecode(registration.Auth);
            var applicationKey = WebEncoders.Base64UrlDecode(registration.ApplicationServerKey);
            return point.Length == 65 && point[0] == 4 && auth.Length == 16 && applicationKey.Length == 65 && applicationKey[0] == 4;
        }
        catch (FormatException) { return false; }
    }

    public async Task<ChannelSendResult> SendAsync(BrowserPushRegistration registration, string title, string body, string tag, CancellationToken token)
    {
        token.ThrowIfCancellationRequested();
        var vapid = keys.Get();
        if (vapid is null) return new("failed", "Web Push is unavailable.");
        if (!IsValidRegistration(registration) || registration.ApplicationServerKey != vapid.PublicKey)
            return new("expired", "Browser subscription needs to be renewed.");
        try
        {
            var client = new PushServiceClient(httpClient) { AutoRetryAfter = false };
            using var authentication = new VapidAuthentication(vapid.PublicKey, vapid.PrivateKey) { Subject = vapid.Subject };
            var subscription = new PushSubscription { Endpoint = registration.Endpoint };
            subscription.SetKey(PushEncryptionKeyName.P256DH, registration.P256dh);
            subscription.SetKey(PushEncryptionKeyName.Auth, registration.Auth);
            var payload = JsonSerializer.Serialize(new { title, body, tag, url = "/#/alerts" });
            await client.RequestPushMessageDeliveryAsync(subscription, new PushMessage(payload) { TimeToLive = 900, Topic = tag }, authentication, token);
            return new("accepted", "Accepted by push service.");
        }
        catch (PushServiceClientException ex)
        {
            if (ex.StatusCode is HttpStatusCode.NotFound or HttpStatusCode.Gone)
                return new("expired", "Browser subscription has expired.");
            return new("failed", $"Push service returned HTTP {(int)ex.StatusCode}.");
        }
        catch (Exception ex) when (ex is HttpRequestException or OperationCanceledException)
        {
            return new("unknown", "Push service acceptance could not be confirmed.");
        }
        catch (Exception ex) when (ex is ArgumentException or FormatException or CryptographicException or InvalidOperationException)
        {
            return new("expired", "Browser subscription needs to be renewed.");
        }
    }
}
