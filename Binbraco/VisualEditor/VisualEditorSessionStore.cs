using System.Security.Cryptography;
using Microsoft.Extensions.Caching.Memory;

namespace Binbraco.VisualEditor;

/// <summary>
/// Holds sessions in memory, one per user and document, so the preview URL stays the same across
/// edits. The token is the only credential a preview request carries, because the frame has no
/// backoffice authentication.
/// </summary>
public sealed class VisualEditorSessionStore(IMemoryCache cache)
{
    private static readonly MemoryCacheEntryOptions Lifetime = new()
    {
        SlidingExpiration = TimeSpan.FromMinutes(30),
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

    public VisualEditorSession? Get(string token) => cache.Get<VisualEditorSession>(token);
}
