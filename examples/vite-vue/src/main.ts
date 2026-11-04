import { BinbracoPreview } from "@bgunnarsson/binbraco-vue";
import { createApp, h } from "vue";
import { createRouter, createWebHistory, RouterView } from "vue-router";
import Site from "./Site.vue";

/**
 * Any path renders: in the Visual tab the draft is the session's document whatever the path, which
 * for a page never published is `/preview-<key>/`.
 */
const router = createRouter({
  history: createWebHistory(),
  routes: [{ path: "/:path(.*)*", component: Site }],
});

createApp(() => h(BinbracoPreview, { cms: import.meta.env.VITE_CMS_URL }, () => h(RouterView)))
  .use(router)
  .mount("#app");
