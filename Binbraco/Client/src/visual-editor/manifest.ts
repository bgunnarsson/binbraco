export const manifests: Array<UmbExtensionManifest> = [
  {
    type: "workspaceView",
    alias: "Binbraco.WorkspaceView.VisualEditor",
    name: "Binbraco Visual Editor Workspace View",
    element: () => import("./visual-editor-workspace-view.element.js"),
    weight: 250,
    meta: {
      label: "Visual",
      pathname: "visual",
      icon: "icon-layout",
    },
    conditions: [
      {
        alias: "Umb.Condition.WorkspaceAlias",
        match: "Umb.Workspace.Document",
      },
      {
        alias: "Umb.Condition.EntityIsNotTrashed",
      },
    ],
  },
];
