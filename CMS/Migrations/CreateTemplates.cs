using Umbraco.Cms.Core;
using Umbraco.Cms.Core.Services;
using Umbraco.Cms.Infrastructure.Migrations;

namespace CMS.Migrations;

/// <summary>
/// Registers the committed views as templates. The service rewrites the file it is given, so each
/// template is created from the view's own contents.
/// </summary>
public class CreateTemplates(
    IMigrationContext context,
    ITemplateService templateService,
    IHostEnvironment hostEnvironment) : AsyncMigrationBase(context)
{
    protected override async Task MigrateAsync()
    {
        await CreateAsync("Master", "master");
        await CreateAsync("Home", "home");
        await CreateAsync("Content Page", "contentPage");
        await CreateAsync("Project List", "projectList");
        await CreateAsync("Project", "project");
    }

    private async Task CreateAsync(string name, string alias)
    {
        string view = await File.ReadAllTextAsync(
            Path.Combine(hostEnvironment.ContentRootPath, "Views", $"{alias}.cshtml"));

        var result = await templateService.CreateAsync(name, alias, view, Constants.Security.SuperUserKey);
        if (!result.Success)
        {
            throw new InvalidOperationException($"Could not create template {alias}: {result.Status}");
        }
    }
}
