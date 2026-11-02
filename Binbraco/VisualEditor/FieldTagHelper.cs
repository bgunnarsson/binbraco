using Microsoft.AspNetCore.Http;
using Microsoft.AspNetCore.Razor.TagHelpers;

namespace Binbraco.VisualEditor;

/// <summary>
/// Marks an element as showing a property, so clicking it in the visual editor opens that field.
/// Renders nothing outside the visual editor, so the public site's markup is unchanged.
/// </summary>
[HtmlTargetElement(Attributes = AttributeName)]
public sealed class FieldTagHelper(IHttpContextAccessor httpContextAccessor) : TagHelper
{
    private const string AttributeName = "bb-field";

    [HtmlAttributeName(AttributeName)]
    public string Field { get; set; } = string.Empty;

    public override void Process(TagHelperContext context, TagHelperOutput output)
    {
        if (httpContextAccessor.HttpContext?.Items.ContainsKey(Constants.VisualEditorRequestItem) == true)
        {
            output.Attributes.SetAttribute("data-binbraco-field", Field);
        }
    }
}
