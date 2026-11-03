using Binbraco.VisualEditor;
using Microsoft.AspNetCore.Http;

namespace Binbraco.Tests;

public sealed class VisualEditorRedirectMiddlewareTests
{
    [Fact]
    public async Task A_redirect_in_the_visual_editor_becomes_a_page_saying_where_it_goes()
    {
        HttpContext context = await Run(visualEditor: true);

        Assert.Equal(StatusCodes.Status200OK, context.Response.StatusCode);
        Assert.False(context.Response.Headers.ContainsKey("Location"));
        Assert.Contains("https://www.example.is/?a=1&amp;b=&lt;2&gt;", await Body(context));
    }

    [Fact]
    public async Task A_redirect_anywhere_else_is_left_alone()
    {
        HttpContext context = await Run(visualEditor: false);

        Assert.Equal(StatusCodes.Status302Found, context.Response.StatusCode);
        Assert.Equal("https://www.example.is/?a=1&b=<2>", context.Response.Headers.Location);
        Assert.Empty(await Body(context));
    }

    private static async Task<HttpContext> Run(bool visualEditor)
    {
        DefaultHttpContext context = new();
        context.Response.Body = new MemoryStream();
        VisualEditorRedirectMiddleware middleware = new(next =>
        {
            if (visualEditor)
            {
                next.Items[Constants.VisualEditorRequestItem] = true;
            }

            next.Response.Redirect("https://www.example.is/?a=1&b=<2>");
            return Task.CompletedTask;
        });

        await middleware.InvokeAsync(context);
        return context;
    }

    private static async Task<string> Body(HttpContext context)
    {
        context.Response.Body.Position = 0;
        return await new StreamReader(context.Response.Body).ReadToEndAsync();
    }
}
