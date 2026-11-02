namespace CMS.Migrations;

/// <summary>
/// Fixed keys, so one migration can refer to what an earlier one created.
/// </summary>
internal static class SiteSchema
{
    public static readonly Guid SeoComposition = new("4b8a2f5e-6a0c-4f43-9d7e-1c2b7e5d0a01");
    public static readonly Guid Home = new("4b8a2f5e-6a0c-4f43-9d7e-1c2b7e5d0a02");
    public static readonly Guid ContentPage = new("4b8a2f5e-6a0c-4f43-9d7e-1c2b7e5d0a03");
    public static readonly Guid ProjectList = new("4b8a2f5e-6a0c-4f43-9d7e-1c2b7e5d0a04");
    public static readonly Guid Project = new("4b8a2f5e-6a0c-4f43-9d7e-1c2b7e5d0a05");

    public static readonly Guid HeroBlock = new("7e1d9c34-2b6f-4e18-a5c0-93f4d6b8c101");
    public static readonly Guid TextBlock = new("7e1d9c34-2b6f-4e18-a5c0-93f4d6b8c102");
    public static readonly Guid ImageBlock = new("7e1d9c34-2b6f-4e18-a5c0-93f4d6b8c103");
    public static readonly Guid QuoteBlock = new("7e1d9c34-2b6f-4e18-a5c0-93f4d6b8c104");
    public static readonly Guid ProjectsBlock = new("7e1d9c34-2b6f-4e18-a5c0-93f4d6b8c105");
    public static readonly Guid CtaBlock = new("7e1d9c34-2b6f-4e18-a5c0-93f4d6b8c106");

    public static readonly Guid PageBlocksDataType = new("c3a6e0d2-91b7-4d55-8f2a-5e7b1d3c9f01");
    public static readonly Guid SectorDataType = new("c3a6e0d2-91b7-4d55-8f2a-5e7b1d3c9f02");

    public static readonly Guid HarbourLibraryDrawing = new("a91f3c76-0e4d-4b2a-b8d1-6c5f2e7a3d01");
    public static readonly Guid CourtyardHousingDrawing = new("a91f3c76-0e4d-4b2a-b8d1-6c5f2e7a3d02");
    public static readonly Guid RidgeHouseDrawing = new("a91f3c76-0e4d-4b2a-b8d1-6c5f2e7a3d03");
    public static readonly Guid MarketHallDrawing = new("a91f3c76-0e4d-4b2a-b8d1-6c5f2e7a3d04");
}
