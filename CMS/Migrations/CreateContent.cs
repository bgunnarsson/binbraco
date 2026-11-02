using System.Text.Json;
using Umbraco.Cms.Core;
using Umbraco.Cms.Core.Models;
using Umbraco.Cms.Core.Services;
using Umbraco.Cms.Infrastructure.Migrations;

namespace CMS.Migrations;

/// <summary>
/// Writes and publishes the site. Notifications are suppressed during migrations, so the published
/// cache has to be rebuilt once the plan finishes.
/// </summary>
public class CreateContent(
    IMigrationContext context,
    IContentService contentService,
    ITemplateService templateService) : AsyncMigrationBase(context)
{
    protected override async Task MigrateAsync()
    {
        IContent home = await PublishAsync("Tessel & Stone", null, "home", new()
        {
            ["metaDescription"] = "Tessel & Stone is an architecture studio working on civic buildings, housing and the spaces between them.",
            ["siteName"] = "Tessel & Stone",
            ["address"] = "14 Ropewalk Yard\nPortsmere PM2 4QL",
            ["email"] = "studio@tesselandstone.example",
            ["blocks"] = BlockListValue.From(
                new Block(
                    SiteSchema.HeroBlock,
                    ("eyebrow", "Architecture studio, est. 2009"),
                    ("heading", "Buildings that take their time"),
                    ("lead", "We design libraries, homes and public rooms that are built to be repaired, altered and loved for a hundred years."),
                    ("image", BlockListValue.Media(SiteSchema.HarbourLibraryDrawing))),
                new Block(
                    SiteSchema.TextBlock,
                    ("heading", "Start with what is already there"),
                    ("body", BlockListValue.RichText("<p>Every project begins on foot. We walk the site at different hours, measure what the sun does, and ask the people nearby what they would miss. The drawing comes later.</p>"))),
                new Block(SiteSchema.ProjectsBlock, ("heading", "Selected projects")),
                new Block(
                    SiteSchema.QuoteBlock,
                    ("quote", "They spent a week in our reading room before they drew a single line. You can feel that in the building."),
                    ("attribution", "Maren Oyelaran, Portsmere Library Trust")),
                new Block(
                    SiteSchema.CtaBlock,
                    ("heading", "Have a site in mind?"),
                    ("buttonLabel", "Talk to the studio"),
                    ("buttonUrl", "/contact/"))),
        });

        IContent projects = await PublishAsync("Projects", home, "projectList", new()
        {
            ["heading"] = "Projects",
            ["intro"] = "A selection of completed work, from a single house to a city block.",
        });

        await PublishProjectAsync(
            projects,
            "Harbour Library",
            "A public library on the old customs quay, with a long reading room that looks straight down the water.",
            SiteSchema.HarbourLibraryDrawing,
            "Portsmere",
            2023,
            "Civic",
            "The quay wall was kept and repointed, and the new building sits behind it. A timber roof runs the full sixty metres of the reading room.");
        await PublishProjectAsync(
            projects,
            "Courtyard Housing",
            "Thirty-two homes arranged around a shared garden, each reached from the courtyard rather than the street.",
            SiteSchema.CourtyardHousingDrawing,
            "Aldwick",
            2021,
            "Housing",
            "Front doors face each other across the garden, which is how the neighbours met. Brick from the demolished depot was cleaned and reused for the ground floor.");
        await PublishProjectAsync(
            projects,
            "Ridge House",
            "A small house on a windy ridge, half set into the hill and roofed in the local slate.",
            SiteSchema.RidgeHouseDrawing,
            "Carrow Fell",
            2019,
            "Private house",
            "The plan is one room deep, so every room has morning and evening light. The stone for the retaining wall came out of the foundations.");
        await PublishProjectAsync(
            projects,
            "Market Hall",
            "A disused tram shed reopened as a covered market, with its iron frame kept in plain sight.",
            SiteSchema.MarketHallDrawing,
            "Portsmere",
            2017,
            "Public realm",
            "We removed more than we added. Taking out the later partitions brought daylight back to the middle of the hall for the first time in forty years.");

        await PublishAsync("Studio", home, "contentPage", new()
        {
            ["blocks"] = BlockListValue.From(
                new Block(
                    SiteSchema.HeroBlock,
                    ("eyebrow", "Studio"),
                    ("heading", "Eleven people and a very large model table"),
                    ("lead", "Tessel & Stone was founded in 2009 by Ines Tessel and Rowan Stone, and has stayed small on purpose.")),
                new Block(
                    SiteSchema.TextBlock,
                    ("heading", "How we work"),
                    ("body", BlockListValue.RichText("<p>The partners draw on every project. We build models at each stage, and we keep working with the same masons and joiners because they make our drawings better.</p>"))),
                new Block(
                    SiteSchema.ImageBlock,
                    ("image", BlockListValue.Media(SiteSchema.MarketHallDrawing)),
                    ("caption", "Market Hall, long section"))),
        });

        await PublishAsync("Contact", home, "contentPage", new()
        {
            ["blocks"] = BlockListValue.From(
                new Block(
                    SiteSchema.HeroBlock,
                    ("eyebrow", "Contact"),
                    ("heading", "Come and see the models"),
                    ("lead", "The studio is open on weekdays. Write to us first and we will put the kettle on.")),
                new Block(
                    SiteSchema.TextBlock,
                    ("heading", "New work"),
                    ("body", BlockListValue.RichText("<p>We take on four or five new projects a year. Tell us about the site, the people who will use it and what you hope will change.</p>")))),
        });

        RebuildCache = true;
    }

    private Task<IContent> PublishProjectAsync(
        IContent parent,
        string name,
        string summary,
        Guid image,
        string location,
        int year,
        string sector,
        string body) =>
        PublishAsync(name, parent, "project", new()
        {
            ["summary"] = summary,
            ["image"] = JsonSerializer.Serialize(BlockListValue.Media(image)),
            ["location"] = location,
            ["year"] = year,
            ["sector"] = JsonSerializer.Serialize(new[] { sector }),
            ["blocks"] = BlockListValue.From(
                new Block(SiteSchema.TextBlock, ("body", BlockListValue.RichText($"<p>{body}</p>")))),
        });

    private async Task<IContent> PublishAsync(string name, IContent? parent, string alias, Dictionary<string, object> values)
    {
        IContent content = parent is null
            ? contentService.Create(name, Constants.System.Root, alias)
            : contentService.Create(name, parent, alias);
        content.TemplateId = (await templateService.GetAsync(alias))!.Id;

        foreach ((string propertyAlias, object value) in values)
        {
            content.SetValue(propertyAlias, value);
        }

        contentService.Save(content);

        PublishResult result = contentService.Publish(content, ["*"]);
        if (!result.Success)
        {
            throw new InvalidOperationException($"Could not publish {name}: {result.Result}");
        }

        return content;
    }
}
