using System.Globalization;
using Microsoft.AspNetCore.Http;
using Umbraco.Cms.Core.Dictionary;

namespace Binbraco.VisualEditor;

/// <summary>
/// Tags what Umbraco's own dictionary returns, as <c>Umbraco.GetDictionaryValue</c> reads it, so a
/// click on the text in the Visual tab opens its item whatever partial rendered it. Only a Visual tab
/// request is tagged.
/// </summary>
public sealed class VisualEditorCultureDictionaryFactory(
    ICultureDictionaryFactory inner,
    IHttpContextAccessor httpContextAccessor) : ICultureDictionaryFactory
{
    public ICultureDictionary CreateDictionary() =>
        new TaggedDictionary(inner.CreateDictionary(), httpContextAccessor);

    public ICultureDictionary CreateDictionary(CultureInfo specificCulture) =>
        new TaggedDictionary(inner.CreateDictionary(specificCulture), httpContextAccessor);

    /// <summary>Reads the request on each lookup, because a helper may keep its dictionary longer than one request.</summary>
    private sealed class TaggedDictionary(ICultureDictionary inner, IHttpContextAccessor httpContextAccessor) : ICultureDictionary
    {
        public CultureInfo Culture => inner.Culture;

        public string this[string key] => DictionaryTag.Tag(httpContextAccessor.HttpContext, key, inner[key]);

        public IDictionary<string, string> GetChildren(string key) =>
            inner.GetChildren(key).ToDictionary(
                child => child.Key,
                child => DictionaryTag.Tag(httpContextAccessor.HttpContext, child.Key, child.Value));
    }
}
