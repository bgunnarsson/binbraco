using Binbraco.VisualEditor;
using Microsoft.Extensions.DependencyInjection;
using Umbraco.Cms.Core.Composing;
using Umbraco.Cms.Core.DependencyInjection;
using Umbraco.Extensions;

namespace Binbraco.Composers;

public class VisualEditorComposer : IComposer
{
    public void Compose(IUmbracoBuilder builder)
    {
        builder.Services.AddHttpContextAccessor();
        builder.Services.AddSingleton<VisualEditorSessionStore>();
        builder.Services.AddScoped<VisualEditorSessionFactory>();
        builder.ContentFinders().Insert<VisualEditorContentFinder>();
    }
}
