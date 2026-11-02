using System.Reflection;
using Umbraco.Cms.Core;
using Umbraco.Cms.Core.IO;
using Umbraco.Cms.Core.Models;
using Umbraco.Cms.Core.PropertyEditors;
using Umbraco.Cms.Core.Services;
using Umbraco.Cms.Core.Strings;
using Umbraco.Cms.Infrastructure.Migrations;
using Umbraco.Extensions;

namespace CMS.Migrations;

/// <summary>
/// Uploads the project drawings into a media folder.
/// </summary>
public class CreateMedia(
    IMigrationContext context,
    IMediaService mediaService,
    MediaFileManager mediaFileManager,
    MediaUrlGeneratorCollection mediaUrlGenerators,
    IShortStringHelper shortStringHelper,
    IContentTypeBaseServiceProvider contentTypeBaseServiceProvider) : AsyncMigrationBase(context)
{
    protected override Task MigrateAsync()
    {
        IMedia folder = mediaService.CreateMedia("Projects", Constants.System.Root, Constants.Conventions.MediaTypes.Folder);
        mediaService.Save(folder);

        Upload(folder, SiteSchema.HarbourLibraryDrawing, "Harbour Library", "harbour-library.svg");
        Upload(folder, SiteSchema.CourtyardHousingDrawing, "Courtyard Housing", "courtyard-housing.svg");
        Upload(folder, SiteSchema.RidgeHouseDrawing, "Ridge House", "ridge-house.svg");
        Upload(folder, SiteSchema.MarketHallDrawing, "Market Hall", "market-hall.svg");

        return Task.CompletedTask;
    }

    private void Upload(IMedia folder, Guid key, string name, string fileName)
    {
        Assembly assembly = typeof(CreateMedia).Assembly;
        using Stream drawing = assembly.GetManifestResourceStream($"CMS.Migrations.Drawings.{fileName}")
            ?? throw new InvalidOperationException($"Drawing {fileName} is not embedded.");

        IMedia media = mediaService.CreateMedia(name, folder, Constants.Conventions.MediaTypes.VectorGraphicsAlias);
        media.Key = key;
        media.SetValue(
            mediaFileManager,
            mediaUrlGenerators,
            shortStringHelper,
            contentTypeBaseServiceProvider,
            Constants.Conventions.Media.File,
            fileName,
            drawing);
        mediaService.Save(media);
    }
}
