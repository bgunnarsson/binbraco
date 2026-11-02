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
public sealed class VisualEditorSessionFactory(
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

        return new VisualEditorSession(content.Key, culture, name, sourceValues);
    }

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
        var editorValue = new ContentPropertyData(value.Value, dataType?.ConfigurationObject)
        {
            ContentKey = content.Key,
            PropertyTypeKey = propertyType.Key,
        };

        return valueEditor.FromEditor(editorValue, currentValue);
    }
}
