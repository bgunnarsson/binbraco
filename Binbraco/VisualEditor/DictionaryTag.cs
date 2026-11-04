using System.Text;
using Microsoft.AspNetCore.Http;
using Microsoft.Extensions.DependencyInjection;
using Umbraco.Cms.Core.DependencyInjection;

namespace Binbraco.VisualEditor;

/// <summary>
/// Appends a dictionary item's key to its value in invisible characters, so the visual editor knows
/// which item a text on the page came from, however a template passes it along. Only a Visual tab
/// request is tagged; the page client reads the tag, marks the element and takes the tag out. The
/// format is in <c>docs/frontend-protocol.md</c>.
/// </summary>
public static class DictionaryTag
{
    public const char Start = '\u2063';
    public const char End = '\u2064';

    /// <summary>Base-4 digits, four to a byte of the key's UTF-8, most significant first.</summary>
    public static readonly IReadOnlyList<char> Digits = ['\u200B', '\u200C', '\u200D', '\u2060'];

    /// <summary>
    /// The value with its key appended in a Visual tab request, and the value as it is otherwise. An
    /// empty value stays empty, so a template's check for a missing text still works.
    /// </summary>
    public static string Tag(HttpContext? httpContext, string key, string value)
    {
        if (string.IsNullOrEmpty(key) || string.IsNullOrWhiteSpace(value)
            || httpContext?.Items.ContainsKey(Constants.VisualEditorRequestItem) != true)
        {
            return value;
        }

        var tagged = new StringBuilder(value, value.Length + 2 + key.Length * 4);
        tagged.Append(Start);
        foreach (byte part in Encoding.UTF8.GetBytes(key))
        {
            for (int shift = 6; shift >= 0; shift -= 2)
            {
                tagged.Append(Digits[(part >> shift) & 3]);
            }
        }

        return tagged.Append(End).ToString();
    }

    /// <inheritdoc cref="Tag(HttpContext?, string, string)"/>
    public static string Tag(string key, string value) =>
        Tag(StaticServiceProvider.Instance.GetService<IHttpContextAccessor>()?.HttpContext, key, value);
}
