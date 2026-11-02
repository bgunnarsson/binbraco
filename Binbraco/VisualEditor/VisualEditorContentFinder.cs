using Microsoft.AspNetCore.Http;
using Umbraco.Cms.Core.Models.PublishedContent;
using Umbraco.Cms.Core.Routing;
using Umbraco.Cms.Core.Web;
using Umbraco.Extensions;

namespace Binbraco.VisualEditor;

/// <summary>
/// Routes a request carrying a session token to the session's document, whatever the URL path, so
/// unpublished documents render too and the rest of the browser stays out of preview mode.
/// </summary>
public sealed class VisualEditorContentFinder(
    IHttpContextAccessor httpContextAccessor,
    IUmbracoContextAccessor umbracoContextAccessor,
    IPublishedModelFactory publishedModelFactory,
    VisualEditorSessionStore sessionStore) : IContentFinder
{
    public async Task<bool> TryFindContent(IPublishedRequestBuilder request)
    {
        HttpContext? httpContext = httpContextAccessor.HttpContext;
        string? token = httpContext?.Request.Query[Constants.VisualEditorTokenParameter];
        if (string.IsNullOrEmpty(token)
            || sessionStore.Get(token) is not { } session
            || !umbracoContextAccessor.TryGetUmbracoContext(out IUmbracoContext? umbracoContext))
        {
            return false;
        }

        IPublishedContent? draft = await umbracoContext.Content!.GetByIdAsync(session.DocumentKey, preview: true);
        if (draft is null)
        {
            return false;
        }

        if (session.Culture is not null)
        {
            request.SetCulture(session.Culture);
        }

        httpContext!.Items[Constants.VisualEditorRequestItem] = true;
        request.SetNoCacheHeader(true);
        request.SetPublishedContent(new OverlayPublishedContent(draft, session).CreateModel(publishedModelFactory));
        return true;
    }
}
