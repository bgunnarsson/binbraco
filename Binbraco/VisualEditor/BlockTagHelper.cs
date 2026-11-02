using Microsoft.AspNetCore.Http;
using Microsoft.AspNetCore.Razor.TagHelpers;

namespace Binbraco.VisualEditor;

/// <summary>
/// Wraps a rendered block, so clicking it in the visual editor opens that block. Outside the visual
/// editor only its content is written, so the public site's markup is unchanged.
/// </summary>
[HtmlTargetElement("bb-block")]
public sealed class BlockTagHelper(IHttpContextAccessor httpContextAccessor) : TagHelper
{
    public Guid Key { get; set; }

    public override void Process(TagHelperContext context, TagHelperOutput output)
    {
        if (httpContextAccessor.HttpContext?.Items.ContainsKey(Constants.VisualEditorRequestItem) != true)
        {
            output.TagName = null;
            return;
        }

        output.TagName = "div";
        output.Attributes.SetAttribute("data-binbraco-block", Key);
    }
}
