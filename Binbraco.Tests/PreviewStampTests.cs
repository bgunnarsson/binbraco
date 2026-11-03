using System.Text.Json.Nodes;
using Binbraco.VisualEditor;

namespace Binbraco.Tests;

public sealed class PreviewStampTests
{
    [Fact]
    public void The_document_and_every_block_are_stamped_and_other_items_are_not()
    {
        JsonObject content = JsonNode.Parse("""
            {
              "contentType": "home",
              "name": "Home",
              "route": { "path": "/" },
              "id": "d1",
              "properties": {
                "title": "Hello",
                "route": "a property that happens to be called route",
                "blocks": {
                  "items": [
                    {
                      "content": { "contentType": "hero", "id": "b1", "properties": { "heading": "Hi" } },
                      "settings": { "contentType": "heroSettings", "id": "s1", "properties": {} }
                    }
                  ]
                },
                "grid": {
                  "gridColumns": 12,
                  "items": [
                    {
                      "content": {
                        "contentType": "section",
                        "id": "b2",
                        "properties": {
                          "inner": { "items": [ { "content": { "contentType": "card", "id": "b3", "properties": {} }, "settings": null } ] }
                        }
                      },
                      "settings": null,
                      "areas": [ { "alias": "main", "items": [ { "content": { "contentType": "card", "id": "b4", "properties": {} }, "settings": null } ] } ]
                    }
                  ]
                },
                "body": { "markup": "<p></p>", "blocks": [ { "content": { "contentType": "quote", "id": "b5", "properties": {} }, "settings": null } ] },
                "featured": { "contentType": "page", "name": "Other", "id": "c2", "route": { "path": "/other/" }, "properties": { "blocks": { "items": [ { "content": { "contentType": "hero", "id": "x1", "properties": {} } } ] } } },
                "image": [ { "id": "m1", "name": "Photo", "mediaType": "Image", "url": "/media/a.jpg", "properties": {} } ]
              }
            }
            """)!.AsObject();

        PreviewStamp.Stamp(content);

        Assert.Equal(["d1", "b1", "s1", "b2", "b3", "b4", "b5"], Stamped(content));
    }

    private static List<string> Stamped(JsonNode? node)
    {
        var ids = new List<string>();
        switch (node)
        {
            case JsonObject value:
                if (value[PreviewStamp.PropertyName]?.GetValue<bool>() == true)
                {
                    ids.Add(value["id"]!.GetValue<string>());
                }

                foreach (KeyValuePair<string, JsonNode?> child in value)
                {
                    ids.AddRange(Stamped(child.Value));
                }

                break;
            case JsonArray array:
                foreach (JsonNode? item in array)
                {
                    ids.AddRange(Stamped(item));
                }

                break;
        }

        return ids;
    }
}
