using System.Text.Encodings.Web;
using Microsoft.AspNetCore.Http;
using Microsoft.Net.Http.Headers;

namespace Binbraco.VisualEditor;

/// <summary>
/// Keeps the visual editor's frame on the document it is editing. Umbraco answers a document with
/// <c>umbracoRedirect</c> set by redirecting, and so may a template, and the frame would follow either
/// one, even to another site. Such an answer becomes a page saying where it would have gone, or, if the
/// template wrote one, the page it wrote.
/// </summary>
public sealed class VisualEditorRedirectMiddleware(RequestDelegate next)
{
    public async Task InvokeAsync(HttpContext context)
    {
        context.Response.OnStarting(() =>
        {
            StopRedirect(context);
            return Task.CompletedTask;
        });

        await next(context);

        if (!context.Response.HasStarted && StopRedirect(context) is { } location)
        {
            context.Response.ContentType = "text/html; charset=utf-8";
            await context.Response.WriteAsync(Notice(location));
        }
    }

    /// <summary>Turns a redirect from the visual editor's document into a plain answer, and says where it went.</summary>
    private static string? StopRedirect(HttpContext context)
    {
        HttpResponse response = context.Response;
        if (!context.Items.ContainsKey(Constants.VisualEditorRequestItem)
            || response.StatusCode is < StatusCodes.Status300MultipleChoices or >= StatusCodes.Status400BadRequest)
        {
            return null;
        }

        string location = response.Headers.Location.ToString();
        response.StatusCode = StatusCodes.Status200OK;
        response.Headers.Remove(HeaderNames.Location);
        response.Headers.ContentLength = null;
        return location;
    }

    private static string Notice(string location) =>
        $"""
        <!DOCTYPE html>
        <html>
        <head><title>Redirect</title></head>
        <body style="font: 16px/1.5 system-ui, sans-serif; padding: 2rem;">
        <p>This page redirects{(location.Length > 0 ? $" to <strong>{HtmlEncoder.Default.Encode(location)}</strong>" : "")}, so visitors never see it.</p>
        </body>
        </html>
        """;
}
