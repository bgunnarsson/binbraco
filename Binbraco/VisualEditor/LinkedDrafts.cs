using Microsoft.Extensions.Caching.Memory;
using Umbraco.Cms.Core.Services;

namespace Binbraco.VisualEditor;

/// <summary>
/// The other documents a page's visual editor saved drafts of, such as a settings node a button's link
/// comes from. The page renders their drafts, and publishing it publishes them. Kept in Umbraco's
/// key-value table, so a restart between the save and the publish loses nothing.
/// </summary>
public sealed class LinkedDrafts(IKeyValueService keyValueService, IMemoryCache cache)
{
    private const string KeyPrefix = "Binbraco.LinkedDrafts.";

    private readonly Lock _writing = new();

    public IReadOnlySet<Guid> Get(Guid documentKey) =>
        cache.GetOrCreate(CacheKey(documentKey), _ => Parse(keyValueService.GetValue(KeyPrefix + documentKey)))!;

    public void Link(Guid documentKey, Guid linkedKey)
    {
        lock (_writing)
        {
            Set(documentKey, Get(documentKey).Append(linkedKey));
        }
    }

    public void Unlink(Guid documentKey, IEnumerable<Guid> linkedKeys)
    {
        lock (_writing)
        {
            Set(documentKey, Get(documentKey).Except(linkedKeys));
        }
    }

    private void Set(Guid documentKey, IEnumerable<Guid> linkedKeys)
    {
        HashSet<Guid> keys = [.. linkedKeys];
        keyValueService.SetValue(KeyPrefix + documentKey, string.Join(',', keys));
        cache.Set(CacheKey(documentKey), (IReadOnlySet<Guid>)keys);
    }

    private static IReadOnlySet<Guid> Parse(string? value) =>
        (value ?? string.Empty).Split(',', StringSplitOptions.RemoveEmptyEntries).Select(Guid.Parse).ToHashSet();

    private static (string, Guid) CacheKey(Guid documentKey) => (nameof(LinkedDrafts), documentKey);
}
