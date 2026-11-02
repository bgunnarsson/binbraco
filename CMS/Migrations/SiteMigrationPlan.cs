using Umbraco.Cms.Core.Packaging;

namespace CMS.Migrations;

/// <summary>
/// Builds the Tessel &amp; Stone demo site that the visual editor is developed against. Runs once at
/// boot through the package migration runner.
/// </summary>
public class SiteMigrationPlan : PackageMigrationPlan
{
    public SiteMigrationPlan()
        : base("Tessel & Stone")
    {
    }

    protected override void DefinePlan() =>
        From(string.Empty)
            .To<CreateBlocks>("tessel-stone-blocks")
            .To<CreateTemplates>("tessel-stone-templates")
            .To<CreateDocumentTypes>("tessel-stone-document-types")
            .To<CreateMedia>("tessel-stone-media")
            .To<CreateContent>("tessel-stone-content");
}
