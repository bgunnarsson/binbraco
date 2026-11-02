using System.Text.Json;
using System.Text.RegularExpressions;
using Umbraco.Cms.Core.Models;
using Umbraco.Cms.Core.Models.Editors;
using Umbraco.Cms.Core.PropertyEditors;
using Umbraco.Cms.Core.Services;
using Umbraco.Extensions;
using PropertyEditorAliases = Umbraco.Cms.Core.Constants.PropertyEditors.Aliases;

namespace Binbraco.VisualEditor;

/// <summary>
/// Turns the backoffice's editor values into stored values without saving anything.
/// </summary>
public sealed partial class VisualEditorSessionFactory(
    PropertyEditorCollection propertyEditors,
    IDataTypeService dataTypeService)
{
    // These editors move temporary files into media as a side effect of FromEditor, which must not
    // happen before the document is saved.
    private static readonly HashSet<string> EditorsWithFileSideEffects =
    [
        PropertyEditorAliases.UploadField,
        PropertyEditorAliases.ImageCropper,
    ];

    public async Task<VisualEditorSession> CreateAsync(
        IContent content,
        string? culture,
        string name,
        string viewerPass,
        IEnumerable<VisualEditorPropertyValue> values)
    {
        var propertyTypes = content.Properties.ToDictionary(property => property.Alias, property => property.PropertyType);
        var sourceValues = new Dictionary<string, object?>();

        foreach (VisualEditorPropertyValue value in values)
        {
            if (propertyTypes.TryGetValue(value.Alias, out IPropertyType? propertyType))
            {
                sourceValues[value.Alias] = await ToSourceValueAsync(content, propertyType, value, culture);
            }
        }

        return new VisualEditorSession(content.Key, culture, name, viewerPass, sourceValues);
    }

    /// <summary>
    /// Removes references to files not yet saved, at any depth, so converting a block or a rich text
    /// value cannot move them into media. The preview then shows what the editor shows.
    /// </summary>
    private static object? WithoutPendingFiles(object? value)
    {
        string json = JsonSerializer.Serialize(value);
        if (!PendingFile().IsMatch(json))
        {
            return value;
        }

        return JsonSerializer.Deserialize<JsonElement>(PendingFile().Replace(json, string.Empty));
    }

    [GeneratedRegex("""\s*data-tmpimg=(?:\\"|\\u0022)[^"\\]*(?:\\"|\\u0022)|"temporaryFileId":"[^"]*",?""")]
    private static partial Regex PendingFile();

    private async Task<object?> ToSourceValueAsync(
        IContent content,
        IPropertyType propertyType,
        VisualEditorPropertyValue value,
        string? culture)
    {
        string? propertyCulture = propertyType.VariesByCulture() ? culture : null;
        object? currentValue = content.GetValue(propertyType.Alias, propertyCulture);

        if (EditorsWithFileSideEffects.Contains(propertyType.PropertyEditorAlias)
            || !propertyEditors.TryGet(propertyType.PropertyEditorAlias, out IDataEditor? editor))
        {
            return currentValue;
        }

        IDataValueEditor valueEditor = editor.GetValueEditor();
        if (valueEditor.IsReadOnly)
        {
            return currentValue;
        }

        IDataType? dataType = await dataTypeService.GetAsync(propertyType.DataTypeKey);
        var editorValue = new ContentPropertyData(WithoutPendingFiles(value.Value), dataType?.ConfigurationObject)
        {
            ContentKey = content.Key,
            PropertyTypeKey = propertyType.Key,
        };

        return valueEditor.FromEditor(editorValue, currentValue);
    }
}
