using Microsoft.AspNetCore.Http;
using Microsoft.AspNetCore.Razor.TagHelpers;

namespace Binbraco.VisualEditor;

/// <summary>
/// Renders an element of any name, with its attributes as written. Inside the visual editor it also
/// carries a marker, so the public site's markup is what the template spells out. An empty marker value
/// adds nothing, so a template that renders in two places can leave one of them unmarked.
/// </summary>
public abstract class MarkerTagHelper(IHttpContextAccessor httpContextAccessor) : TagHelper
{
    private static readonly HashSet<string> VoidElements =
        new(["area", "base", "br", "col", "embed", "hr", "img", "input", "link", "meta", "source", "track", "wbr"], StringComparer.OrdinalIgnoreCase);

    /// <summary>The element to render.</summary>
    public string As { get; set; } = "div";

    protected abstract string MarkerName { get; }

    protected abstract string? MarkerValue { get; }

    public override void Process(TagHelperContext context, TagHelperOutput output)
    {
        output.TagName = As;
        output.TagMode = VoidElements.Contains(As) ? TagMode.SelfClosing : TagMode.StartTagAndEndTag;

        if (!string.IsNullOrEmpty(MarkerValue) && httpContextAccessor.HttpContext?.Items.ContainsKey(Constants.VisualEditorRequestItem) == true)
        {
            output.Attributes.SetAttribute(MarkerName, MarkerValue);
        }
    }
}
