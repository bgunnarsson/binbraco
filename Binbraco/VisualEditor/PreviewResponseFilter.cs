using Microsoft.AspNetCore.Cors.Infrastructure;
using Microsoft.AspNetCore.Http;
using Microsoft.AspNetCore.Mvc;
using Microsoft.AspNetCore.Mvc.Filters;
using Microsoft.Net.Http.Headers;

namespace Binbraco.VisualEditor;

/// <summary>
/// Every preview response: cross-origin access for the configured frontends and nobody else, and
/// never cached, indexed or passed on as a referrer. A filter rather than the CORS middleware, so the
/// host's pipeline needs no change and nothing else in Umbraco becomes reachable cross-origin.
/// </summary>
public sealed class PreviewResponseFilter(ICorsService corsService, VisualEditorFrontends frontends) : IResourceFilter
{
    public void OnResourceExecuting(ResourceExecutingContext context)
    {
        HttpContext httpContext = context.HttpContext;
        CorsPolicy policy = new CorsPolicyBuilder()
            .WithOrigins([.. frontends.Origins])
            .WithMethods(HttpMethods.Get, HttpMethods.Post)
            .WithHeaders(HeaderNames.Authorization, HeaderNames.ContentType)
            .SetPreflightMaxAge(TimeSpan.FromMinutes(10))
            .Build();
        corsService.ApplyResult(corsService.EvaluatePolicy(httpContext, policy), httpContext.Response);

        IHeaderDictionary headers = httpContext.Response.Headers;
        headers.Append(HeaderNames.Vary, HeaderNames.Origin);
        headers.CacheControl = "no-store";
        headers["X-Robots-Tag"] = "noindex";
        headers["Referrer-Policy"] = "no-referrer";
        headers.XContentTypeOptions = "nosniff";

        if (HttpMethods.IsOptions(httpContext.Request.Method))
        {
            context.Result = new NoContentResult();
        }
    }

    public void OnResourceExecuted(ResourceExecutedContext context)
    {
    }
}
