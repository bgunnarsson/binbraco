using Binbraco.VisualEditor;
using Microsoft.AspNetCore.Builder;
using Microsoft.AspNetCore.Http;
using Microsoft.Extensions.DependencyInjection;
using Umbraco.Cms.Core.Composing;
using Umbraco.Cms.Core.DeliveryApi;
using Umbraco.Cms.Core.DependencyInjection;
using Umbraco.Cms.Core.Dictionary;
using Umbraco.Cms.Core.Notifications;
#if UMBRACO19
using Umbraco.Cms.Core.Preview;
#endif
using Umbraco.Cms.Core.Services;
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
        builder.Services.AddSingleton<LinkedDrafts>();
        builder.AddNotificationAsyncHandler<ContentPublishedNotification, LinkedDraftsPublisher>();
        builder.Services.AddScoped<VisualEditorSessionFactory>();
        builder.ContentFinders().Insert<VisualEditorContentFinder>();
        builder.Services.Configure<UmbracoPipelineOptions>(options => options.AddFilter(new UmbracoPipelineFilter(nameof(VisualEditorRedirectMiddleware))
        {
            PrePipeline = app => app.UseMiddleware<VisualEditorRedirectMiddleware>(),
        }));
        Decorate<IRequestPreviewService>(builder.Services, (provider, inner) =>
            new VisualEditorPreviewService(inner, provider.GetRequiredService<IHttpContextAccessor>()));
        Decorate<ICultureDictionaryFactory>(builder.Services, (provider, inner) =>
            new VisualEditorCultureDictionaryFactory(inner, provider.GetRequiredService<IHttpContextAccessor>()));
#if UMBRACO19
        Decorate<IPreviewSessionService>(builder.Services, (provider, inner) =>
            new VisualEditorPreviewSession(inner, provider.GetRequiredService<IHttpContextAccessor>()));
        Decorate<IPreviewAccessEvaluator>(builder.Services, (provider, inner) =>
            new VisualEditorPreviewAccess(inner, provider.GetRequiredService<IHttpContextAccessor>()));
#else
        Decorate<IPreviewService>(builder.Services, (provider, inner) =>
            new VisualEditorDraftPreviewService(inner, provider.GetRequiredService<IHttpContextAccessor>()));
#endif
    }

    /// <summary>
    /// Wraps whichever registration is last. <c>AddDeliveryApi()</c> registers its own preview service
    /// and the core its dictionary factory and preview service, so these have to run before composers, as Umbraco's templates call them.
    /// </summary>
    private static void Decorate<TService>(IServiceCollection services, Func<IServiceProvider, TService, TService> decorate)
        where TService : class
    {
        ServiceDescriptor inner = services.Last(descriptor => descriptor.ServiceType == typeof(TService));
        services.Remove(inner);
        services.Add(new ServiceDescriptor(
            typeof(TService),
            provider => decorate(
                provider,
                (TService)(inner.ImplementationInstance
                    ?? inner.ImplementationFactory?.Invoke(provider)
                    ?? ActivatorUtilities.CreateInstance(provider, inner.ImplementationType!))),
            inner.Lifetime));
    }
}
