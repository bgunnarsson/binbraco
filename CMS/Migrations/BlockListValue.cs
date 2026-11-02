using System.Text.Json;

namespace CMS.Migrations;

/// <summary>
/// One block for <see cref="BlockListValue"/>: its element type and property values.
/// </summary>
internal sealed record Block(Guid ElementType, params (string Alias, object Value)[] Values);

/// <summary>
/// Writes the stored JSON of a Block List property.
/// </summary>
internal static class BlockListValue
{
    private const string LayoutKey = "Umbraco.BlockList";

    public static string From(params Block[] blocks)
    {
        var keyed = blocks.Select(block => (Key: Guid.NewGuid(), Block: block)).ToArray();

        return JsonSerializer.Serialize(new Dictionary<string, object>
        {
            ["layout"] = new Dictionary<string, object>
            {
                [LayoutKey] = keyed.Select(item => new { contentKey = item.Key }),
            },
            ["contentData"] = keyed.Select(item => new
            {
                key = item.Key,
                contentTypeKey = item.Block.ElementType,
                values = item.Block.Values.Select(value => new { alias = value.Alias, value = value.Value }),
            }),
            ["settingsData"] = Array.Empty<object>(),
            ["expose"] = keyed.Select(item => new { contentKey = item.Key }),
        });
    }

    public static object RichText(string markup) => new { markup, blocks = (object?)null };

    public static object[] Media(Guid mediaKey) => [new { key = Guid.NewGuid(), mediaKey, crops = Array.Empty<object>() }];
}
