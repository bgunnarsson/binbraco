#if UMBRACO17
using Microsoft.Extensions.DependencyInjection;
using Microsoft.OpenApi;
using Swashbuckle.AspNetCore.SwaggerGen;
using Umbraco.Cms.Api.Management.OpenApi;
#else
using Umbraco.Cms.Api.Common.OpenApi;
using Umbraco.Cms.Api.Management.OpenApi;
#endif
using Umbraco.Cms.Core.Composing;
using Umbraco.Cms.Core.DependencyInjection;

namespace Binbraco.Composers;

public class BinbracoApiComposer : IComposer
{
#if UMBRACO17
    public void Compose(IUmbracoBuilder builder) =>

        // Umbraco 17 builds its OpenAPI documents with Swashbuckle.
        builder.Services.Configure<SwaggerGenOptions>(options =>
        {
            options.SwaggerDoc(Constants.ApiName, new OpenApiInfo { Title = "Binbraco Backoffice API", Version = "1.0" });
            options.OperationFilter<BinbracoSecurityRequirementsOperationFilter>();
        });

    private sealed class BinbracoSecurityRequirementsOperationFilter : BackOfficeSecurityRequirementsOperationFilterBase
    {
        protected override string ApiName => Constants.ApiName;
    }
#else
    public void Compose(IUmbracoBuilder builder) =>

        // See https://docs.umbraco.com/umbraco-cms/tutorials/creating-a-backoffice-api (and its sub-pages) for
        // guidance on customizing this document.
        builder.AddBackOfficeOpenApiDocument(
            Constants.ApiName,
            document => document
                .WithTitle("Binbraco Backoffice API")
                .WithBackOfficeAuthentication()
                .WithJsonOptions(Umbraco.Cms.Core.Constants.JsonOptionsNames.BackOffice)
                .ConfigureOpenApiOptions(options =>
                    options.AddDocumentTransformer((doc, _, _) =>
                    {
                        doc.Info.Version = "1.0";
                        // doc.Info.Contact = new OpenApiContact
                        // {
                        //     Name = "Some Developer",
                        //     Email = "you@company.com",
                        //     Url = new Uri("https://company.com")
                        // };
                        return Task.CompletedTask;
                    })));
#endif
}
