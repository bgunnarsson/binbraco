using System.Security.Cryptography;
using System.Text;
using Microsoft.AspNetCore.Http;
using Umbraco.Cms.Core.Models.PublishedContent;
using Umbraco.Cms.Core.Routing;
using Umbraco.Cms.Core.Web;
using Umbraco.Extensions;

namespace Binbraco.VisualEditor;

/// <summary>
/// Routes a request carrying a session token to the session's document, whatever the URL path, so
/// unpublished documents render too and the rest of the browser stays out of preview mode. With the
/// published parameter it renders the live version with the same markers, for comparing the two.
/// </summary>
public sealed class VisualEditorContentFinder(
    IHttpContextAccessor httpContextAccessor,
    IUmbracoContextAccessor umbracoContextAccessor,
    IPublishedModelFactory publishedModelFactory,
    IPublishedValueFallback publishedValueFallback,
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

        if (!IsViewer(httpContext!, session))
        {
            return false;
        }

        bool published = httpContext!.Request.Query.ContainsKey(Constants.VisualEditorPublishedParameter);
        IPublishedContent? content = await umbracoContext.Content!.GetByIdAsync(session.DocumentKey, preview: !published);
        if (content is null)
        {
            return false;
        }

        if (session.Culture is not null)
        {
            request.SetCulture(session.Culture);
        }

        httpContext.Items[Constants.VisualEditorRequestItem] = true;
        if (!published)
        {
            httpContext.Items[Constants.VisualEditorPreviewItem] = true;
        }

        httpContext.Response.Headers["X-Robots-Tag"] = "noindex";
        httpContext.Response.Headers["Referrer-Policy"] = "no-referrer";
        httpContext.Response.Headers.Append("Content-Security-Policy", "frame-ancestors 'self'");
        httpContext.Response.OnStarting(() =>
        {
            httpContext.Response.Headers.CacheControl = "no-store";
            return Task.CompletedTask;
        });
        request.SetPublishedContent(
            published ? content : new OverlayPublishedContent(content, session, publishedValueFallback).CreateModel(publishedModelFactory));
        return true;
    }

    private static bool IsViewer(HttpContext httpContext, VisualEditorSession session)
    {
        string? pass = httpContext.Request.Cookies[Constants.VisualEditorViewerCookie];
        return pass is not null
            && CryptographicOperations.FixedTimeEquals(Encoding.UTF8.GetBytes(pass), Encoding.UTF8.GetBytes(session.ViewerPass));
    }
}
