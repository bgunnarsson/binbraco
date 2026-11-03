using Binbraco.VisualEditor;
using Microsoft.AspNetCore.Builder;
using Microsoft.AspNetCore.Http;
using Microsoft.Extensions.DependencyInjection;
using Umbraco.Cms.Core.Composing;
using Umbraco.Cms.Core.DeliveryApi;
using Umbraco.Cms.Core.DependencyInjection;
using Umbraco.Cms.Web.Common.ApplicationBuilder;
using Umbraco.Extensions;

namespace Binbraco.Composers;

public class VisualEditorComposer : IComposer
{
    public void Compose(IUmbracoBuilder builder)
    {
        builder.Services.AddHttpContextAccessor();
        builder.Services.AddCors();
        builder.Services.Configure<BinbracoOptions>(builder.Config.GetSection(BinbracoOptions.SectionName));
        builder.Services.AddSingleton<VisualEditorSessionStore>();
        builder.Services.AddSingleton<VisualEditorFrontends>();
        builder.Services.AddSingleton<PreviewResponseFilter>();
        builder.Services.AddScoped<VisualEditorSessionFactory>();
        builder.ContentFinders().Insert<VisualEditorContentFinder>();
        builder.Services.Configure<UmbracoPipelineOptions>(options => options.AddFilter(new UmbracoPipelineFilter(nameof(VisualEditorRedirectMiddleware))
        {
            PrePipeline = app => app.UseMiddleware<VisualEditorRedirectMiddleware>(),
        }));
        DecoratePreviewService(builder.Services);
    }

    /// <summary>
    /// Wraps whichever preview service is registered last. <c>AddDeliveryApi()</c> registers its own,
    /// so it has to run before composers, as Umbraco's templates call it.
    /// </summary>
    private static void DecoratePreviewService(IServiceCollection services)
    {
        ServiceDescriptor inner = services.Last(descriptor => descriptor.ServiceType == typeof(IRequestPreviewService));
        services.Remove(inner);
        services.Add(new ServiceDescriptor(
            typeof(IRequestPreviewService),
            provider => new VisualEditorPreviewService(
                (IRequestPreviewService)(inner.ImplementationInstance
                    ?? inner.ImplementationFactory?.Invoke(provider)
                    ?? ActivatorUtilities.CreateInstance(provider, inner.ImplementationType!)),
                provider.GetRequiredService<IHttpContextAccessor>()),
            inner.Lifetime));
    }
}
