<script setup lang="ts">
import { bbField, useBinbracoContent } from "@bgunnarsson/binbraco-vue";
import { computed, watchEffect } from "vue";
import { useRoute } from "vue-router";
import { fetchItem, fetchItems, usePublished, type Item } from "./delivery.js";
import Page from "./Page.vue";

type Site = Item<{ siteName?: string; address?: string; email?: string }>;
type Meta = Item<{ metaTitle?: string | null; metaDescription?: string | null }>;

const route = useRoute();
const current = useBinbracoContent((signal) => fetchItem(route.path, signal), [() => route.path]);
const home = usePublished((signal) => fetchItem("/", signal));
const navigation = usePublished((signal) => fetchItems("fetch=children:/", signal));
const page = computed(() => current.value.content);
const site = computed(() => (page.value?.contentType === "home" ? page.value : home.value) as Site | undefined);

watchEffect(() => {
  const { name, properties } = (page.value ?? {}) as Partial<Meta>;
  document.title = properties?.metaTitle || name || "";
  document.querySelector('meta[name="description"]')!.setAttribute("content", properties?.metaDescription ?? "");
});
</script>

<template>
  <header class="site-header">
    <RouterLink v-bind="bbField('siteName', site)" class="site-header__name" to="/">{{ site?.properties.siteName }}</RouterLink>
    <nav class="site-header__nav">
      <RouterLink v-for="item in navigation" :key="item.id" :to="item.route.path">{{ item.name }}</RouterLink>
    </nav>
  </header>
  <main>
    <section v-if="current.error" class="section">
      <h1>{{ current.preview ? "This preview has expired" : "Page not found" }}</h1>
    </section>
    <Page v-else-if="page" :page="page" />
  </main>
  <footer class="site-footer">
    <p v-bind="bbField('address', site)">{{ site?.properties.address }}</p>
    <a v-bind="bbField('email', site)" :href="`mailto:${site?.properties.email ?? ''}`">{{ site?.properties.email }}</a>
  </footer>
</template>
