using Binbraco.VisualEditor;
using Umbraco.Cms.Web.Common;

namespace Binbraco.DictionaryHelper;

/// <summary>
/// Vettvangur.DictionaryHelper's <c>DictionaryValue</c>, with each value tagged with its key in the
/// Visual tab, so a click on the text opens its dictionary item whatever partial rendered it. A site
/// imports this namespace in place of <c>DictionaryHelper</c>. A view that needs the value untagged,
/// to compare it or put it in a class name or URL, calls <c>DictionaryHelper.Extensions.DictionaryValue</c>.
/// </summary>
public static class Extensions
{
    /// <inheritdoc cref="global::DictionaryHelper.Extensions.DictionaryValue"/>
    public static async Task<string> DictionaryValue(this UmbracoHelper helper, string key, string? defaultValue = null, string? parentKey = null, bool create = false) =>
        DictionaryTag.Tag(OwnKey(key), await global::DictionaryHelper.Extensions.DictionaryValue(helper, key, defaultValue, parentKey, create));

    /// <summary>
    /// DictionaryHelper reads <c>General.genSearch</c> as the item <c>genSearch</c> under <c>General</c>,
    /// and the Visual tab finds an item by its own key.
    /// </summary>
    public static string OwnKey(string key) => key[(key.LastIndexOf('.') + 1)..];
}
