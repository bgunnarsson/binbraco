using Umbraco.Cms.Core;
using Umbraco.Cms.Core.Models;
using Umbraco.Cms.Core.Services;
using Umbraco.Cms.Core.Strings;

namespace CMS.Migrations;

/// <summary>
/// The shape every migration here uses to declare a document or element type.
/// </summary>
internal sealed class ContentTypeFactory(
    IShortStringHelper shortStringHelper,
    IDataTypeService dataTypeService,
    IContentTypeService contentTypeService)
{
    public const string ContentTab = "content";
    public const string SeoTab = "seo";

    public ContentType Create(Guid key, string alias, string name, string icon, bool isElement = false) =>
        new(shortStringHelper, Constants.System.Root)
        {
            Key = key,
            Alias = alias,
            Name = name,
            Icon = icon,
            IsElement = isElement,
        };

    public async Task SaveAsync(ContentType type)
    {
        var result = await contentTypeService.CreateAsync(type, Constants.Security.SuperUserKey);
        if (!result.Success)
        {
            throw new InvalidOperationException($"Could not create content type {type.Alias}: {result.Result}");
        }
    }

    public void AddTab(ContentType type, string alias, string name, int sortOrder) =>
        type.PropertyGroups.Add(new PropertyGroup(new PropertyTypeCollection(true))
        {
            Alias = alias,
            Name = name,
            Type = PropertyGroupType.Tab,
            SortOrder = sortOrder,
        });

    public async Task AddPropertyAsync(
        ContentType type,
        Guid dataTypeKey,
        string alias,
        string name,
        string tab = ContentTab,
        bool mandatory = false)
    {
        IDataType dataType = await dataTypeService.GetAsync(dataTypeKey)
            ?? throw new InvalidOperationException($"Data type {dataTypeKey} does not exist.");

        type.AddPropertyType(
            new PropertyType(shortStringHelper, dataType, alias)
            {
                Name = name,
                Mandatory = mandatory,
                SortOrder = type.PropertyTypes.Count(),
            },
            tab);
    }
}
