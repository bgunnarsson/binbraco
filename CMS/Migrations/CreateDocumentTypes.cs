using Umbraco.Cms.Core;
using Umbraco.Cms.Core.Models;
using Umbraco.Cms.Core.Services;
using Umbraco.Cms.Core.Strings;
using Umbraco.Cms.Infrastructure.Migrations;
using Guids = Umbraco.Cms.Core.Constants.DataTypes.Guids;

namespace CMS.Migrations;

/// <summary>
/// Creates the page types, built on a shared SEO composition.
/// </summary>
public class CreateDocumentTypes(
    IMigrationContext context,
    IContentTypeService contentTypeService,
    IDataTypeService dataTypeService,
    ITemplateService templateService,
    IShortStringHelper shortStringHelper) : AsyncMigrationBase(context)
{
    protected override async Task MigrateAsync()
    {
        var types = new ContentTypeFactory(shortStringHelper, dataTypeService, contentTypeService);

        ContentType seo = types.Create(SiteSchema.SeoComposition, "seoComposition", "SEO", "icon-search");
        types.AddTab(seo, ContentTypeFactory.SeoTab, "SEO", 100);
        await types.AddPropertyAsync(seo, Guids.TextstringGuid, "metaTitle", "Meta title", ContentTypeFactory.SeoTab);
        await types.AddPropertyAsync(seo, Guids.TextareaGuid, "metaDescription", "Meta description", ContentTypeFactory.SeoTab);
        await types.SaveAsync(seo);

        ContentType project = await PageAsync(types, seo, SiteSchema.Project, "project", "Project", "icon-home");
        await types.AddPropertyAsync(project, Guids.TextareaGuid, "summary", "Summary", mandatory: true);
        await types.AddPropertyAsync(project, Guids.MediaPicker3Guid, "image", "Image", mandatory: true);
        await types.AddPropertyAsync(project, Guids.TextstringGuid, "location", "Location", mandatory: true);
        await types.AddPropertyAsync(project, Guids.NumericGuid, "year", "Year completed");
        await types.AddPropertyAsync(project, SiteSchema.SectorDataType, "sector", "Sector");
        await types.AddPropertyAsync(project, SiteSchema.PageBlocksDataType, "blocks", "Blocks");
        await types.SaveAsync(project);

        ContentType projectList = await PageAsync(types, seo, SiteSchema.ProjectList, "projectList", "Project List", "icon-thumbnail-list");
        await types.AddPropertyAsync(projectList, Guids.TextstringGuid, "heading", "Heading", mandatory: true);
        await types.AddPropertyAsync(projectList, Guids.TextareaGuid, "intro", "Intro");
        projectList.AllowedContentTypes = [new ContentTypeSort(project.Key, 0, project.Alias)];
        await types.SaveAsync(projectList);

        ContentType contentPage = await PageAsync(types, seo, SiteSchema.ContentPage, "contentPage", "Content Page", "icon-document");
        await types.AddPropertyAsync(contentPage, SiteSchema.PageBlocksDataType, "blocks", "Blocks");
        await types.SaveAsync(contentPage);

        ContentType home = await PageAsync(types, seo, SiteSchema.Home, "home", "Home", "icon-home");
        home.AllowedAsRoot = true;
        await types.AddPropertyAsync(home, SiteSchema.PageBlocksDataType, "blocks", "Blocks");
        await types.AddPropertyAsync(home, Guids.TextstringGuid, "siteName", "Site name", mandatory: true);
        await types.AddPropertyAsync(home, Guids.TextareaGuid, "address", "Studio address");
        await types.AddPropertyAsync(home, Guids.TextstringGuid, "email", "Email");
        home.AllowedContentTypes =
        [
            new ContentTypeSort(projectList.Key, 0, projectList.Alias),
            new ContentTypeSort(contentPage.Key, 1, contentPage.Alias),
        ];
        await types.SaveAsync(home);
    }

    private async Task<ContentType> PageAsync(
        ContentTypeFactory types,
        IContentType seo,
        Guid key,
        string alias,
        string name,
        string icon)
    {
        ContentType page = types.Create(key, alias, name, icon);
        types.AddTab(page, ContentTypeFactory.ContentTab, "Content", 0);
        page.AddContentType(seo);

        var template = await templateService.GetAsync(alias)
            ?? throw new InvalidOperationException($"Template {alias} does not exist.");
        page.AllowedTemplates = [template];
        page.SetDefaultTemplate(template);

        return page;
    }
}
