using System.Text.Json.Nodes;

namespace Binbraco.VisualEditor;

/// <summary>
/// Marks the session's document and every block in it, settings and nested blocks included, so a
/// frontend's markers appear on exactly what the visual editor can open. Picked content and media are
/// other items and stay unmarked, as published data always is.
/// </summary>
public static class PreviewStamp
{
    public const string PropertyName = "binbraco";

    public static void Stamp(JsonObject content)
    {
        content[PropertyName] = true;
        StampProperties(content);
    }

    private static void StampProperties(JsonObject item)
    {
        if (item["properties"] is JsonObject properties)
        {
            foreach (KeyValuePair<string, JsonNode?> property in properties)
            {
                Walk(property.Value);
            }
        }
    }

    private static void Walk(JsonNode? node)
    {
        if (node is JsonArray array)
        {
            foreach (JsonNode? item in array)
            {
                Walk(item);
            }

            return;
        }

        if (node is not JsonObject value || value.ContainsKey("route") || value.ContainsKey("mediaType"))
        {
            return;
        }

        if (value.ContainsKey("contentType") && value.ContainsKey("properties"))
        {
            value[PropertyName] = true;
            StampProperties(value);
            return;
        }

        foreach (KeyValuePair<string, JsonNode?> child in value)
        {
            Walk(child.Value);
        }
    }
}
