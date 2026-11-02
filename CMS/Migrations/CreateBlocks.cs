using Umbraco.Cms.Core;
using Umbraco.Cms.Core.Models;
using Umbraco.Cms.Core.PropertyEditors;
using Umbraco.Cms.Core.Serialization;
using Umbraco.Cms.Core.Services;
using Umbraco.Cms.Core.Strings;
using Umbraco.Cms.Infrastructure.Migrations;
using Guids = Umbraco.Cms.Core.Constants.DataTypes.Guids;

namespace CMS.Migrations;

/// <summary>
/// Creates the blocks pages are composed from, and the data types that offer them.
/// </summary>
public class CreateBlocks(
    IMigrationContext context,
    IContentTypeService contentTypeService,
    IDataTypeService dataTypeService,
    PropertyEditorCollection propertyEditors,
    IConfigurationEditorJsonSerializer serializer,
    IShortStringHelper shortStringHelper) : AsyncMigrationBase(context)
{
    protected override async Task MigrateAsync()
    {
        var types = new ContentTypeFactory(shortStringHelper, dataTypeService, contentTypeService);

        ContentType hero = Element(types, SiteSchema.HeroBlock, "heroBlock", "Hero", "icon-picture");
        await types.AddPropertyAsync(hero, Guids.TextstringGuid, "eyebrow", "Eyebrow");
        await types.AddPropertyAsync(hero, Guids.TextstringGuid, "heading", "Heading", mandatory: true);
        await types.AddPropertyAsync(hero, Guids.TextareaGuid, "lead", "Lead");
        await types.AddPropertyAsync(hero, Guids.MediaPicker3Guid, "image", "Image");

        ContentType text = Element(types, SiteSchema.TextBlock, "textBlock", "Text", "icon-text-align-left");
        await types.AddPropertyAsync(text, Guids.TextstringGuid, "heading", "Heading");
        await types.AddPropertyAsync(text, Guids.RichtextEditorGuid, "body", "Body", mandatory: true);

        ContentType image = Element(types, SiteSchema.ImageBlock, "imageBlock", "Image", "icon-picture");
        await types.AddPropertyAsync(image, Guids.MediaPicker3Guid, "image", "Image", mandatory: true);
        await types.AddPropertyAsync(image, Guids.TextstringGuid, "caption", "Caption");

        ContentType quote = Element(types, SiteSchema.QuoteBlock, "quoteBlock", "Quote", "icon-quote");
        await types.AddPropertyAsync(quote, Guids.TextareaGuid, "quote", "Quote", mandatory: true);
        await types.AddPropertyAsync(quote, Guids.TextstringGuid, "attribution", "Attribution");

        ContentType projects = Element(types, SiteSchema.ProjectsBlock, "projectsBlock", "Selected projects", "icon-grid");
        await types.AddPropertyAsync(projects, Guids.TextstringGuid, "heading", "Heading");

        ContentType cta = Element(types, SiteSchema.CtaBlock, "ctaBlock", "Call to action", "icon-navigation-right");
        await types.AddPropertyAsync(cta, Guids.TextstringGuid, "heading", "Heading", mandatory: true);
        await types.AddPropertyAsync(cta, Guids.TextstringGuid, "buttonLabel", "Button label", mandatory: true);
        await types.AddPropertyAsync(cta, Guids.TextstringGuid, "buttonUrl", "Button URL", mandatory: true);

        foreach (ContentType element in new[] { hero, text, image, quote, projects, cta })
        {
            await types.SaveAsync(element);
        }

        await CreateDataTypeAsync(
            SiteSchema.PageBlocksDataType,
            "Page Blocks",
            Constants.PropertyEditors.Aliases.BlockList,
            "Umb.PropertyEditorUi.BlockList",
            new BlockListConfiguration
            {
                Blocks =
                [
                    new() { ContentElementTypeKey = SiteSchema.HeroBlock },
                    new() { ContentElementTypeKey = SiteSchema.TextBlock },
                    new() { ContentElementTypeKey = SiteSchema.ImageBlock },
                    new() { ContentElementTypeKey = SiteSchema.QuoteBlock },
                    new() { ContentElementTypeKey = SiteSchema.ProjectsBlock },
                    new() { ContentElementTypeKey = SiteSchema.CtaBlock },
                ],
            });

        await CreateDataTypeAsync(
            SiteSchema.SectorDataType,
            "Project Sector",
            Constants.PropertyEditors.Aliases.DropDownListFlexible,
            "Umb.PropertyEditorUi.Dropdown",
            new DropDownFlexibleConfiguration { Items = ["Civic", "Housing", "Private house", "Public realm"] });
    }

    private static ContentType Element(ContentTypeFactory types, Guid key, string alias, string name, string icon)
    {
        ContentType element = types.Create(key, alias, name, icon, isElement: true);
        types.AddTab(element, ContentTypeFactory.ContentTab, "Content", 0);
        return element;
    }

    private async Task CreateDataTypeAsync(Guid key, string name, string editorAlias, string editorUiAlias, object configuration)
    {
        IDataEditor editor = propertyEditors[editorAlias]
            ?? throw new InvalidOperationException($"Property editor {editorAlias} does not exist.");

        var dataType = new DataType(editor, serializer)
        {
            Key = key,
            Name = name,
            EditorUiAlias = editorUiAlias,
            ConfigurationData = editor.GetConfigurationEditor().FromConfigurationObject(configuration, serializer),
        };

        var result = await dataTypeService.CreateAsync(dataType, Constants.Security.SuperUserKey);
        if (!result.Success)
        {
            throw new InvalidOperationException($"Could not create data type {name}: {result.Status}");
        }
    }
}
