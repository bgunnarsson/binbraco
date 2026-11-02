using Microsoft.AspNetCore.Http;
using Microsoft.AspNetCore.Razor.TagHelpers;

namespace Binbraco.VisualEditor;

/// <summary>
/// Marks an element whose text comes from a dictionary item, so clicking it in the visual editor can
/// change that item. An attribute rather than an element: the public site's markup stays as written.
/// </summary>
[HtmlTargetElement("*", Attributes = KeyAttribute)]
public sealed class DictionaryTagHelper(IHttpContextAccessor httpContextAccessor) : TagHelper
{
    private const string KeyAttribute = "bb-dictionary";

    /// <summary>The dictionary item's own key, without any parent path.</summary>
    [HtmlAttributeName(KeyAttribute)]
    public string? Key { get; set; }

    public override void Process(TagHelperContext context, TagHelperOutput output)
    {
        if (!string.IsNullOrEmpty(Key) && httpContextAccessor.HttpContext?.Items.ContainsKey(Constants.VisualEditorRequestItem) == true)
        {
            output.Attributes.SetAttribute("data-binbraco-dictionary", Key);
        }
    }
}
