using Microsoft.Extensions.Options;
using Umbraco.Cms.Core.Services.Navigation;

namespace Binbraco.VisualEditor;

/// <summary>
/// Decides which frontend renders a document. A document under a configured root goes to that
/// frontend, the nearest root winning; any other document is rendered by Razor.
/// </summary>
public sealed class VisualEditorFrontends(
    IOptionsMonitor<BinbracoOptions> options,
    IDocumentNavigationQueryService navigationQueryService)
{
    public FrontendOptions? For(Guid documentKey)
    {
        List<FrontendOptions> frontends = options.CurrentValue.Frontends;
        if (frontends.Count == 0)
        {
            return null;
        }

        IEnumerable<Guid> ancestors = navigationQueryService.TryGetAncestorsKeys(documentKey, out IEnumerable<Guid> keys) ? keys : [];
        return ancestors
            .Prepend(documentKey)
            .Select(key => frontends.FirstOrDefault(frontend => frontend.RootKey == key))
            .FirstOrDefault(frontend => frontend is not null);
    }

    /// <summary>The only origins the preview endpoints answer cross-origin.</summary>
    public IEnumerable<string> Origins => options.CurrentValue.Frontends.Select(frontend => Origin(frontend.Url));

    public static string Origin(string url) => new Uri(url).GetLeftPart(UriPartial.Authority);

    public static string FrameUrl(FrontendOptions frontend, string path, string ticket) =>
        $"{frontend.Url.TrimEnd('/')}{path}?{Constants.VisualEditorTokenParameter}={Uri.EscapeDataString(ticket)}";
}
