using System.Collections.Immutable;
using Binbraco.VisualEditor;
using Umbraco.Cms.Web.Common;

namespace Binbraco.DictionaryHelper;

/// <summary>
/// Vettvangur.DictionaryHelper's <c>Value</c>, <c>Format</c> and <c>DictionaryValue</c>, with each value
/// tagged with its key in the Visual tab, so a click on the text opens its dictionary item whatever
/// partial rendered it. A site imports this namespace in place of <c>DictionaryHelper</c> and injects the
/// service by its full name: <c>@inject DictionaryHelper.IDictionaryHelperService Dictionary</c>. A view
/// that needs a value untagged, to compare it or put it in a class name or URL, calls
/// <c>DictionaryHelper.Extensions</c> directly.
/// </summary>
public static class Extensions
{
    /// <summary>The current culture's value, or <paramref name="defaultValue"/>.</summary>
    public static async Task<string> Value(this global::DictionaryHelper.IDictionaryHelperService service, string key, string? defaultValue = null, string? parentKey = null, bool create = false) =>
        DictionaryTag.Tag(OwnKey(key), await global::DictionaryHelper.Extensions.Value(service, key, defaultValue, parentKey, create));

    /// <summary>The current culture's value, with a default for each culture as culture/value pairs.</summary>
    public static async Task<string> Value(this global::DictionaryHelper.IDictionaryHelperService service, string key, ImmutableArray<(string Culture, string Value)> defaultValues, string? parentKey = null, bool create = false) =>
        DictionaryTag.Tag(OwnKey(key), await global::DictionaryHelper.Extensions.Value(service, key, defaultValues, parentKey, create));

    /// <summary>The current culture's value, with a default for each culture as a culture-to-value dictionary.</summary>
    public static async Task<string> Value<TDefaults>(this global::DictionaryHelper.IDictionaryHelperService service, string key, TDefaults defaultValues, string? parentKey = null, bool create = false)
        where TDefaults : IReadOnlyDictionary<string, string> =>
        DictionaryTag.Tag(OwnKey(key), await global::DictionaryHelper.Extensions.Value(service, key, defaultValues, parentKey, create));

    /// <summary>The current culture's value, formatted with name/value pairs.</summary>
    public static async Task<string> Format(this global::DictionaryHelper.IDictionaryHelperService service, string key, ImmutableArray<(string Name, object? Value)> arguments, string? defaultValue = null, string? parentKey = null, bool create = false) =>
        DictionaryTag.Tag(OwnKey(key), await global::DictionaryHelper.Extensions.Format(service, key, arguments, defaultValue, parentKey, create));

    /// <summary>The current culture's value, formatted with named arguments.</summary>
    public static async Task<string> Format(this global::DictionaryHelper.IDictionaryHelperService service, string key, IReadOnlyDictionary<string, object?> arguments, string? defaultValue = null, string? parentKey = null, bool create = false) =>
        DictionaryTag.Tag(OwnKey(key), await global::DictionaryHelper.Extensions.Format(service, key, arguments, defaultValue, parentKey, create));

    /// <summary>The current culture's value, or <paramref name="defaultValue"/>.</summary>
    public static async Task<string> DictionaryValue(this UmbracoHelper helper, string key, string? defaultValue = null, string? parentKey = null, bool create = false) =>
        DictionaryTag.Tag(OwnKey(key), await global::DictionaryHelper.Extensions.DictionaryValue(helper, key, defaultValue, parentKey, create));

    /// <summary>The current culture's value, with a default for each culture as culture/value pairs.</summary>
    public static async Task<string> DictionaryValue(this UmbracoHelper helper, string key, ImmutableArray<(string Culture, string Value)> defaultValues, string? parentKey = null, bool create = false) =>
        DictionaryTag.Tag(OwnKey(key), await global::DictionaryHelper.Extensions.DictionaryValue(helper, key, defaultValues, parentKey, create));

    /// <summary>The current culture's value, with a default for each culture as a culture-to-value dictionary.</summary>
    public static async Task<string> DictionaryValue<TDefaults>(this UmbracoHelper helper, string key, TDefaults defaultValues, string? parentKey = null, bool create = false)
        where TDefaults : IReadOnlyDictionary<string, string> =>
        DictionaryTag.Tag(OwnKey(key), await global::DictionaryHelper.Extensions.DictionaryValue(helper, key, defaultValues, parentKey, create));

    /// <summary>
    /// DictionaryHelper reads <c>General.genSearch</c> as the item <c>genSearch</c> under <c>General</c>,
    /// and the Visual tab finds an item by its own key.
    /// </summary>
    public static string OwnKey(string key) => key[(key.LastIndexOf('.') + 1)..];
}
