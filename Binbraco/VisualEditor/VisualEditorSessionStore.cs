using System.Security.Cryptography;
using System.Text;
using Microsoft.Extensions.Caching.Memory;

namespace Binbraco.VisualEditor;

/// <summary>
/// Holds sessions in memory, one per user and document, so the preview URL stays the same across
/// edits. The frame has no backoffice authentication, so a preview request is identified by its
/// token and the viewer cookie that was set when the session was created. A headless frontend has
/// neither: it gets a ticket in its frame URL and exchanges it for a credential that reads only that
/// session.
/// </summary>
public sealed class VisualEditorSessionStore(IMemoryCache cache)
{
    private static readonly MemoryCacheEntryOptions Lifetime = new()
    {
        SlidingExpiration = TimeSpan.FromMinutes(30),
    };

    /// <summary>Long enough for a frame to load, short enough that a URL in a log is spent.</summary>
    private static readonly MemoryCacheEntryOptions TicketLifetime = new()
    {
        AbsoluteExpirationRelativeToNow = TimeSpan.FromSeconds(60),
    };

    public string Store(Guid userKey, VisualEditorSession session)
    {
        var tokenKey = (nameof(VisualEditorSessionStore), userKey, session.DocumentKey);
        string token = cache.GetOrCreate(tokenKey, entry =>
        {
            entry.SetOptions(Lifetime);
            return Convert.ToHexString(RandomNumberGenerator.GetBytes(32));
        })!;

        cache.Set(token, session, Lifetime);
        return token;
    }

    public static string CreateViewerPass() => Convert.ToHexString(RandomNumberGenerator.GetBytes(32));

    public VisualEditorSession? Get(string token) => cache.Get<VisualEditorSession>(token);

    public string CreateTicket(string token, string backofficeOrigin)
    {
        string ticket = Convert.ToHexString(RandomNumberGenerator.GetBytes(32));
        cache.Set(SecretKey(nameof(Ticket), ticket), new Ticket(token, backofficeOrigin), TicketLifetime);
        return ticket;
    }

    /// <summary>
    /// Spends a ticket on a credential. Only the first of two concurrent calls gets one.
    /// </summary>
    public PreviewGrant? Redeem(string ticket)
    {
        object key = SecretKey(nameof(Ticket), ticket);
        if (!cache.TryGetValue(key, out Ticket? entry) || Interlocked.Exchange(ref entry!.Redeemed, 1) == 1)
        {
            return null;
        }

        cache.Remove(key);
        if (Get(entry.Token) is null)
        {
            return null;
        }

        string credential = Convert.ToHexString(RandomNumberGenerator.GetBytes(32));
        cache.Set(SecretKey(nameof(PreviewGrant), credential), entry.Token, Lifetime);
        return new PreviewGrant(credential, entry.BackofficeOrigin);
    }

    /// <summary>The session a credential reads, while both are alive.</summary>
    public VisualEditorSession? GetByCredential(string credential) =>
        cache.TryGetValue(SecretKey(nameof(PreviewGrant), credential), out string? token) ? Get(token!) : null;

    /// <summary>
    /// Tickets and credentials are looked up by their hash, so a lookup's timing says nothing about
    /// the secret, and neither can be mistaken for a session token.
    /// </summary>
    private static (string, string, string) SecretKey(string kind, string secret) =>
        (nameof(VisualEditorSessionStore), kind, Convert.ToHexString(SHA256.HashData(Encoding.UTF8.GetBytes(secret))));

    private sealed record Ticket(string Token, string BackofficeOrigin)
    {
        public int Redeemed;
    }
}
