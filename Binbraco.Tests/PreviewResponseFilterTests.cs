using Binbraco.VisualEditor;
using Microsoft.AspNetCore.Cors.Infrastructure;
using Microsoft.AspNetCore.Http;
using Microsoft.AspNetCore.Mvc;
using Microsoft.AspNetCore.Mvc.Abstractions;
using Microsoft.AspNetCore.Mvc.Filters;
using Microsoft.AspNetCore.Mvc.ModelBinding;
using Microsoft.AspNetCore.Routing;
using Microsoft.Extensions.Logging.Abstractions;
using Microsoft.Extensions.Options;
using Microsoft.Net.Http.Headers;
using NSubstitute;
using Umbraco.Cms.Core.Services.Navigation;

namespace Binbraco.Tests;

public sealed class PreviewResponseFilterTests
{
    private const string Frontend = "https://www.example.is";

    [Fact]
    public void A_configured_frontend_may_read_cross_origin()
    {
        HttpContext context = Run(HttpMethods.Get, Frontend, out _);

        Assert.Equal(Frontend, context.Response.Headers.AccessControlAllowOrigin);
        Assert.Contains("Origin", context.Response.Headers.Vary.ToString());
    }

    [Fact]
    public void An_unconfigured_origin_gets_no_cors_headers()
    {
        HttpContext context = Run(HttpMethods.Get, "https://evil.example", out _);

        Assert.False(context.Response.Headers.ContainsKey(HeaderNames.AccessControlAllowOrigin));
        Assert.False(context.Response.Headers.ContainsKey(HeaderNames.AccessControlAllowCredentials));
    }

    [Fact]
    public void A_preflight_from_an_unconfigured_origin_is_answered_without_allowing_it()
    {
        HttpContext context = Run(HttpMethods.Options, "https://www.example.is.evil.example", out IActionResult? result);

        Assert.IsType<NoContentResult>(result);
        Assert.False(context.Response.Headers.ContainsKey(HeaderNames.AccessControlAllowOrigin));
        Assert.False(context.Response.Headers.ContainsKey(HeaderNames.AccessControlAllowHeaders));
    }

    [Fact]
    public void A_preflight_from_a_frontend_allows_the_bearer_header()
    {
        HttpContext context = Run(HttpMethods.Options, Frontend, out IActionResult? result);

        Assert.IsType<NoContentResult>(result);
        Assert.Equal(Frontend, context.Response.Headers.AccessControlAllowOrigin);
        Assert.Contains("Authorization", context.Response.Headers.AccessControlAllowHeaders.ToString(), StringComparison.OrdinalIgnoreCase);
    }

    [Fact]
    public void Responses_are_never_cached_or_indexed()
    {
        HttpContext context = Run(HttpMethods.Get, null, out IActionResult? result);

        Assert.Null(result);
        Assert.Equal("no-store", context.Response.Headers.CacheControl);
        Assert.Equal("noindex", context.Response.Headers["X-Robots-Tag"]);
        Assert.Equal("no-referrer", context.Response.Headers["Referrer-Policy"]);
    }

    private static HttpContext Run(string method, string? origin, out IActionResult? result)
    {
        IOptionsMonitor<BinbracoOptions> options = Substitute.For<IOptionsMonitor<BinbracoOptions>>();
        options.CurrentValue.Returns(new BinbracoOptions
        {
            Frontends = [new FrontendOptions { RootKey = Guid.NewGuid(), Url = Frontend + "/" }],
        });
        var frontends = new VisualEditorFrontends(options, Substitute.For<IDocumentNavigationQueryService>());
        var filter = new PreviewResponseFilter(
            new CorsService(Options.Create(new CorsOptions()), NullLoggerFactory.Instance),
            frontends);

        var httpContext = new DefaultHttpContext();
        httpContext.Request.Method = method;
        if (origin is not null)
        {
            httpContext.Request.Headers.Origin = origin;
        }

        if (method == HttpMethods.Options)
        {
            httpContext.Request.Headers.AccessControlRequestMethod = HttpMethods.Get;
            httpContext.Request.Headers.AccessControlRequestHeaders = "authorization";
        }

        var context = new ResourceExecutingContext(
            new ActionContext(httpContext, new RouteData(), new ActionDescriptor()),
            [],
            new List<IValueProviderFactory>());
        filter.OnResourceExecuting(context);
        result = context.Result;
        return httpContext;
    }
}
